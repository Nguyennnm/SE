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

export function taxonomyStore(db: Pool, table: 'categories' | 'brands') {
  const source = `public.${table}`;
  return {
    list(filters: CatalogFilters) {
      return catalogPage(db, `SELECT ${fields}, id AS sort_id FROM ${source} r`,
        catalogCriteria(filters, 'r.name', 'r.code'), filters.page);
    },
    async get(id: string) {
      const result = await db.query(`SELECT ${fields} FROM ${source} WHERE id = $1`, [id]);
      return result.rows[0] ?? notFound();
    },
    async create(changes: CatalogChanges) {
      const entries = Object.entries(changes);
      const result = await db.query(`INSERT INTO ${source} ${insertClause(entries)} RETURNING ${fields}`,
        entries.map(([, value]) => value));
      return result.rows[0];
    },
    async update(id: string, changes: CatalogChanges) {
      const entries = Object.entries(changes);
      const result = await db.query(`UPDATE ${source} SET ${updateClause(entries)}
        WHERE id = $${entries.length + 1} RETURNING ${fields}`, [...entries.map(([, value]) => value), id]);
      return result.rows[0] ?? notFound();
    },
  };
}
