import { successResponse } from '../../shared/response.js';
import { inventoryActor, requireInventory, type InventoryFeature } from './inventory.routes.js';
import { conflict, criteria, inInventoryTransaction, inventoryAlertState, inventoryFields, inventoryJoin,
  inventoryPage, lockInventory, missing } from './inventory.service.js';
import { entityId, fields, inputText, listFilters, option, quantity } from './inventory.validation.js';

export const alertsFeature: InventoryFeature[] = [(router, db) => {
  router.get('/alerts', requireInventory('inventory:alerts:read', 'inventory:alerts:manage'), async (req, res) => {
    const { q, page } = listFilters(req.query);
    const status = option(req.query.status, ['low', 'handled', 'missing', 'normal', 'unconfigured'], 'Trạng thái cảnh báo');
    const filter = criteria(q);
    if (status) filter.where.push(`(${inventoryAlertState}) = ${filter.bind(status)}`);
    const result = await inventoryPage(db, `SELECT ${inventoryFields}, v.id AS sort_id,
      ${inventoryAlertState} AS alert_status, a.configured_at, a.acknowledged_at,
      i.stock_updated_at::text AS stock_token, a.configured_at::text AS config_token ${inventoryJoin}`,
    filter, page, 'sku, sort_id');
    res.json({ ...successResponse(result.items, undefined, result.pagination), observed_at: result.observed_at });
  });

  router.patch('/alerts/:id/threshold', requireInventory('inventory:alerts:manage'), async (req, res) => {
    const id = entityId(req.params.id, 'SKU');
    const input = fields(req.body, ['minimum_available']);
    const minimum = quantity(input.minimum_available, 'Ngưỡng tối thiểu');
    const actor = inventoryActor(res);
    await inInventoryTransaction(db, async client => {
      const variant = await client.query('SELECT id FROM public.product_variants WHERE id = $1 FOR KEY SHARE', [id]);
      if (!variant.rowCount) missing('Không tìm thấy SKU.');
      await lockInventory(client, id);
      await client.query(`INSERT INTO public.inventory_alert_settings(variant_id, minimum_available, configured_by)
        VALUES ($1, $2, $3)
        ON CONFLICT (variant_id) DO UPDATE SET minimum_available = EXCLUDED.minimum_available,
          configured_by = EXCLUDED.configured_by, configured_at = clock_timestamp(),
          acknowledged_by = NULL, acknowledged_at = NULL
        WHERE inventory_alert_settings.minimum_available IS DISTINCT FROM EXCLUDED.minimum_available`,
      [id, minimum, actor.id]);
    });
    res.json(successResponse({ variant_id: id, minimum_available: minimum }));
  });

  router.post('/alerts/:id/acknowledge', requireInventory('inventory:alerts:manage'), async (req, res) => {
    const id = entityId(req.params.id, 'SKU');
    const input = fields(req.body, ['stock_token', 'config_token']);
    const stockToken = input.stock_token === null ? null : inputText(input.stock_token, 'Thời điểm tồn', 60, true);
    const configToken = inputText(input.config_token, 'Phiên bản cấu hình', 60, true);
    const actor = inventoryActor(res);
    const result = await inInventoryTransaction(db, async client => {
      const stock = await lockInventory(client, id);
      if (!stock) conflict('INVENTORY_DATA_MISSING', 'Chưa có dữ liệu tồn cho SKU này.');
      const snapshot = await client.query<{ token: string | null }>(
        'SELECT stock_updated_at::text AS token FROM public.inventory_items WHERE variant_id = $1', [id]);
      const settings = await client.query<{ minimum_available: number; token: string }>(
        `SELECT minimum_available, configured_at::text AS token
          FROM public.inventory_alert_settings WHERE variant_id = $1 FOR UPDATE`, [id]);
      const config = settings.rows[0];
      if (!config) missing('SKU chưa có cấu hình cảnh báo.');
      if (snapshot.rows[0].token !== stockToken || config.token !== configToken) {
        conflict('INVENTORY_ALERT_STALE', 'Tồn hoặc ngưỡng đã đổi. Làm mới và kiểm tra lại cảnh báo.');
      }
      if (stock.quantity_on_hand - stock.quantity_reserved >= config.minimum_available) {
        conflict('INVENTORY_ALERT_RESOLVED', 'SKU này hiện ở mức tồn đủ ngưỡng.');
      }
      const update = await client.query(`UPDATE public.inventory_alert_settings
        SET acknowledged_at = COALESCE(acknowledged_at, clock_timestamp()), acknowledged_by = COALESCE(acknowledged_by, $2)
        WHERE variant_id = $1 RETURNING variant_id::text, acknowledged_at`, [id, actor.id]);
      return update.rows[0];
    });
    res.json(successResponse(result));
  });
}];
