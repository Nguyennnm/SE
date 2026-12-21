import { structuredSearch } from '../retrieval/structured.retriever.js';
import { respondWithEvidence } from './chat.response.js';
import { resolveCatalog } from './catalog.constraints.js';
import type { ConstraintState, Intent } from './intent.router.js';
import { compareProducts } from './comparison.tools.js';
import { getToolArguments } from './tools.registry.js';

export async function runCatalogTool(message: string, intent: Intent, constraints: ConstraintState, previousSkus: string[]) {
  if (intent.intent === 'recommendation') {
    const args = await getToolArguments('search_products', { category: constraints.category, purpose: constraints.purpose, gpu: constraints.gpu });
    return respondWithEvidence(message, intent, constraints, previousSkus, args?.query);
  }
  if (intent.intent === 'product_detail') {
    const args = await getToolArguments('get_product_details', { skus: intent.referencedSkus });
    if (args?.skus.length === intent.referencedSkus.length &&
      args.skus.every((sku, index) => sku.toUpperCase() === intent.referencedSkus[index].toUpperCase())) {
      intent = { ...intent, referencedSkus: args.skus };
    }
  }
  return respondWithEvidence(message, intent, constraints, previousSkus);
}

export async function runComparisonTool(message: string, intent: Intent, constraints: ConstraintState, previousSkus: string[]) {
  const lookup = await resolveCatalog(intent, { ...constraints, category: null, brands: [], gpu: null }, message, previousSkus, true);
  if (!lookup.hasReference || lookup.ids.length < 2) return null;
  const { variants } = await structuredSearch({ inStock: false }, lookup.ids);
  const bySku = new Map(variants.map(row => [row.sku.toUpperCase(), row]));
  const previous = previousSkus.map((sku, index) => ({ sku, position: index + 1 }))
    .filter(({ sku }) => bySku.has(sku.toUpperCase()));
  const explicitIds = new Set(lookup.explicitIds);
  const required = variants.filter(row => explicitIds.has(row.variant_id)).map(row => row.sku.toUpperCase());
  const args = await getToolArguments('compare_products', {
    question: message,
    previousSuggestions: previous,
    proposedSkus: intent.referencedSkus,
    requiredSkus: required,
    requestedCount: intent.comparisonCount,
    candidates: variants.map(row => ({ sku: row.sku, model: row.model_name, version: row.variant_name })),
    additionalInstructions: 'Chọn đúng số mẫu và thứ tự khách yêu cầu. Chỉ bật benchmarks nếu khách hỏi rõ điểm hoặc kết quả đo hiệu năng.',
  });
  const supported = (skus: string[]) => skus.length >= 2 && new Set(skus).size === skus.length
    && (intent.comparisonCount == null || skus.length === intent.comparisonCount)
    && skus.every(sku => bySku.has(sku)) && required.every(sku => skus.includes(sku));
  const selected = args?.skus.map(sku => sku.toUpperCase()) ?? [];
  const proposed = intent.referencedSkus.map(sku => sku.toUpperCase());
  const all = [...bySku.keys()];
  const skus = supported(selected) ? selected
    : supported(proposed) ? proposed
      : !args && all.length === 2 && supported(all) ? all : null;
  if (!skus) return null;
  return compareProducts({ skus, purpose: constraints.purpose ?? undefined, benchmarks: args?.benchmarks }, message);
}
