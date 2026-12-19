import { pool } from '../src/config/database.js';
import { vectorSearch } from '../src/modules/ai-advisor/retrieval/vector.retriever.js';

try {
  const searchText = process.argv.slice(2).join(' ').trim() || 'Laptop học AI';
  const results = await vectorSearch(searchText, 5);
  console.table(results.map(item => ({
    title: item.title,
    sku: item.metadata.sku,
    similarity: item.similarity,
  })));
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error('Vector search failed:', message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
