import { query } from '../../../config/database.js';
import { normalize } from '../../catalog/product.facets.js';
import type { StructuredSearchFilters, StructuredVariant } from '../retrieval/structured.retriever.js';
import type { ConstraintState, Intent } from './intent.router.js';

const categoryAliases = new Map([
  ['may tinh xach tay', 'laptop'], ['notebook', 'laptop'],
  ['dien thoai', 'phone'], ['dien thoai thong minh', 'phone'], ['smartphone', 'phone'],
  ['may tinh bang', 'tablet'], ['ipad', 'tablet'],
]);

export function catalogText(value: string): string {
  return normalize(value.replace(/đ/gi, 'd')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export interface CatalogCategory {
  code: string;
  name: string;
}

export async function loadCatalogCategories(): Promise<CatalogCategory[]> {
  const { rows } = await query<CatalogCategory>(`
    SELECT code, name FROM public.categories WHERE is_active ORDER BY id
  `);
  return rows;
}

export function resolveCategoryCode(value: string, categories: readonly CatalogCategory[]): string | null {
  const text = catalogText(value);
  if (!text) return null;
  const exactCode = categories.find(({ code }) => catalogText(code) === text);
  if (exactCode) return exactCode.code;

  const alias = categoryAliases.get(text);
  const exactNames = categories.filter(({ code, name }) => catalogText(name) === text || code === alias);
  if (exactNames.length === 1) return exactNames[0].code;
  if (exactNames.length > 1) return null;

  // Accept a descriptive category only when it contains one unambiguous catalog category.
  const phrase = ` ${text} `;
  const contains = (term: string) => Boolean(term) && phrase.includes(` ${term} `);
  const matching = categories.filter(({ code, name }) =>
    contains(catalogText(code)) || contains(catalogText(name))
    || [...categoryAliases].some(([term, target]) => target === code && contains(term)));
  return matching.length === 1 ? matching[0].code : null;
}

interface CatalogVariant {
  variant_id: number;
  sku: string;
  model_name: string;
  category_code: string;
  category_name: string;
  brand: string;
  gpu: string | null;
}

export function matchesGpu(value: string | null, requested: string): boolean {
  const gpu = catalogText(value ?? '');
  const requirement = catalogText(requested);
  if (!gpu || !requirement) return false;
  if (requirement === 'nvidia') return /\b(?:nvidia|geforce|rtx|gtx|quadro)\b/.test(gpu);
  if (requirement === 'amd') return /\b(?:amd|radeon)\b/.test(gpu);
  if (requirement === 'intel') return /\b(?:intel|iris xe|arc)\b/.test(gpu);
  const discreteModel = /\b(rtx|gtx|rx)\s?(\d{4})(?:\s+(ti super|ti|super|xtx|xt))?\b/g;
  const [requestedModel] = requirement.matchAll(discreteModel);
  if (requestedModel) {
    return [...gpu.matchAll(discreteModel)].some(model => model.slice(1).every((part, i) => part === requestedModel[i + 1]));
  }
  const model = requirement.replace(/^(?:nvidia |amd |intel )?(?:geforce )?/, '');
  return model.length > 0 && (' ' + gpu + ' ').includes(' ' + model + ' ');
}

export function catalogPriceBounds(constraints: ConstraintState) {
  const { minPrice, minPriceExclusive, maxPrice, priceExclusive } = constraints;
  return {
    minPrice: minPrice == null ? undefined : minPrice + Number(Boolean(minPriceExclusive)),
    maxPrice: maxPrice === null ? undefined : maxPrice - Number(priceExclusive),
  };
}

export function structuredFilters(intent: Intent, constraints: ConstraintState): StructuredSearchFilters {
  const { minRamGb, ramMode, minStorageGb, storageMode } = constraints;
  return {
    ...catalogPriceBounds(constraints),
    minRamGb: ramMode === 'minimum' || ramMode === null ? minRamGb ?? undefined : undefined,
    exactRamGb: ramMode === 'exact' ? minRamGb ?? undefined : undefined,
    minStorageGb: storageMode === 'minimum' || storageMode === null ? minStorageGb ?? undefined : undefined,
    exactStorageGb: storageMode === 'exact' ? minStorageGb ?? undefined : undefined,
    storageType: constraints.storageType ?? undefined,
    inStock: constraints.inStock ?? (intent.intent === 'recommendation'),
  };
}

export async function resolveCatalog(
  intent: Pick<Intent, 'intent' | 'referencedSkus' | 'referencedModels' | 'usePreviousContext'>,
  constraints: Pick<ConstraintState, 'category' | 'brands' | 'gpu' | 'gpuMode'>,
  message: string,
  previousSkus: readonly string[],
  preferExactModels = false,
) {
  const { rows } = await query<CatalogVariant>(`
    SELECT v.id AS variant_id, v.sku, p.model_name, c.code AS category_code,
           c.name AS category_name, b.name AS brand, v.specifications->>'gpu' AS gpu
    FROM public.product_variants v
    JOIN public.products p ON p.id = v.product_id
    JOIN public.categories c ON c.id = p.category_id
    JOIN public.brands b ON b.id = p.brand_id
    WHERE v.is_active AND p.is_active
    ORDER BY v.id
  `);

  const skuTerms = new Set(intent.referencedSkus.map(sku => sku.toLowerCase()));
  const text = ' ' + catalogText(message) + ' ';
  const explicitSkus = new Set(rows.filter(row => text.includes(' ' + catalogText(row.sku) + ' '))
    .map(row => row.sku.toLowerCase()));
  const modelTerms = intent.referencedModels.map(catalogText).filter(model => model && text.includes(' ' + model + ' '));
  const requestedSkus = new Set([...skuTerms, ...explicitSkus]);
  const allowedSkus = new Set([
    ...explicitSkus, ...(intent.usePreviousContext ? previousSkus.map(sku => sku.toLowerCase()) : []),
  ]);
  const referenceRequested = requestedSkus.size > 0 || intent.referencedModels.length > 0;
  const usePreviousSkus = intent.usePreviousContext && !referenceRequested && intent.intent !== 'recommendation';
  const previousSkuSet = new Set(previousSkus.map(sku => sku.toLowerCase()));
  const withReference = referenceRequested || usePreviousSkus;
  const exactModel = (row: CatalogVariant, term: string) => {
    const model = catalogText(row.model_name);
    const brandPrefix = catalogText(row.brand) + ' ';
    return model === term || (model.startsWith(brandPrefix) && model.slice(brandPrefix.length) === term);
  };
  const exactTerms = new Set(preferExactModels ? modelTerms.filter(term => rows.some(row => exactModel(row, term))) : []);
  const matchesModel = (row: CatalogVariant, term: string) => exactTerms.has(term)
    ? exactModel(row, term) : (' ' + catalogText(row.model_name) + ' ').includes(' ' + term + ' ');
  const matchingReferences = withReference ? rows.filter(row => {
    const sku = row.sku.toLowerCase();
    return (requestedSkus.has(sku) && allowedSkus.has(sku))
      || (usePreviousSkus && previousSkuSet.has(sku))
      || modelTerms.some(term => matchesModel(row, term));
  }) : [];
  const matchedSkus = new Set(matchingReferences.map(row => row.sku.toLowerCase()));
  const missingSku = [...requestedSkus].some(sku => !matchedSkus.has(sku) || !allowedSkus.has(sku));
  const missingModel = intent.referencedModels.length !== modelTerms.length
    || modelTerms.some(term => !matchingReferences.some(row => matchesModel(row, term)));
  const unresolvedReference = missingSku || missingModel;

  const brands = new Set(constraints.brands.map(catalogText));
  const candidates = (withReference ? matchingReferences : rows).filter(row => (
    (!constraints.category || row.category_code === constraints.category)
    && (!brands.size || brands.has(catalogText(row.brand)))
    && (!constraints.gpu || constraints.gpuMode === 'preferred' || matchesGpu(row.gpu, constraints.gpu))
  ));

  return {
    ids: unresolvedReference ? [] : candidates.map(row => row.variant_id),
    explicitIds: candidates.filter(row => explicitSkus.has(row.sku.toLowerCase())).map(row => row.variant_id),
    hasReference: withReference,
    unresolvedReference,
    publicModels: [...new Set(matchingReferences.map(row => row.model_name))].slice(0, 3),
  };
}

export function matchesCurrentGpu(variant: StructuredVariant, constraints: ConstraintState): boolean {
  return constraints.gpu === null || constraints.gpuMode === 'preferred' || matchesGpu(variant.gpu, constraints.gpu);
}

export function matchesPreferences(variant: StructuredVariant, constraints: ConstraintState): number {
  let matches = 0;
  if (constraints.ramMode === 'preferred' && variant.ram_gb === constraints.minRamGb && variant.ram_gb !== null) matches++;
  if (constraints.storageMode === 'preferred' && variant.storage_gb === constraints.minStorageGb && variant.storage_gb !== null) matches++;
  if (constraints.gpuMode === 'preferred' && matchesGpu(variant.gpu, constraints.gpu ?? '')) matches++;
  return matches;
}
