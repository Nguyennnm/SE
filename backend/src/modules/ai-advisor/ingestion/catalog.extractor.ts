import { query } from '../../../config/database.js';

export interface CatalogRow {
  product_id: number;
  model_name: string;
  chipset: string | null;
  screen_inches: number | null;
  description: string | null;
  product_summary: string | null;
  product_specs: Record<string, unknown> | null;
  official_source_url: string | null;
  variant_id: number;
  sku: string;
  variant_name: string;
  ram_gb: number | null;
  storage_gb: number | null;
  variant_summary: string | null;
  variant_specs: Record<string, unknown> | null;
  category_code: string;
  category_name: string;
  brand: string;
}

export async function extractCatalog(limit?: number): Promise<CatalogRow[]> {
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) {
    throw new RangeError('Catalog extraction limit must be a non-negative integer');
  }

  const result = await query<CatalogRow>(`
    SELECT p.id AS product_id,
           p.model_name,
           p.chipset,
           p.screen_inches,
           p.description,
           p.short_description AS product_summary,
           p.specifications AS product_specs,
           p.official_source_url,
           v.id AS variant_id,
           v.sku,
           v.variant_name,
           v.ram_gb,
           v.storage_gb,
           v.short_description AS variant_summary,
           v.specifications AS variant_specs,
           c.code AS category_code,
           c.name AS category_name,
           b.name AS brand
    FROM public.product_variants v
    JOIN public.products p ON p.id = v.product_id
    JOIN public.categories c ON c.id = p.category_id
    JOIN public.brands b ON b.id = p.brand_id
    WHERE p.is_active = TRUE AND v.is_active = TRUE
    ORDER BY v.id
    LIMIT $1
  `, [limit ?? null]);

  return result.rows;
}
