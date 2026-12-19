import { pool } from '../src/config/database.js';
import { indexCatalog } from '../src/modules/ai-advisor/ingestion/indexer.service.js';

try {
  const rawLimit = process.argv[2];
  const limit = rawLimit === undefined ? undefined : Number(rawLimit);
  if (process.argv.length > 3 || (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1))) {
    throw new Error('Usage: npx tsx scripts/rag-index.ts [positive SKU limit]');
  }

  console.table(await indexCatalog(limit));
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error('Indexing failed:', message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
