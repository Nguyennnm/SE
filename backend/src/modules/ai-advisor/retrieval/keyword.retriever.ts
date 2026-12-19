import { query } from '../../../config/database.js';
import { env } from '../../../config/env.js';
import type { VectorSearchResult } from './vector.retriever.js';

export type KeywordSearchResult = Omit<VectorSearchResult, 'similarity'> & { score: number };

const technicalTerm = /\b(?:PV-\d+|(?:RTX|GTX|RX)\s*\d{4}(?:\s+(?:Ti|Super))?|Core\s+Ultra\s+[3579]|M[1-9](?:\s+(?:Pro|Max|Ultra))?)\b/gi;

const keywordSql = `
  WITH q AS (SELECT websearch_to_tsquery('pg_catalog.simple'::regconfig, $1) AS tsq)
  SELECT d.id, d.variant_id, d.title, d.content, d.metadata, ts_rank_cd(d.fts, q.tsq) AS score
  FROM public.rag_documents d
  JOIN public.rag_sources s ON s.id = d.source_id
  JOIN public.product_variants v ON v.id = d.variant_id
  JOIN public.products p ON p.id = v.product_id
  CROSS JOIN q
  WHERE d.fts @@ q.tsq
    AND s.is_active AND v.is_active AND p.is_active
    AND ($3::bigint[] IS NULL OR d.variant_id = ANY($3::bigint[]))
  ORDER BY score DESC, d.id
  LIMIT $2
`;

export async function keywordSearch(
  userQuery: string,
  topK = env.AI_RETRIEVAL_TOP_K,
  eligibleVariantIds?: readonly number[],
): Promise<KeywordSearchResult[]> {
  if (eligibleVariantIds?.length === 0) return [];
  const text = userQuery.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!text) return [];
  if (!Number.isSafeInteger(topK) || topK < 1) {
    throw new RangeError('Keyword search limit must be a positive integer');
  }

  const variantIds = eligibleVariantIds ?? null;
  const result = await query<KeywordSearchResult>(keywordSql, [text, topK, variantIds]);
  if (result.rows.length) return result.rows;

  // Preserve the caller's explicit websearch syntax.
  if (/"|\bOR\b|(?:^|\s)-\S/i.test(text)) return [];
  const terms = [...new Set((text.match(technicalTerm) ?? []).map(term =>
    term.toLowerCase().replace(/^(rtx|gtx|rx)\s*(\d)/, '$1 $2'),
  ))];
  if (terms.length === 0 || (terms.length === 1 && terms[0] === text.toLowerCase())) return [];

  const technicalQuery = terms.map(term => `"${term}"`).join(' ');
  const fallback = await query<KeywordSearchResult>(keywordSql, [technicalQuery, topK, variantIds]);
  return fallback.rows;
}
