import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { query } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { AppError } from '../../../middleware/errorHandler.js';
import { withConversationTransaction } from '../agent/conversation.memory.js';
import { extractCatalog } from '../ingestion/catalog.extractor.js';
import { buildDocument } from '../ingestion/document.builder.js';
import type { IndexDocument } from '../ingestion/indexer.service.js';

export const sourceInput = z.strictObject({
  sourceKey: z.string().trim().regex(/^[a-z][a-z0-9_-]{1,59}$/),
  type: z.enum(['faq', 'policy']),
  name: z.string().trim().min(1).max(120),
  documents: z.array(z.strictObject({
    key: z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{0,119}$/i),
    title: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(12000),
  })).min(1).max(100),
});

export interface Source {
  id: number; sourceKey: string; type: 'catalog' | 'faq' | 'policy'; name: string;
  active: boolean; lastIndexedAt: string | null; entryCount: number; indexedCount: number; pendingCount: number;
}
export type JobKind = 'reindex' | 'validate';
export interface Job {
  id: string; sourceId: number; kind: JobKind; status: 'pending' | 'running' | 'completed' | 'failed';
  progress: { total: number; indexed: number; skipped: number } | null;
  result: Record<string, number> | null; error: string | null;
  createdAt: string; startedAt: string | null; finishedAt: string | null;
}
export const jobFields = `id, source_id AS "sourceId", kind, status, progress, result, error,
  created_at AS "createdAt", started_at AS "startedAt", finished_at AS "finishedAt"`;

export async function listSources() {
  const { rows } = await query<Source>(`
    SELECT s.id, s.source_key AS "sourceKey", s.source_type AS type, s.name, s.is_active AS active,
      s.last_indexed_at AS "lastIndexedAt",
      (SELECT COUNT(*) FROM public.rag_source_entries e WHERE e.source_id = s.id) AS "entryCount",
      (SELECT COUNT(*) FROM public.rag_documents d WHERE d.source_id = s.id) AS "indexedCount",
      (SELECT COUNT(*) FROM public.rag_source_entries e
        LEFT JOIN public.rag_documents d ON d.source_id = e.source_id AND d.document_key = e.document_key
        WHERE e.source_id = s.id AND (d.id IS NULL OR d.content_hash <> e.content_hash OR d.embedding_model <> $1)
      ) AS "pendingCount"
    FROM public.rag_sources s ORDER BY (s.source_type = 'catalog') DESC, s.name, s.id
  `, [env.AI_EMBEDDING_MODEL]);
  return rows;
}

export async function importSource(input: z.infer<typeof sourceInput>) {
  if (new Set(input.documents.map(document => document.key)).size !== input.documents.length) {
    throw new AppError('Mã tài liệu trong nguồn phải khác nhau.', 400, 'AI_SOURCE_DUPLICATE_KEY');
  }
  return withConversationTransaction(async client => {
    const { rows: [source] } = await client.query<{ id: number }>(`
      INSERT INTO public.rag_sources (source_key, source_type, name)
      VALUES ($1, $2, $3)
      ON CONFLICT (source_key) DO UPDATE SET name = EXCLUDED.name
      WHERE rag_sources.source_type = EXCLUDED.source_type AND rag_sources.is_active
      RETURNING id
    `, [input.sourceKey, input.type, input.name]);
    if (!source) throw new AppError('Mã nguồn đã được dùng cho loại khác hoặc nguồn đã tắt.', 409, 'AI_SOURCE_CONFLICT');
    const documents = input.documents.map(document => ({
      ...document,
      content_hash: createHash('sha256').update(JSON.stringify([document.title, document.content])).digest('hex'),
    }));
    await client.query(`
      INSERT INTO public.rag_source_entries (source_id, document_key, title, content, content_hash)
      SELECT $1, doc.key, doc.title, doc.content, doc.content_hash
      FROM jsonb_to_recordset($2::jsonb) AS doc(key text, title text, content text, content_hash text)
      ON CONFLICT (source_id, document_key) DO UPDATE
      SET title = EXCLUDED.title, content = EXCLUDED.content, content_hash = EXCLUDED.content_hash
      WHERE rag_source_entries.content_hash <> EXCLUDED.content_hash
    `, [source.id, JSON.stringify(documents)]);
    return { id: source.id, imported: input.documents.length };
  });
}

export async function sourceDocuments(source: Pick<Source, 'id' | 'type'>): Promise<IndexDocument[]> {
  if (source.type === 'catalog') return (await extractCatalog()).map(buildDocument);
  const { rows } = await query<{ document_key: string; title: string; content: string; content_hash: string }>(`
    SELECT document_key, title, content, content_hash FROM public.rag_source_entries WHERE source_id = $1 ORDER BY document_key
  `, [source.id]);
  const documentType = source.type;
  return rows.map(row => ({
    variantId: null, documentKey: row.document_key, documentType,
    title: row.title, content: row.content,
    contentHash: row.content_hash,
    metadata: {},
  }));
}

export async function validateSource(source: Pick<Source, 'id' | 'type'>) {
  const [expected, records, failures] = await Promise.all([
    sourceDocuments(source),
    query<{ document_key: string; content_hash: string; embedding_model: string; valid: boolean }>(`
      SELECT document_key, content_hash, embedding_model, extensions.vector_dims(embedding) = $2 AS valid
      FROM public.rag_documents WHERE source_id = $1
    `, [source.id, env.AI_EMBEDDING_DIMENSIONS]),
    query<{ document_key: string; content_hash: string }>(`
      SELECT document_key, content_hash FROM public.rag_index_failures WHERE source_id = $1 AND embedding_model = $2
    `, [source.id, env.AI_EMBEDDING_MODEL]),
  ]);
  const indexedByKey = new Map(records.rows.map(row => [row.document_key, row]));
  const failedHashes = new Map(failures.rows.map(row => [row.document_key, row.content_hash]));
  const expectedKeys = new Set(expected.map(row => row.documentKey));
  let indexed = 0, stale = 0, failed = 0, missing = 0;
  for (const document of expected) {
    const existing = indexedByKey.get(document.documentKey);
    if (existing?.valid && existing.embedding_model === env.AI_EMBEDDING_MODEL && existing.content_hash === document.contentHash) indexed++;
    else if (failedHashes.get(document.documentKey) === document.contentHash) failed++;
    else if (existing) stale++;
    else missing++;
  }
  return {
    total: expected.length, indexed, stale, failed, missing,
    orphaned: records.rows.filter(row => !expectedKeys.has(row.document_key)).length,
    coverage: expected.length ? indexed / expected.length : 0,
  };
}

export async function getStats() {
  const sources = await listSources();
  const catalog = sources.find(source => source.sourceKey === 'product_catalog' && source.active);
  if (!catalog) throw new AppError('Chưa có nguồn Catalog hoạt động.', 503, 'AI_CATALOG_SOURCE_MISSING');
  const [stats, jobs] = await Promise.all([
    validateSource(catalog),
    query<Job>(`SELECT ${jobFields} FROM public.rag_index_jobs ORDER BY created_at DESC, id DESC LIMIT 12`),
  ]);
  return { ...stats, activeSku: stats.total, jobs: jobs.rows };
}

export async function enqueueJob(kind: JobKind, sourceId: number | undefined, userId: number) {
  return withConversationTransaction(async client => {
    const { rows: [source] } = await client.query<{ id: number }>(`
      SELECT id FROM public.rag_sources
      WHERE is_active AND (($1::bigint IS NULL AND source_key = 'product_catalog') OR id = $1)
      FOR UPDATE
    `, [sourceId ?? null]);
    if (!source) throw new AppError('Không tìm thấy nguồn kiến thức hoạt động.', 404, 'AI_SOURCE_NOT_FOUND');
    const { rows: [existing] } = await client.query<Job>(`
      SELECT ${jobFields} FROM public.rag_index_jobs WHERE source_id = $1 AND kind = $2 AND status IN ('pending','running')
    `, [source.id, kind]);
    if (existing) return existing;
    const { rows: [job] } = await client.query<Job>(`
      INSERT INTO public.rag_index_jobs (id, source_id, kind, requested_by) VALUES ($1,$2,$3,$4) RETURNING ${jobFields}
    `, [randomUUID(), source.id, kind, userId]);
    return job;
  });
}

export async function getJob(id: string) {
  const { rows: [job] } = await query<Job>(`SELECT ${jobFields} FROM public.rag_index_jobs WHERE id = $1`, [id]);
  if (!job) throw new AppError('Không tìm thấy tác vụ.', 404, 'AI_JOB_NOT_FOUND');
  return job;
}
