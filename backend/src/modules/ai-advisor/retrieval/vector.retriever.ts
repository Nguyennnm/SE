import { query } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import { embedQuery } from '../providers/embedding.provider.js';

export interface VectorSearchResult {
  id: number;
  variant_id: number;
  title: string;
  content: string;
  metadata: { sku?: string; [key: string]: unknown };
  similarity: number;
}

export async function vectorSearch(
  userQuery: string,
  topK = env.AI_RETRIEVAL_TOP_K,
  eligibleVariantIds?: readonly number[],
): Promise<VectorSearchResult[]> {
  if (eligibleVariantIds?.length === 0) return [];
  const text = userQuery.trim();
  if (!text) throw new Error('Vector search query is empty');
  if (!Number.isSafeInteger(topK) || topK < 1) {
    throw new RangeError('Vector search limit must be a positive integer');
  }

  const embedding = await embedQuery(text);
  const result = await query<VectorSearchResult>(`
    SELECT d.id, d.variant_id, d.title, d.content, d.metadata,
           1 - (d.embedding OPERATOR(extensions.<=>) $1::extensions.vector) AS similarity
    FROM public.rag_documents d
    JOIN public.rag_sources s ON s.id = d.source_id
    JOIN public.product_variants v ON v.id = d.variant_id
    JOIN public.products p ON p.id = v.product_id
    WHERE p.is_active AND v.is_active AND s.is_active
      AND d.embedding_model = $2
      AND ($4::bigint[] IS NULL OR d.variant_id = ANY($4::bigint[]))
    ORDER BY d.embedding OPERATOR(extensions.<=>) $1::extensions.vector, d.id
    LIMIT $3
  `, [JSON.stringify(embedding), env.AI_EMBEDDING_MODEL, topK, eligibleVariantIds ?? null]);

  return result.rows;
}
