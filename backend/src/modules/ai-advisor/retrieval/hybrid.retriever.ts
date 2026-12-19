import { env } from '../../../config/env.js';
import { keywordSearch, type KeywordSearchResult } from './keyword.retriever.js';
import { reciprocalRankFusion } from './ranker.js';
import { structuredSearch, type StructuredSearchFilters, type StructuredVariant } from './structured.retriever.js';
import { vectorSearch, type VectorSearchResult } from './vector.retriever.js';

type RankedDocument = (VectorSearchResult | KeywordSearchResult) & { rrfScore: number };

export interface HybridSearchResult {
  variant: StructuredVariant;
  documents: RankedDocument[];
  rrfScore: number;
}

export async function hybridSearch(
  userQuery: string,
  filters?: StructuredSearchFilters,
  topK = env.AI_CONTEXT_TOP_K,
  candidateVariantIds?: readonly number[],
): Promise<HybridSearchResult[]> {
  const text = userQuery.trim();
  if (!text) return [];
  if (!Number.isSafeInteger(topK) || topK < 1) throw new RangeError('Hybrid search limit must be a positive integer');

  const eligible = filters || candidateVariantIds
    ? await structuredSearch(filters ?? { inStock: false }, candidateVariantIds)
    : undefined;
  if (eligible?.eligibleVariantIds.length === 0) return [];

  const candidateLimit = Math.max(topK, env.AI_RETRIEVAL_TOP_K);
  const rankings = await Promise.all([
    vectorSearch(text, candidateLimit, eligible?.eligibleVariantIds),
    keywordSearch(text, candidateLimit, eligible?.eligibleVariantIds),
  ]);
  const ranked = reciprocalRankFusion<VectorSearchResult | KeywordSearchResult>(rankings, env.AI_RRF_K);

  // Each group keeps its highest-ranking document's position in the fused list.
  const groups = new Map<number, RankedDocument[]>();
  for (const document of ranked) {
    const group = groups.get(document.variant_id);
    if (group) group.push(document);
    else groups.set(document.variant_id, [document]);
  }

  const current = await structuredSearch(filters ?? { inStock: false }, [...groups.keys()]);
  const currentVariants = new Map(current.variants.map(variant => [variant.variant_id, variant]));
  const results: HybridSearchResult[] = [];
  for (const [variantId, documents] of groups) {
    const variant = currentVariants.get(variantId);
    if (!variant) continue;
    results.push({ variant, documents, rrfScore: documents[0].rrfScore });
    if (results.length === topK) break;
  }
  return results;
}
