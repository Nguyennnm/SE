import type { PoolClient } from 'pg';
import { successResponse } from '../../shared/response.js';
import { recordInventoryMovement } from './inventory.movement.js';
import { inventoryActor, requireInventory, type InventoryFeature, type InventoryPermission } from './inventory.routes.js';
import { conflict, criteria, inInventoryTransaction, inventoryFields, inventoryJoin, inventoryPage,
  lockInventory, missing } from './inventory.service.js';
import { entityId, fields, inputText, invalid, listFilters, option, quantity } from './inventory.validation.js';

const permissions: InventoryPermission[] = ['inventory:adjust:request', 'inventory:adjust:approve', 'inventory:adjust:apply'];
const columns = `r.id::text AS id, r.variant_id::text, r.request_key, r.expected_on_hand,
  r.expected_on_hand_version::text, r.reserved_at_request, r.counted_on_hand, r.reason, r.source_reference,
  r.requested_by, r.requester_name, r.requested_at, r.approved_by, r.approver_name, r.approved_at,
  r.applied_by, r.applier_name, r.applied_at, r.status,
  v.sku, v.variant_name, p.model_name AS product_name`;
const source = `FROM public.inventory_adjustment_requests r
  JOIN public.product_variants v ON v.id = r.variant_id JOIN public.products p ON p.id = v.product_id`;

interface Adjustment {
  id: string;
  variant_id: string;
  expected_on_hand: number;
  expected_on_hand_version: string;
  counted_on_hand: number;
  reason: string;
  source_reference: string | null;
  status: 'pending' | 'approved' | 'applied';
}

async function requestById(db: Pick<PoolClient, 'query'>, id: string, lock = false) {
  const result = await db.query<Adjustment>(`SELECT ${columns} ${source} WHERE r.id = $1 ${lock ? 'FOR UPDATE OF r' : ''}`, [id]);
  return result.rows[0] ?? missing('Không tìm thấy yêu cầu điều chỉnh.');
}

function requestInput(body: unknown) {
  const input = fields(body, ['variant_id', 'request_key', 'expected_on_hand', 'expected_on_hand_version',
    'counted_on_hand', 'reason', 'source_reference']);
  const key = inputText(input.request_key, 'Mã yêu cầu', 36, true).toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key)) invalid('Mã yêu cầu phải có định dạng UUID.');
  const expected = quantity(input.expected_on_hand, 'Tồn thực tế làm căn cứ');
  const counted = quantity(input.counted_on_hand, 'Số lượng đã đối chiếu');
  if (expected === counted) invalid('Số lượng đã đối chiếu phải khác tồn thực tế làm căn cứ.');
  return {
    key, expected, counted,
    variant: entityId(input.variant_id, 'SKU'),
    version: entityId(input.expected_on_hand_version, 'Phiên bản tồn', true),
    reason: inputText(input.reason, 'Lý do điều chỉnh', 1000, true),
    reference: inputText(input.source_reference, 'Mã chứng từ tham chiếu', 160) || null,
  };
}

function checkBaselines(stock: NonNullable<Awaited<ReturnType<typeof lockInventory>>>,
  expected: number, version: string, target: number) {
  if (target < stock.quantity_reserved) {
    conflict('INVENTORY_BELOW_RESERVED', 'Số lượng sau điều chỉnh thấp hơn lượng đang giữ chỗ.');
  }
  if (stock.quantity_on_hand !== expected || stock.on_hand_version !== version) {
    conflict('INVENTORY_CHANGED', 'Tồn thực tế đã thay đổi. Làm mới, đối chiếu rồi gửi yêu cầu mới.');
  }
}

export const adjustmentsFeature: InventoryFeature[] = [(router, db) => {
  router.get('/adjustment-items', requireInventory('inventory:adjust:request'), async (req, res) => {
    const { q, page } = listFilters(req.query);
    const filter = criteria(q);
    filter.where.push('i.id IS NOT NULL');
    if (req.query.variant_id !== undefined) filter.where.push(`v.id = ${filter.bind(entityId(req.query.variant_id, 'SKU'))}`);
    const result = await inventoryPage(db, `SELECT ${inventoryFields}, v.id AS sort_id ${inventoryJoin}`,
      filter, page, 'sku, sort_id');
    res.json({ ...successResponse(result.items, undefined, result.pagination), observed_at: result.observed_at });
  });

  router.get('/adjustments', requireInventory(...permissions), async (req, res) => {
    const { q, page } = listFilters(req.query);
    const filter = criteria(q);
    const status = option(req.query.status, ['pending', 'approved', 'applied'], 'Trạng thái điều chỉnh');
    if (status) filter.where.push(`r.status = ${filter.bind(status)}`);
    if (req.query.variant_id !== undefined) filter.where.push(`v.id = ${filter.bind(entityId(req.query.variant_id, 'SKU'))}`);
    const result = await inventoryPage(db, `SELECT ${columns}, r.id AS sort_id ${source}`,
      filter, page, 'requested_at DESC, sort_id DESC');
    res.json({ ...successResponse(result.items, undefined, result.pagination), observed_at: result.observed_at });
  });

  router.get('/adjustments/:id', requireInventory(...permissions), async (req, res) => {
    res.json(successResponse(await requestById(db, entityId(req.params.id))));
  });

  router.post('/adjustments', requireInventory('inventory:adjust:request'), async (req, res) => {
    const input = requestInput(req.body);
    const actor = inventoryActor(res);
    const result = await inInventoryTransaction(db, async client => {
      const replay = async () => {
        const result = await client.query<Adjustment>(
          `SELECT ${columns} ${source} WHERE r.requested_by = $1 AND r.request_key = $2`, [actor.id, input.key]);
        const record = result.rows[0];
        if (!record) return undefined;
        if (record.variant_id !== input.variant || record.expected_on_hand !== input.expected ||
          record.expected_on_hand_version !== input.version || record.counted_on_hand !== input.counted ||
          record.reason !== input.reason || record.source_reference !== input.reference) {
          conflict('INVENTORY_REQUEST_KEY_REUSED', 'Mã yêu cầu đã được dùng cho nội dung điều chỉnh khác.');
        }
        return { created: false, record };
      };
      const previous = await replay();
      if (previous) return previous;
      const stock = await lockInventory(client, input.variant);
      if (!stock) missing('Chưa có số liệu tồn cho SKU đã chọn.');
      const concurrent = await replay();
      if (concurrent) return concurrent;
      checkBaselines(stock, input.expected, input.version, input.counted);
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO public.inventory_adjustment_requests (variant_id, request_key, expected_on_hand,
          expected_on_hand_version, reserved_at_request, counted_on_hand, reason, source_reference, requested_by, requester_name)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
          ON CONFLICT (requested_by, request_key) DO NOTHING RETURNING id::text AS id`,
        [input.variant, input.key, input.expected, input.version, stock.quantity_reserved, input.counted,
          input.reason, input.reference, actor.id, actor.name]);
      if (!inserted.rows[0]) return (await replay())!;
      return { created: true, record: await requestById(client, inserted.rows[0].id) };
    });
    res.status(result.created ? 201 : 200).json(successResponse(result.record, 'Đã tiếp nhận yêu cầu điều chỉnh.'));
  });

  router.post('/adjustments/:id/approve', requireInventory('inventory:adjust:approve'), async (req, res) => {
    const id = entityId(req.params.id);
    const actor = inventoryActor(res);
    const record = await inInventoryTransaction(db, async client => {
      const request = await requestById(client, id, true);
      if (request.status !== 'pending') return request;
      await client.query(`UPDATE public.inventory_adjustment_requests SET approved_by = $2,
        approver_name = $3, approved_at = clock_timestamp() WHERE id = $1`, [id, actor.id, actor.name]);
      return requestById(client, id);
    });
    res.json(successResponse(record, 'Yêu cầu đã được duyệt.'));
  });

  router.post('/adjustments/:id/apply', requireInventory('inventory:adjust:apply'), async (req, res) => {
    const id = entityId(req.params.id);
    const actor = inventoryActor(res);
    const record = await inInventoryTransaction(db, async client => {
      const request = await requestById(client, id, true);
      if (request.status === 'applied') return request;
      if (request.status !== 'approved') {
        conflict('INVENTORY_APPROVAL_REQUIRED', 'Yêu cầu đang chờ quản lý duyệt. Tồn kho chưa thay đổi.');
      }
      const stock = await lockInventory(client, request.variant_id);
      if (!stock) missing('Chưa có số liệu tồn cho SKU đã chọn.');
      checkBaselines(stock, request.expected_on_hand, request.expected_on_hand_version, request.counted_on_hand);
      await client.query('UPDATE public.inventory_items SET quantity_on_hand = $2 WHERE variant_id = $1',
        [request.variant_id, request.counted_on_hand]);
      await recordInventoryMovement(client, {
        variantId: request.variant_id, type: 'adjustment', actor,
        before: { onHand: stock.quantity_on_hand, reserved: stock.quantity_reserved },
        after: { onHand: request.counted_on_hand, reserved: stock.quantity_reserved },
        source: { type: 'stock_adjustment', id }, reason: request.reason,
      });
      await client.query(`UPDATE public.inventory_adjustment_requests SET applied_by = $2,
        applier_name = $3, applied_at = clock_timestamp() WHERE id = $1`, [id, actor.id, actor.name]);
      return requestById(client, id);
    });
    res.json(successResponse(record, 'Đã áp dụng điều chỉnh tồn kho.'));
  });
}];
