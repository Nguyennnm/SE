import { query } from '../../../config/database.js';
import { appendVariantPriceAndStockFilters, availableStockSql } from '../../catalog/variant-filters.js';

export interface StructuredSearchFilters {
  minRamGb?: number;
  minStorageGb?: number;
  exactRamGb?: number;
  exactStorageGb?: number;
  storageType?: 'ssd' | 'hdd' | 'emmc' | 'ufs';
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  skus?: readonly string[];
  includeTechnicalDetails?: boolean;
}

const storageTypePatterns: Record<NonNullable<StructuredSearchFilters['storageType']>, string> = {
  ssd: String.raw`\m(ssd|nvme)\M|solid[- ]state`,
  hdd: String.raw`\mhdd\M|hard[- ]disk`,
  emmc: String.raw`\memmc\M`,
  ufs: String.raw`\mufs\M`,
};

export interface StructuredVariant {
  product_id: number;
  model_name: string;
  variant_name: string;
  variant_id: number;
  sku: string;
  ram_gb: number | null;
  storage_gb: number | null;
  gpu: string | null;
  usage: string | null;
  selling_price_vnd: number | null;
  available_stock: number;
  technical_details?: {
    product: Record<string, unknown> | null;
    variant: Record<string, unknown> | null;
    chipset: string | null;
    screenInches: number | null;
  };
}

export async function structuredSearch(
  filters: StructuredSearchFilters,
  candidateVariantIds?: readonly number[],
): Promise<{ variants: StructuredVariant[]; eligibleVariantIds: number[] }> {
  if (candidateVariantIds?.length === 0) return { variants: [], eligibleVariantIds: [] };
  if (filters.skus?.length === 0) return { variants: [], eligibleVariantIds: [] };

  const { minRamGb, minStorageGb, exactRamGb, exactStorageGb, minPrice, maxPrice, inStock = true } = filters;
  const conditions = ['p.is_active = TRUE', 'v.is_active = TRUE'];
  const values: Array<number | string | readonly number[] | readonly string[]> = [];

  for (const [column, operator, capacity] of [
    ['ram_gb', '>=', minRamGb], ['storage_gb', '>=', minStorageGb],
    ['ram_gb', '=', exactRamGb], ['storage_gb', '=', exactStorageGb],
  ] as const) {
    if (capacity === undefined) continue;
    if (!Number.isSafeInteger(capacity) || capacity < 0) throw new RangeError(`${column} capacity must be a non-negative integer`);
    values.push(capacity);
    conditions.push(`v.${column} ${operator} $${values.length}`);
  }

  if (filters.storageType) {
    values.push(storageTypePatterns[filters.storageType]);
    conditions.push(`COALESCE(
      NULLIF(CONCAT_WS(' ', v.specifications->>'storage', v.specifications->>'storage_type',
        v.specifications->>'ssd', v.specifications->>'hdd'), ''),
      CONCAT_WS(' ', p.specifications->>'storage', p.specifications->>'storage_type',
        p.specifications->>'ssd', p.specifications->>'hdd')
    ) ~* $${values.length}`);
  }

  for (const price of [minPrice, maxPrice]) {
    if (price !== undefined && (!Number.isFinite(price) || price < 0)) {
      throw new RangeError('Price bounds must be non-negative numbers');
    }
  }
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new RangeError('Minimum price must not exceed maximum price');
  }
  appendVariantPriceAndStockFilters({ minPrice, maxPrice, inStock }, conditions, values);
  if (filters.skus) {
    values.push(filters.skus);
    conditions.push('UPPER(v.sku) = ANY($' + values.length + '::text[])');
  }
  if (candidateVariantIds !== undefined) {
    values.push(candidateVariantIds);
    conditions.push(`v.id = ANY($${values.length}::bigint[])`);
  }

  const { rows: variants } = await query<StructuredVariant>(`
    SELECT p.id AS product_id, p.model_name, v.id AS variant_id, v.sku, v.variant_name,
           v.ram_gb, v.storage_gb, v.specifications->>'gpu' AS gpu,
           COALESCE(NULLIF(v.specifications->>'usage', ''), NULLIF(p.specifications->>'usage', '')) AS usage,
           v.selling_price_vnd, ${availableStockSql} AS available_stock
           ${filters.includeTechnicalDetails ? `, jsonb_build_object(
             'product', p.specifications, 'variant', v.specifications,
             'chipset', p.chipset, 'screenInches', p.screen_inches
           ) AS technical_details` : ''}
    FROM public.product_variants v
    JOIN public.products p ON p.id = v.product_id
    LEFT JOIN public.inventory_items i ON i.variant_id = v.id
    WHERE ${conditions.join(' AND ')}
    ORDER BY v.id
  `, values);

  return { variants, eligibleVariantIds: variants.map(variant => variant.variant_id) };
}
