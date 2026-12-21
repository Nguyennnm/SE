import { setTimeout as delay } from 'node:timers/promises';
import type { PoolClient } from 'pg';
import { pool } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { embedTexts } from '../providers/embedding.provider.js';
import { GeminiRequestError } from '../providers/gemini.client.js';
import { extractCatalog } from './catalog.extractor.js';
import { buildDocument } from './document.builder.js';

const catalogSourceKey = 'product_catalog';
const catalogLockKey = 'ai-advisor:index:product_catalog';
const vectorDimensions = 1536;

export type IndexDocument = Omit<ReturnType<typeof buildDocument>, 'documentType' | 'variantId' | 'metadata'> & {
  documentType: string;
  variantId: number | null;
  metadata: Record<string, unknown>;
};

export type IndexProgress = { total: number; indexed: number; skipped: number };
export type IndexObserver = (progress: IndexProgress, batch: IndexDocument[], failed: boolean) => Promise<void>;

async function embedBatch(texts: string[]): Promise<number[][]> {
  const maxRetries = 2;
  const maxWaitMs = 60_000;
  for (let retries = 0; ; retries++) {
    try {
      return await embedTexts(texts);
    } catch (error) {
      if (!(error instanceof GeminiRequestError) || error.httpStatus !== 429 || retries >= maxRetries) throw error;

      const retryAfterMs = error.retryAfterMs ?? maxWaitMs;
      if (retryAfterMs > maxWaitMs) throw error;

      const waitMs = retryAfterMs + 1000;
      console.warn(`[RAG] Gemini rate limit reached. Retrying batch in ${Math.ceil(waitMs / 1000)} seconds.`);
      await delay(waitMs);
    }
  }
}

async function upsertBatch(
  client: PoolClient,
  sourceId: number,
  batch: IndexDocument[],
  embeddingModel: string,
  vectors: number[][],
): Promise<void> {
  const entries = batch.map((document, index) => ({
    variant_id: document.variantId,
    document_key: document.documentKey,
    document_type: document.documentType,
    title: document.title,
    content: document.content,
    metadata: document.metadata,
    content_hash: document.contentHash,
    embedding: JSON.stringify(vectors[index]),
  }));

  await client.query(`
    INSERT INTO public.rag_documents (
      source_id, variant_id, document_key, document_type, title, content,
      metadata, content_hash, embedding_model, embedding
    )
    SELECT $1, incoming.variant_id, incoming.document_key, incoming.document_type,
           incoming.title, incoming.content, incoming.metadata, incoming.content_hash,
           $2, incoming.embedding
    FROM jsonb_to_recordset($3::jsonb) AS incoming (
      variant_id bigint, document_key text, document_type text, title text, content text,
      metadata jsonb, content_hash text, embedding extensions.vector(1536)
    )
    ON CONFLICT (source_id, document_key) DO UPDATE SET
      variant_id = EXCLUDED.variant_id,
      document_type = EXCLUDED.document_type,
      title = EXCLUDED.title,
      content = EXCLUDED.content,
      metadata = EXCLUDED.metadata,
      content_hash = EXCLUDED.content_hash,
      embedding_model = EXCLUDED.embedding_model,
      embedding = EXCLUDED.embedding,
      updated_at = NOW()
  `, [sourceId, embeddingModel, JSON.stringify(entries)]);
}

export async function indexDocuments(
  client: PoolClient, sourceId: number, documents: IndexDocument[], observer?: IndexObserver,
): Promise<IndexProgress> {
  const batchSize = env.AI_EMBEDDING_BATCH_SIZE;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1) {
    throw new Error('AI_EMBEDDING_BATCH_SIZE must be a positive integer');
  }
  if (env.AI_EMBEDDING_DIMENSIONS !== vectorDimensions) {
    throw new Error(`AI_EMBEDDING_DIMENSIONS must match rag_documents (${vectorDimensions})`);
  }

  const embeddingModel = env.AI_EMBEDDING_MODEL;
  const existingRows = await client.query<{ document_key: string; content_hash: string; embedding_model: string }>(`
    SELECT document_key, content_hash, embedding_model
    FROM public.rag_documents
    WHERE source_id = $1 AND document_key = ANY($2::text[])
  `, [sourceId, documents.map(document => document.documentKey)]);
  const existing = new Map(existingRows.rows.map(row => [row.document_key, row]));
  const pending = documents.filter(document => {
    const previous = existing.get(document.documentKey);
    return previous?.content_hash !== document.contentHash || previous.embedding_model !== embeddingModel;
  });

  let indexed = 0;
  const skipped = documents.length - pending.length;
  await observer?.({ total: documents.length, indexed, skipped }, [], false);
  for (let offset = 0; offset < pending.length; offset += batchSize) {
    const batch = pending.slice(offset, offset + batchSize);
    try {
      const vectors = await embedBatch(batch.map(document => document.content));
      await upsertBatch(client, sourceId, batch, embeddingModel, vectors);
      indexed += batch.length;
    } catch (error) {
      await observer?.({ total: documents.length, indexed, skipped }, batch, true);
      const message = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Indexing batch ${offset + 1}-${offset + batch.length} of ${pending.length} failed after saving ${indexed} documents. ${message}`, { cause: error });
    }
    await observer?.({ total: documents.length, indexed, skipped }, batch, false);
  }

  return { total: documents.length, indexed, skipped };
}

export async function indexCatalog(limit?: number, observer?: IndexObserver): Promise<IndexProgress> {
  const client = await pool.connect();
  let locked = false;
  let destroyClient = false;
  try {
    const lock = await client.query<{ acquired: boolean }>(
      'SELECT pg_try_advisory_lock(hashtext($1)::bigint) AS acquired',
      [catalogLockKey],
    );
    locked = lock.rows[0].acquired;
    if (!locked) throw new Error('Another catalog indexing job is already running');

    const source = await client.query<{ id: number }>(`
      SELECT id FROM public.rag_sources
      WHERE source_key = $1 AND is_active = TRUE
    `, [catalogSourceKey]);
    const sourceId = source.rows[0]?.id;
    if (sourceId === undefined) throw new Error('Active catalog knowledge source not found');

    const documents = (await extractCatalog(limit)).map(buildDocument);
    const progress = await indexDocuments(client, sourceId, documents, observer);
    if (limit === undefined) {
      await client.query('UPDATE public.rag_sources SET last_indexed_at = NOW() WHERE id = $1', [sourceId]);
    }
    return progress;
  } finally {
    if (locked) {
      try {
        const unlock = await client.query<{ released: boolean }>(
          'SELECT pg_advisory_unlock(hashtext($1)::bigint) AS released',
          [catalogLockKey],
        );
        destroyClient = !unlock.rows[0].released;
      } catch {
        destroyClient = true;
      }
    }
    client.release(destroyClient);
  }
}
