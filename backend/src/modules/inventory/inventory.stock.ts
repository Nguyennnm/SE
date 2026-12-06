import { successResponse } from '../../shared/response.js';
import { requireInventory, type InventoryFeature } from './inventory.routes.js';
import { criteria, inventoryAlertState, inventoryFields, inventoryJoin, inventoryPage, missing } from './inventory.service.js';
import { entityId, listFilters, option } from './inventory.validation.js';

export const stockFeature: InventoryFeature[] = [(router, db) => {
  router.get('/categories', requireInventory('inventory:read'), async (_req, res) => {
    const result = await db.query('SELECT id::text, name FROM public.categories ORDER BY name, id');
    res.json(successResponse(result.rows));
  });
  router.get('/stock', requireInventory('inventory:read'), async (req, res) => {
    const { q, page } = listFilters(req.query);
    const filter = criteria(q);
    const status = option(req.query.status, ['in-stock', 'out', 'low', 'missing'], 'Trạng thái tồn');
    if (req.query.category_id !== undefined && req.query.category_id !== '') {
      filter.where.push(`c.id = ${filter.bind(entityId(req.query.category_id, 'Danh mục'))}::bigint`);
    }
    if (status === 'in-stock') filter.where.push('i.quantity_on_hand > i.quantity_reserved');
    if (status === 'out') filter.where.push('i.quantity_on_hand = i.quantity_reserved');
    if (status === 'missing') filter.where.push('i.id IS NULL');
    if (status === 'low') filter.where.push(`(${inventoryAlertState}) IN ('low', 'handled')`);
    const result = await inventoryPage(db, `SELECT ${inventoryFields}, v.id AS sort_id ${inventoryJoin}`, filter, page, 'sku, sort_id');
    res.json({ ...successResponse(result.items, undefined, result.pagination), observed_at: result.observed_at });
  });
  router.get('/stock/:id', requireInventory('inventory:read'), async (req, res) => {
    const result = await db.query(`SELECT ${inventoryFields} ${inventoryJoin} WHERE v.id = $1`, [entityId(req.params.id)]);
    res.json(successResponse(result.rows[0] ?? missing('Không tìm thấy SKU.')));
  });
}];
