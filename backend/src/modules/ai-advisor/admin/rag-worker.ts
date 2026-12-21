import { pool } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { indexCatalog, indexDocuments, type IndexObserver } from '../ingestion/indexer.service.js';
import { sourceDocuments, validateSource, type Job, type Source } from './rag-admin.service.js';

export async function processRagJob(): Promise<boolean> {
  const client = await pool.connect();
  let locked = false;
  let destroy = false;
  try {
    const lock = await client.query<{ acquired: boolean }>('SELECT pg_try_advisory_lock(5526001) AS acquired');
    locked = lock.rows[0].acquired;
    if (!locked) return false;

    // A fresh lock owner can resume any job left running by a stopped process.
    const { rows: [job] } = await client.query<Pick<Job, 'id' | 'kind'> & Pick<Source, 'type' | 'active' | 'sourceKey'> & { sourceId: number }>(`
      WITH next AS (
        SELECT id FROM public.rag_index_jobs WHERE status IN ('running','pending')
        ORDER BY (status = 'running') DESC, created_at, id LIMIT 1
      )
      UPDATE public.rag_index_jobs j
      SET status = 'running', started_at = COALESCE(started_at, NOW()), progress = NULL
      FROM public.rag_sources s, next WHERE j.id = next.id AND j.source_id = s.id
      RETURNING j.id, j.kind, s.id AS "sourceId", s.source_type AS type,
        s.is_active AS active, s.source_key AS "sourceKey"
    `);
    if (!job) return false;

    const source = { id: job.sourceId, type: job.type };
    const observe: IndexObserver = async (progress, batch, failed) => {
      if (failed && batch.length) {
        await client.query(`
          INSERT INTO public.rag_index_failures (source_id, document_key, content_hash, embedding_model)
          SELECT $1, document_key, content_hash, $2
          FROM jsonb_to_recordset($3::jsonb) AS doc(document_key text, content_hash text)
          ON CONFLICT (source_id, document_key) DO UPDATE
          SET content_hash = EXCLUDED.content_hash, embedding_model = EXCLUDED.embedding_model
        `, [source.id, env.AI_EMBEDDING_MODEL, JSON.stringify(batch.map(document => ({
          document_key: document.documentKey, content_hash: document.contentHash,
        })))]);
      } else if (batch.length) {
        await client.query('DELETE FROM public.rag_index_failures WHERE source_id = $1 AND document_key = ANY($2::text[])',
          [source.id, batch.map(document => document.documentKey)]);
      }
      await client.query('UPDATE public.rag_index_jobs SET progress = $2::jsonb WHERE id = $1', [job.id, JSON.stringify(progress)]);
    };

    try {
      if (!job.active) throw new Error('Nguồn kiến thức đã tắt.');
      let result;
      if (job.kind === 'validate') {
        result = await validateSource(source);
      } else if (job.sourceKey === 'product_catalog') {
        result = await indexCatalog(undefined, observe);
      } else {
        result = await indexDocuments(client, source.id, await sourceDocuments(source), observe);
        await client.query('UPDATE public.rag_sources SET last_indexed_at = NOW() WHERE id = $1', [source.id]);
      }
      await client.query(`
        UPDATE public.rag_index_jobs SET status = 'completed', finished_at = NOW(), result = $2::jsonb, error = NULL WHERE id = $1
      `, [job.id, JSON.stringify(result)]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Tác vụ lập chỉ mục chưa hoàn tất.';
      await client.query(`
        UPDATE public.rag_index_jobs SET status = 'failed', finished_at = NOW(), error = $2 WHERE id = $1
      `, [job.id, message.slice(0, 300)]);
    }
    return true;
  } finally {
    if (locked) {
      try {
        const { rows: [unlock] } = await client.query<{ released: boolean }>('SELECT pg_advisory_unlock(5526001) AS released');
        destroy = !unlock.released;
      } catch { destroy = true; }
    }
    client.release(destroy);
  }
}

export function startRagWorker() {
  let stop = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: Promise<void> | undefined;
  let reported = false;
  const poll = () => {
    if (stop) return;
    current = (async () => {
      try {
        if (env.AI_ENABLED) await processRagJob();
        reported = false;
      } catch (error) {
        if (!reported && (error as { code?: string }).code !== '42P01') {
          console.warn('[RAG] Background queue is temporarily unavailable.');
        }
        reported = true;
      } finally {
        if (!stop) timer = setTimeout(poll, 4000);
      }
    })();
  };
  if (env.AI_ENABLED) poll();
  return async () => {
    stop = true;
    clearTimeout(timer);
    await current;
  };
}
