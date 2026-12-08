import type { Pool, PoolClient } from 'pg';
import { AppError } from '../../middleware/errorHandler.js';

export const inventoryJoin = `FROM public.product_variants v
  JOIN public.products p ON p.id = v.product_id
  JOIN public.categories c ON c.id = p.category_id
  LEFT JOIN public.inventory_items i ON i.variant_id = v.id
  LEFT JOIN public.inventory_alert_settings a ON a.variant_id = v.id`;

export const inventoryFields = `v.id::text AS variant_id, v.sku, v.variant_name,
  p.model_name AS product_name, c.name AS category_name,
  (p.is_active AND v.is_active) AS is_sellable,
  i.quantity_on_hand, i.quantity_reserved,
  i.quantity_on_hand - i.quantity_reserved AS quantity_available,
  i.stock_updated_at, i.on_hand_version::text, a.minimum_available`;

export const inventoryAlertState = `CASE
  WHEN a.variant_id IS NULL THEN 'unconfigured'
  WHEN i.id IS NULL THEN 'missing'
  WHEN i.quantity_on_hand - i.quantity_reserved >= a.minimum_available THEN 'normal'
  WHEN a.acknowledged_at IS NOT NULL THEN 'handled'
  ELSE 'low' END`;

export interface Criteria { args: unknown[]; where: string[]; bind: (value: unknown) => string }

export function criteria(q: string): Criteria {
  const args: unknown[] = [];
  const where: string[] = [];
  const bind = (value: unknown) => `$${args.push(value)}`;
  if (q) {
    const term = bind(q) + '::text';
    where.push(`(strpos(lower(v.sku), lower(${term})) > 0
      OR strpos(lower(unaccent(p.model_name)), lower(unaccent(${term}))) > 0
      OR strpos(lower(unaccent(v.variant_name)), lower(unaccent(${term}))) > 0)`);
  }
  return { args, where, bind };
}

export async function inventoryPage(db: Pool, select: string, filter: Criteria, page: number, order: string) {
  const pageSize = 20;
  const offset = filter.bind((page - 1) * pageSize);
  const result = await db.query<{ total: number; items: unknown[]; observed_at: Date }>(
    `WITH matching AS MATERIALIZED (
      ${select} ${filter.where.length ? 'WHERE ' + filter.where.join(' AND ') : ''}
    ), paged AS (
      SELECT * FROM matching ORDER BY ${order} LIMIT ${pageSize} OFFSET ${offset}
    )
    SELECT (SELECT count(*)::int FROM matching) AS total, statement_timestamp() AS observed_at,
      COALESCE(jsonb_agg(to_jsonb(paged) - 'sort_id' ORDER BY ${order}), '[]'::jsonb) AS items
    FROM paged`, filter.args);
  const { total, items, observed_at } = result.rows[0];
  return { items, observed_at, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

export function missing(message: string): never {
  throw new AppError(message, 404, 'INVENTORY_NOT_FOUND');
}

export function conflict(code: string, message: string): never {
  throw new AppError(message, 409, code);
}

export async function inInventoryTransaction<T>(db: Pool, action: (client: PoolClient) => Promise<T>) {
  const client = await db.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); }
    catch { discard = true; }
    throw error;
  } finally {
    client.release(discard);
  }
}

export async function lockInventory(client: PoolClient, variantId: string) {
  const result = await client.query<{ quantity_on_hand: number; quantity_reserved: number; on_hand_version: string }>(
    `SELECT quantity_on_hand, quantity_reserved, on_hand_version::text
      FROM public.inventory_items WHERE variant_id = $1 FOR UPDATE`, [variantId]);
  return result.rows[0];
}
