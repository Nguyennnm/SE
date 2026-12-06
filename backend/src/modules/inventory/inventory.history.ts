import { successResponse } from '../../shared/response.js';
import { requireInventory, type InventoryFeature } from './inventory.routes.js';
import { movementTypes } from './inventory.movement.js';
import { criteria, inventoryPage, missing } from './inventory.service.js';
import { entityId, inputText, invalid, listFilters, option } from './inventory.validation.js';

const columns = `m.id::text AS id, m.variant_id::text, v.sku, p.model_name AS product_name, v.variant_name,
  m.movement_type, m.on_hand_before, m.on_hand_after, m.reserved_before, m.reserved_after,
  m.actor_id, m.actor_name, m.source_type, m.source_id, m.reason, m.occurred_at`;
const source = `FROM public.inventory_movements m JOIN public.product_variants v ON v.id = m.variant_id
  JOIN public.products p ON p.id = v.product_id`;

function filterDate(value: unknown, label: string) {
  const day = inputText(value, label, 10);
  if (!day) return undefined;
  const parsed = new Date(day + 'T00:00:00Z');
  if (!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(day) || !Number.isFinite(parsed.getTime())
    || parsed.toISOString().slice(0, 10) !== day) invalid(`${label} không hợp lệ.`);
  return day;
}

export const historyFeature: InventoryFeature[] = [(router, db) => {
  router.get('/movements', requireInventory('inventory:history'), async (req, res) => {
    const { q, page } = listFilters(req.query);
    const from = filterDate(req.query.from, 'Ngày bắt đầu');
    const to = filterDate(req.query.to, 'Ngày kết thúc');
    if (from && to && from > to) invalid('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
    const type = option(req.query.type, movementTypes, 'Loại biến động');
    const filter = criteria(q);
    if (type) filter.where.push(`m.movement_type = ${filter.bind(type)}`);
    if (req.query.variant_id !== undefined) filter.where.push(`m.variant_id = ${filter.bind(entityId(req.query.variant_id, 'SKU'))}`);
    if (from) filter.where.push(`m.occurred_at >= (${filter.bind(from)}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
    if (to) filter.where.push(`m.occurred_at < ((${filter.bind(to)}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
    const result = await inventoryPage(db, `SELECT ${columns}, m.id AS sort_id ${source}`,
      filter, page, 'occurred_at DESC, sort_id DESC');
    res.json({ ...successResponse(result.items, undefined, result.pagination), observed_at: result.observed_at });
  });
  router.get('/movements/:id', requireInventory('inventory:history'), async (req, res) => {
    const result = await db.query(`SELECT ${columns} ${source} WHERE m.id = $1`, [entityId(req.params.id)]);
    res.json(successResponse(result.rows[0] ?? missing('Không tìm thấy biến động kho.')));
  });
}];
