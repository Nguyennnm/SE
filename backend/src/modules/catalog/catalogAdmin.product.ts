import type { Pool, PoolClient } from 'pg';
import { AppError } from '../../middleware/errorHandler.js';
import { successResponse } from '../../shared/response.js';
import type { CatalogRegistration } from './catalogAdmin.routes.js';
import { catalogCriteria, catalogPage, insertClause, notFound, updateClause,
  type CatalogDatabase, type ColumnEntry } from './catalogAdmin.service.js';
import { catalogChanges, catalogFilters, catalogId, invalid, optionalText, type CatalogChanges } from './catalogAdmin.validation.js';

interface ProductChanges extends CatalogChanges {
  category_id?: string;
  brand_id?: string;
  specifications?: Record<string, unknown>;
  official_source_url?: string | null;
}

const fields = `r.id::text AS id, r.slug AS code, r.model_name AS name,
  r.description, r.is_active, r.category_id::text, c.name AS category_name,
  r.brand_id::text, b.name AS brand_name, r.specifications, r.official_source_url,
  EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id = r.id AND v.is_active) AS has_active_variant,
  (SELECT COUNT(*)::int FROM public.product_variants v WHERE v.product_id = r.id) AS variant_count,
  (SELECT COUNT(*)::int FROM public.product_variants v WHERE v.product_id = r.id AND v.is_active) AS active_variant_count,
  (SELECT MIN(v.selling_price_vnd)::bigint FROM public.product_variants v WHERE v.product_id = r.id AND v.is_active AND v.selling_price_vnd IS NOT NULL) AS min_price,
  (SELECT MAX(v.selling_price_vnd)::bigint FROM public.product_variants v WHERE v.product_id = r.id AND v.is_active AND v.selling_price_vnd IS NOT NULL) AS max_price,
  (SELECT COALESCE(SUM(GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)), 0)::int
     FROM public.product_variants v
     LEFT JOIN public.inventory_items i ON i.variant_id = v.id
     WHERE v.product_id = r.id AND v.is_active) AS total_stock,
  (SELECT img.image_url FROM public.product_images img WHERE img.product_id = r.id ORDER BY img.display_order NULLS LAST, img.id ASC LIMIT 1) AS image_url`;
const source = `FROM public.products r
  JOIN public.categories c ON c.id = r.category_id
  JOIN public.brands b ON b.id = r.brand_id`;

// Older catalogs have no status column and treat all categories and brands as active.
const referenceActive = "COALESCE((to_jsonb(r)->>'is_active')::boolean, TRUE)";

function validateProduct(body: unknown, creating: boolean): ProductChanges {
  const { input, changes } = catalogChanges(body, creating, { code: 160, name: 255 },
    ['category_id', 'brand_id', 'specifications', 'official_source_url']);
  const product: ProductChanges = changes;
  for (const key of ['category_id', 'brand_id'] as const) {
    if (creating || Object.hasOwn(input, key)) product[key] = catalogId(input[key], key, true);
  }
  if (Object.hasOwn(input, 'specifications')) {
    const specs = input.specifications;
    if (specs === null || typeof specs !== 'object' || Array.isArray(specs)
      || JSON.stringify(specs).length > 20000 || Object.keys(specs).some(key => !key.trim() || key.length > 100)) {
      invalid('specifications', 'Thông số phải là dữ liệu JSON dạng đối tượng, tối đa 20.000 ký tự.');
    }
    product.specifications = specs as Record<string, unknown>;
  }
  if (Object.hasOwn(input, 'official_source_url')) {
    const url = optionalText(input.official_source_url, 'official_source_url', 'URL nguồn', 2048);
    if (url !== null) {
      let parsed: URL;
      try { parsed = new URL(url); }
      catch { invalid('official_source_url', 'Nhập URL nguồn HTTP hoặc HTTPS hợp lệ.'); }
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        invalid('official_source_url', 'Nhập URL nguồn HTTP hoặc HTTPS hợp lệ.');
      }
    }
    product.official_source_url = url;
  }
  return product;
}

function productColumns(changes: ProductChanges): ColumnEntry[] {
  const columns: Record<keyof ProductChanges, string> = {
    code: 'slug', name: 'model_name', description: 'description', is_active: 'is_active',
    category_id: 'category_id', brand_id: 'brand_id', specifications: 'specifications',
    official_source_url: 'official_source_url',
  };
  return (Object.keys(columns) as (keyof ProductChanges)[]).flatMap(key => {
    const value = changes[key];
    if (value === undefined) return [];
    return [[columns[key], key === 'specifications' ? JSON.stringify(value) : value]];
  });
}

async function getProduct(db: CatalogDatabase, id: string) {
  const result = await db.query(`SELECT ${fields} ${source} WHERE r.id = $1`, [id]);
  return result.rows[0] ?? notFound();
}

async function transaction<T>(db: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function requireActiveReferences(client: PoolClient, categoryId: string, brandId: string) {
  for (const [resource, id, label, error] of [
    ['categories', categoryId, 'Danh mục', 'INVALID_CATEGORY_ID'],
    ['brands', brandId, 'Thương hiệu', 'INVALID_BRAND_ID'],
  ] as const) {
    // Hold the reference state stable until the product write commits.
    const result = await client.query<{ is_active: boolean }>(
      `SELECT ${referenceActive} AS is_active FROM public.${resource} r WHERE r.id = $1 FOR SHARE`, [id]);
    if (!result.rows[0]?.is_active) {
      throw new AppError(`${label} không tồn tại hoặc đã ngừng sử dụng.`, 400, error);
    }
  }
}

export const productAdmin: CatalogRegistration[] = [(router, db) => {
  router.get('/product-options', async (_req, res) => {
    const sql = (table: 'categories' | 'brands') => `SELECT r.id::text AS id, r.name,
      ${referenceActive} AS is_active FROM public.${table} r ORDER BY lower(r.name), r.id`;
    const [categories, brands] = await Promise.all([db.query(sql('categories')), db.query(sql('brands'))]);
    res.json(successResponse({ categories: categories.rows, brands: brands.rows }));
  });

  router.get('/products', async (req, res) => {
    const filters = catalogFilters(req.query);
    const criteria = catalogCriteria(filters, 'r.model_name', 'r.slug');
    for (const field of ['category_id', 'brand_id'] as const) {
      if (req.query[field] !== undefined) {
        criteria.where.push(`r.${field} = ${criteria.param(catalogId(req.query[field], field, true))}`);
      }
    }
    const [{ items, pagination }, summaryResult] = await Promise.all([
      catalogPage(db, `SELECT ${fields}, r.id AS sort_id ${source}`, criteria, filters.page),
      db.query<{ total: number; active: number; inactive: number; without_active_variant: number }>(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE r.is_active)::int AS active,
                COUNT(*) FILTER (WHERE NOT r.is_active)::int AS inactive,
                COUNT(*) FILTER (WHERE r.is_active AND NOT EXISTS (
                  SELECT 1 FROM public.product_variants v WHERE v.product_id = r.id AND v.is_active
                ))::int AS without_active_variant
         FROM public.products r`),
    ]);
    const row = summaryResult.rows[0];
    res.json({
      ...successResponse(items, undefined, pagination),
      summary: {
        total: Number(row?.total ?? 0),
        active: Number(row?.active ?? 0),
        inactive: Number(row?.inactive ?? 0),
        withoutActiveVariant: Number(row?.without_active_variant ?? 0),
      },
    });
  });

  router.get('/products/:id', async (req, res) => {
    res.json(successResponse(await getProduct(db, catalogId(req.params.id))));
  });

  router.post('/products', async (req, res) => {
    const changes = validateProduct(req.body, true);
    const entries = productColumns(changes);
    const record = await transaction(db, async client => {
      await requireActiveReferences(client, changes.category_id!, changes.brand_id!);
      const result = await client.query<{ id: string }>(
        `INSERT INTO public.products ${insertClause(entries)} RETURNING id::text AS id`, entries.map(([, value]) => value));
      return getProduct(client, result.rows[0].id);
    });
    res.status(201).json(successResponse(record, 'Đã tạo sản phẩm.'));
  });

  router.patch('/products/:id', async (req, res) => {
    const id = catalogId(req.params.id);
    const changes = validateProduct(req.body, false);
    const entries = productColumns(changes);
    const record = await transaction(db, async client => {
      const result = await client.query<{ category_id: string; brand_id: string }>(
        'SELECT category_id::text, brand_id::text FROM public.products WHERE id = $1 FOR UPDATE', [id]);
      const current = result.rows[0] ?? notFound();
      const discontinuing = changes.is_active === false && entries.length === 1;
      if (!discontinuing) {
        await requireActiveReferences(client, changes.category_id ?? current.category_id, changes.brand_id ?? current.brand_id);
      }
      await client.query(`UPDATE public.products SET ${updateClause(entries)} WHERE id = $${entries.length + 1}`,
        [...entries.map(([, value]) => value), id]);
      return getProduct(client, id);
    });
    res.json(successResponse(record, 'Đã cập nhật sản phẩm.'));
  });
}];
