import { structuredSearch } from '../retrieval/structured.retriever.js';
import { respondWithEvidence } from './chat.response.js';
import { catalogText, resolveCatalog } from './catalog.constraints.js';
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
  const lookup = await resolveCatalog(intent, { ...constraints, category: null, brands: [], gpu: null }, message, previousSkus);
  if (!lookup.hasReference || lookup.ids.length !== 2) return null;
  const { variants } = await structuredSearch({ inStock: false }, lookup.ids);
  if (variants.length !== 2) return null;
  const positions = new Map(intent.referencedSkus.map((sku, index) => [sku.toUpperCase(), index]));
  variants.sort((a, b) => (positions.get(a.sku.toUpperCase()) ?? 2) - (positions.get(b.sku.toUpperCase()) ?? 2));
  const skus = variants.map(row => row.sku);
  const args = await getToolArguments('compare_products', { skus });
  const confirmed = args?.skus.every((sku, index) => sku.toUpperCase() === skus[index].toUpperCase()) ? args.skus : skus;
  const benchmarks = /\b(?:benchmark|diem hieu nang|fps)\b/.test(catalogText(message));
  return compareProducts({ skus: confirmed, purpose: constraints.purpose ?? undefined, benchmarks });
}
