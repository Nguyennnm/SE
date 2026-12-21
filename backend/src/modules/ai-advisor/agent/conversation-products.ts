import { structuredSearch } from '../retrieval/structured.retriever.js';
import { catalogText, resolveCatalog } from './catalog.constraints.js';
import type { ProductReference } from './intent.router.js';

export interface ConversationProduct {
  sku: string;
  modelName: string;
  variantName: string;
}

interface ReferenceContext {
  lastShownSkus: readonly string[];
  recentProducts: readonly ConversationProduct[];
  cartItems?: ReadonlyArray<{ sku: string; name: string }>;
}

export function quotesCurrentMessage(message: string, excerpt: string): boolean {
  const quoted = catalogText(excerpt);
  return Boolean(quoted) && (' ' + catalogText(message) + ' ').includes(' ' + quoted + ' ');
}

export async function resolveProductReference(
  reference: ProductReference,
  message: string,
  context: ReferenceContext,
): Promise<string | null> {
  const { kind, value, mention } = reference;
  if (!quotesCurrentMessage(message, mention)) return null;
  const sku = value.toUpperCase();

  if (kind === 'sku') return quotesCurrentMessage(mention, value) ? sku : null;
  if (kind === 'display_position' || kind === 'cart_position') {
    const position = Number(value);
    if (!Number.isSafeInteger(position) || position < 1) return null;
    return (kind === 'display_position' ? context.lastShownSkus[position - 1] : context.cartItems?.[position - 1]?.sku) ?? null;
  }

  const recent = context.recentProducts.map(product => ({ sku: product.sku, names: [product.modelName, product.variantName] }));
  const cart = context.cartItems?.map(item => ({ sku: item.sku, names: [item.name] })) ?? [];
  const candidates = kind === 'cart' ? cart : recent;
  const matchingNames = candidates.filter(candidate => candidate.names.some(name => quotesCurrentMessage(name, mention)));
  if (matchingNames.length > 1) return null;
  if (kind === 'conversation' || kind === 'cart') {
    const chosen = candidates.find(candidate => candidate.sku.toUpperCase() === sku);
    return chosen && (!matchingNames.length || matchingNames[0].sku === chosen.sku) ? chosen.sku : null;
  }

  // Verify expanded nicknames against the products already shown in this conversation.
  const nicknameMatches = matchingNames[0];
  if (nicknameMatches?.names.some(name => quotesCurrentMessage(name, value))) return nicknameMatches.sku;

  if (!quotesCurrentMessage(mention, value)) return null;
  const lookup = await resolveCatalog(
    { intent: 'product_detail', referencedSkus: [], referencedModels: [value], usePreviousContext: false },
    { category: null, brands: [], gpu: null, gpuMode: null }, message, [], true,
  );
  if (lookup.ids.length !== 1) return null;
  const { variants: [row] } = await structuredSearch({ inStock: false }, lookup.ids);
  return row?.sku ?? null;
}
