import type { Pool } from 'pg';
import { AppError } from '../../middleware/errorHandler.js';
import type { CatalogChanges, CatalogFilters } from './catalogAdmin.validation.js';

const PAGE_SIZE = 20;
export type CatalogDatabase = Pick<Pool, 'query'>;
export type ColumnEntry = [string, unknown];

export function notFound(): never {
  throw new AppError('Không tìm thấy bản ghi.', 404, 'CATALOG_RECORD_NOT_FOUND');
}

export function catalogCriteria(filters: CatalogFilters, name: string, code: string) {
  const args: unknown[] = [];
  const where: string[] = [];
  const param = (value: unknown) => `$${args.push(value)}`;
  if (filters.q) {
    const q = param(filters.q);
    where.push(`(strpos(lower(unaccent(${name})), lower(unaccent(${q}::text))) > 0
      OR strpos(lower(${code}), lower(${q}::text)) > 0)`);
  }
  if (filters.status !== undefined) where.push(`r.is_active = ${param(filters.status)}`);
  return { args, where, param };
}

export async function catalogPage(db: CatalogDatabase, sql: string,
  criteria: ReturnType<typeof catalogCriteria>, page: number) {
  const { args, where, param } = criteria;
  const result = await db.query<{ total: number; items: unknown[] }>(
    `WITH matching AS MATERIALIZED (
      ${sql} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ), page AS (
      SELECT * FROM matching ORDER BY sort_id DESC LIMIT ${PAGE_SIZE} OFFSET ${param((page - 1) * PAGE_SIZE)}
    )
    SELECT (SELECT count(*)::int FROM matching) AS total,
      COALESCE(jsonb_agg(to_jsonb(page) - 'sort_id' ORDER BY sort_id DESC), '[]'::jsonb) AS items
    FROM page`, args);
  const { total, items } = result.rows[0];
  return { items, pagination: { page, pageSize: PAGE_SIZE, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) } };
}

export function insertClause(entries: ColumnEntry[]) {
  const columns = entries.map(([column]) => column).join(', ');
  const placeholders = entries.map((_, index) => `$${index + 1}`).join(', ');
  return `(${columns}) VALUES (${placeholders})`;
}

export function updateClause(entries: ColumnEntry[]) {
  return entries.map(([column], index) => `${column} = $${index + 1}`).join(', ');
}

const fields = 'id::text AS id, code, name, description, is_active';

export interface CatalogSummary {
  total: number;
  active: number;
  inactive: number;
  linkedProducts?: number;
}

export function taxonomyStore(db: Pool, table: 'categories' | 'brands') {
  const source = `public.${table}`;
  const fk = table === 'categories' ? 'category_id' : 'brand_id';
  const richFields = `r.id::text AS id, r.code, r.name, r.description, r.is_active,
    (SELECT COUNT(*)::int FROM public.products p WHERE p.${fk} = r.id) AS product_count,
    (SELECT COUNT(*)::int FROM public.products p WHERE p.${fk} = r.id AND p.is_active) AS active_product_count`;
  return {
    async list(filters: CatalogFilters) {
      const [pageResult, summaryResult] = await Promise.all([
        catalogPage(db, `SELECT ${richFields}, r.id AS sort_id FROM ${source} r`,
          catalogCriteria(filters, 'r.name', 'r.code'), filters.page),
        db.query<{ total: number; active: number; inactive: number; linked_products: number }>(
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE is_active)::int AS active,
                  COUNT(*) FILTER (WHERE NOT is_active)::int AS inactive,
                  (SELECT COUNT(*)::int FROM public.products p WHERE p.${fk} IS NOT NULL) AS linked_products
           FROM ${source}`),
      ]);
      const row = summaryResult.rows[0];
      const summary: CatalogSummary = {
        total: Number(row?.total ?? 0),
        active: Number(row?.active ?? 0),
        inactive: Number(row?.inactive ?? 0),
        linkedProducts: Number(row?.linked_products ?? 0),
      };
      return { ...pageResult, summary };
    },
    async get(id: string) {
      const result = await db.query(`SELECT ${richFields} FROM ${source} r WHERE r.id = $1`, [id]);
      return result.rows[0] ?? notFound();
    },
    async create(changes: CatalogChanges) {
      const entries = Object.entries(changes);
      const result = await db.query<{ id: string }>(`INSERT INTO ${source} ${insertClause(entries)} RETURNING id::text AS id`,
        entries.map(([, value]) => value));
      return this.get(result.rows[0].id);
    },
    async update(id: string, changes: CatalogChanges) {
      const entries = Object.entries(changes);
      const result = await db.query<{ id: string }>(`UPDATE ${source} SET ${updateClause(entries)}
        WHERE id = $${entries.length + 1} RETURNING id::text AS id`, [...entries.map(([, value]) => value), id]);
      if (!result.rows[0]) notFound();
      return this.get(result.rows[0].id);
    },
  };
}
