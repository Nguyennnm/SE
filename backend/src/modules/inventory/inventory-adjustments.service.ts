import type { PoolClient } from 'pg';
import { isDatabaseConnected, pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { InventoryAdjustmentFilters } from './inventory-adjustments.validation.js';

const MAX_INTEGER = 2_147_483_647;

interface StockRow {
  variant_id: number;
  sku: string;
  product_name: string;
  on_hand: number;
  reserved: number;
}

interface AdjustmentRequestRow {
  id: string;
  variant_id: number;
  sku: string;
  product_name: string;
  requester_id: number;
  requester_name: string;
  quantity_delta: number;
  reason: string;
  evidence_basis: string;
  stock_before_request: number;
  reserved_at_request: number;
  projected_on_hand: number;
  status: string;
  requested_at: Date;
  approved_by_name: string | null;
  approved_at: Date | null;
  applied_by_name: string | null;
  applied_at: Date | null;
  applied_on_hand_before: number | null;
  applied_on_hand_after: number | null;
  current_on_hand: number;
  current_reserved: number;
}

function requireDatabase(): void {
  if (!isDatabaseConnected()) {
    throw new AppError('Chưa kết nối được database. Vui lòng thử lại sau.', 503, 'DATABASE_UNAVAILABLE');
  }
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function stockBySku(client: PoolClient, sku: string): Promise<StockRow> {
  const result = await client.query<StockRow>(
    `SELECT v.id AS variant_id, v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
            i.quantity_on_hand AS on_hand, i.quantity_reserved AS reserved
     FROM product_variants v JOIN products p ON p.id = v.product_id
     JOIN inventory_items i ON i.variant_id = v.id
     WHERE v.sku = $1 AND v.is_active AND p.is_active
     FOR UPDATE OF i`,
    [sku]
  );
  if (result.rows[0]) return result.rows[0];
  const exists = await client.query(
    `SELECT 1 FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE v.sku = $1 AND v.is_active AND p.is_active`,
    [sku]
  );
  if (!exists.rowCount) throw new AppError('Không tìm thấy sản phẩm/biến thể đang kinh doanh.', 404, 'INVENTORY_SKU_NOT_FOUND');
  throw new AppError('SKU chưa có dữ liệu tồn kho để đối chiếu.', 409, 'INVENTORY_DATA_UNAVAILABLE');
}

async function stockByVariant(client: PoolClient, variantId: number): Promise<StockRow> {
  const result = await client.query<StockRow>(
    `SELECT v.id AS variant_id, v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
            i.quantity_on_hand AS on_hand, i.quantity_reserved AS reserved
     FROM product_variants v JOIN products p ON p.id = v.product_id
     JOIN inventory_items i ON i.variant_id = v.id
     WHERE v.id = $1 AND v.is_active AND p.is_active
     FOR UPDATE OF i`,
    [variantId]
  );
  if (!result.rows[0]) throw new AppError('Không tìm thấy bản ghi tồn kho để áp dụng điều chỉnh.', 409, 'INVENTORY_DATA_UNAVAILABLE');
  return result.rows[0];
}

function projectedOnHand(stock: StockRow, quantityDelta: number): number {
  const projected = Number(stock.on_hand) + quantityDelta;
  if (projected < 0 || projected < Number(stock.reserved)) {
    throw new AppError('Điều chỉnh không thể làm tồn kho thấp hơn 0 hoặc lượng hàng đang giữ chỗ.', 409, 'ADJUSTMENT_BELOW_RESERVED');
  }
  if (projected > MAX_INTEGER) {
    throw new AppError('Số lượng tồn sau điều chỉnh vượt giới hạn cho phép.', 409, 'ADJUSTMENT_QUANTITY_OVERFLOW');
  }
  return projected;
}

function mapRequest(row: AdjustmentRequestRow) {
  return {
    id: row.id,
    sku: row.sku,
    productName: row.product_name,
    requesterId: Number(row.requester_id),
    requester: row.requester_name,
    quantityDelta: Number(row.quantity_delta),
    reason: row.reason,
    evidenceBasis: row.evidence_basis,
    stockBeforeRequest: Number(row.stock_before_request),
    reservedAtRequest: Number(row.reserved_at_request),
    projectedOnHand: Number(row.projected_on_hand),
    currentOnHand: Number(row.current_on_hand),
    currentReserved: Number(row.current_reserved),
    status: row.status,
    requestedAt: new Date(row.requested_at).toISOString(),
    approvedBy: row.approved_by_name,
    approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : null,
    appliedBy: row.applied_by_name,
    appliedAt: row.applied_at ? new Date(row.applied_at).toISOString() : null,
    appliedOnHandBefore: row.applied_on_hand_before == null ? null : Number(row.applied_on_hand_before),
    appliedOnHandAfter: row.applied_on_hand_after == null ? null : Number(row.applied_on_hand_after),
  };
}

export class InventoryAdjustmentsService {
  async listRequests(filters: InventoryAdjustmentFilters, userId: number, canViewAll: boolean) {
    requireDatabase();
    const baseWhere: string[] = [];
    const baseParams: unknown[] = [];
    const bindBase = (value: unknown) => {
      baseParams.push(value);
      return `$${baseParams.length}`;
    };
    if (filters.q) {
      const term = bindBase(`%${filters.q.toLowerCase()}%`);
      baseWhere.push(`(lower(v.sku) LIKE ${term} OR lower(v.variant_name) LIKE ${term}
        OR lower(p.model_name) LIKE ${term} OR lower(r.reason) LIKE ${term} OR lower(r.evidence_basis) LIKE ${term})`);
    }
    if (!canViewAll) baseWhere.push(`r.requester_id = ${bindBase(userId)}`);
    const baseCondition = baseWhere.length ? `WHERE ${baseWhere.join(' AND ')}` : '';
    const where = [...baseWhere];
    const params = [...baseParams];
    const bind = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };
    if (filters.status !== 'all') where.push(`r.status = ${bind(filters.status)}`);
    const condition = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const joins = `FROM inventory_adjustment_requests r
      JOIN product_variants v ON v.id = r.variant_id
      JOIN products p ON p.id = v.product_id
      JOIN users requester ON requester.id = r.requester_id`;
    const [count, summaryResult] = await Promise.all([
      pool.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total ${joins} ${condition}`,
        params
      ),
      pool.query<{ pending_count: number; approved_count: number; applied_count: number }>(
        `SELECT COUNT(*) FILTER (WHERE r.status = 'pending')::int AS pending_count,
                COUNT(*) FILTER (WHERE r.status = 'approved')::int AS approved_count,
                COUNT(*) FILTER (WHERE r.status = 'applied')::int AS applied_count
         ${joins} ${baseCondition}`,
        baseParams
      ),
    ]);
    const offset = (filters.page - 1) * filters.pageSize;
    const limit = bind(filters.pageSize);
    const offsetParam = bind(offset);
    const result = await pool.query<AdjustmentRequestRow>(
      `SELECT r.id::text AS id, r.variant_id, v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
              r.requester_id, requester.full_name AS requester_name, r.quantity_delta, r.reason, r.evidence_basis,
              r.stock_before_request, r.reserved_at_request, r.projected_on_hand, r.status, r.requested_at,
              approver.full_name AS approved_by_name, r.approved_at, applier.full_name AS applied_by_name,
              r.applied_at, r.applied_on_hand_before, r.applied_on_hand_after,
              COALESCE(i.quantity_on_hand, 0)::int AS current_on_hand,
              COALESCE(i.quantity_reserved, 0)::int AS current_reserved
       ${joins}
       LEFT JOIN users approver ON approver.id = r.approved_by
       LEFT JOIN users applier ON applier.id = r.applied_by
       LEFT JOIN inventory_items i ON i.variant_id = v.id
       ${condition}
       ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
                r.requested_at DESC, r.id DESC
       LIMIT ${limit} OFFSET ${offsetParam}`,
      params
    );
    const total = Number(count.rows[0].total);
    const stats = summaryResult.rows[0];
    return {
      requests: result.rows.map(mapRequest),
      summary: {
        pendingCount: Number(stats?.pending_count ?? 0),
        approvedCount: Number(stats?.approved_count ?? 0),
        appliedCount: Number(stats?.applied_count ?? 0),
      },
      pagination: {
        page: filters.page, pageSize: filters.pageSize, total,
        totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
      },
    };
  }

  async createRequest(
    userId: number,
    input: { sku: string; quantityDelta: number; reason: string; evidenceBasis: string }
  ) {
    requireDatabase();
    return inTransaction(async client => {
      const stock = await stockBySku(client, input.sku);
      const activeRequest = await client.query(
        `SELECT 1 FROM inventory_adjustment_requests
         WHERE variant_id = $1 AND status IN ('pending', 'approved')`,
        [stock.variant_id]
      );
      if (activeRequest.rowCount) {
        throw new AppError('SKU đang có một yêu cầu điều chỉnh chưa hoàn tất.', 409, 'ADJUSTMENT_ALREADY_PENDING');
      }
      const projected = projectedOnHand(stock, input.quantityDelta);
      const result = await client.query<{ id: string; requested_at: Date }>(
        `INSERT INTO inventory_adjustment_requests
           (variant_id, requester_id, quantity_delta, reason, evidence_basis,
            stock_before_request, reserved_at_request, projected_on_hand)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id::text AS id, requested_at`,
        [
          stock.variant_id, userId, input.quantityDelta, input.reason, input.evidenceBasis,
          Number(stock.on_hand), Number(stock.reserved), projected,
        ]
      );
      return {
        id: result.rows[0].id,
        sku: stock.sku,
        productName: stock.product_name,
        quantityDelta: input.quantityDelta,
        stockBeforeRequest: Number(stock.on_hand),
        projectedOnHand: projected,
        status: 'pending',
        requestedAt: new Date(result.rows[0].requested_at).toISOString(),
      };
    });
  }

  async approveRequest(id: string, managerId: number) {
    requireDatabase();
    return inTransaction(async client => {
      const requestResult = await client.query<{
        id: string; variant_id: number; requester_id: number; quantity_delta: number; status: string;
      }>(
        `SELECT id::text AS id, variant_id, requester_id, quantity_delta, status
         FROM inventory_adjustment_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const request = requestResult.rows[0];
      if (!request) throw new AppError('Không tìm thấy yêu cầu điều chỉnh.', 404, 'ADJUSTMENT_NOT_FOUND');
      if (request.status !== 'pending') throw new AppError('Chỉ yêu cầu đang chờ mới được phê duyệt.', 409, 'ADJUSTMENT_NOT_PENDING');
      if (Number(request.requester_id) === managerId) {
        throw new AppError('Người tạo yêu cầu không được tự phê duyệt.', 403, 'ADJUSTMENT_SELF_APPROVAL');
      }

      const stock = await stockByVariant(client, Number(request.variant_id));
      const projected = projectedOnHand(stock, Number(request.quantity_delta));
      const approved = await client.query(
        `UPDATE inventory_adjustment_requests
         SET status = 'approved', approved_by = $2, approved_at = NOW()
         WHERE id = $1 AND status = 'pending'`,
        [id, managerId]
      );
      if (!approved.rowCount) throw new AppError('Trạng thái yêu cầu vừa thay đổi; hãy tải lại.', 409, 'ADJUSTMENT_STATUS_CHANGED');
      return { id, status: 'approved', sku: stock.sku, projectedOnHand: projected };
    });
  }

  async applyRequest(id: string, userId: number) {
    requireDatabase();
    return inTransaction(async client => {
      const requestResult = await client.query<{
        id: string; variant_id: number; requester_id: number; approved_by: number | null;
        quantity_delta: number; reason: string; evidence_basis: string; status: string;
      }>(
        `SELECT id::text AS id, variant_id, requester_id, approved_by, quantity_delta, reason, evidence_basis, status
         FROM inventory_adjustment_requests WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const request = requestResult.rows[0];
      if (!request) throw new AppError('Không tìm thấy yêu cầu điều chỉnh.', 404, 'ADJUSTMENT_NOT_FOUND');
      if (request.status !== 'approved') {
        const code = request.status === 'applied' ? 'ADJUSTMENT_ALREADY_APPLIED' : 'ADJUSTMENT_NOT_APPROVED';
        const message = request.status === 'applied' ? 'Yêu cầu này đã được áp dụng.' : 'Yêu cầu cần được quản lý phê duyệt trước khi áp dụng.';
        throw new AppError(message, 409, code);
      }

      const stock = await stockByVariant(client, Number(request.variant_id));
      const before = Number(stock.on_hand);
      const reserved = Number(stock.reserved);
      const after = projectedOnHand(stock, Number(request.quantity_delta));
      const updated = await client.query(
        `UPDATE inventory_items
         SET quantity_on_hand = $2, updated_at = NOW()
         WHERE variant_id = $1 AND quantity_reserved <= $2`,
        [request.variant_id, after]
      );
      if (!updated.rowCount) throw new AppError('Tồn kho vừa thay đổi; yêu cầu chưa được áp dụng.', 409, 'ADJUSTMENT_STOCK_CHANGED');

      await client.query(
        `INSERT INTO inventory_movements
           (variant_id, movement_type, quantity_on_hand_delta, quantity_reserved_delta,
            quantity_on_hand_before, quantity_on_hand_after, quantity_reserved_before, quantity_reserved_after,
            reason, reference_code, changed_by)
         VALUES ($1, 'adjustment', $2, 0, $3, $4, $5, $5, $6, $7, $8)`,
        [
          request.variant_id, request.quantity_delta, before, after, reserved,
          `${request.reason} — Căn cứ: ${request.evidence_basis}`, `ADJ-${id}`, userId,
        ]
      );
      const applied = await client.query(
        `UPDATE inventory_adjustment_requests
         SET status = 'applied', applied_by = $2, applied_at = NOW(),
             applied_on_hand_before = $3, applied_on_hand_after = $4
         WHERE id = $1 AND status = 'approved'`,
        [id, userId, before, after]
      );
      if (!applied.rowCount) throw new AppError('Trạng thái yêu cầu vừa thay đổi; giao dịch đã được hủy.', 409, 'ADJUSTMENT_STATUS_CHANGED');
      return {
        id, sku: stock.sku, quantityDelta: Number(request.quantity_delta),
        onHandBefore: before, onHandAfter: after, reserved,
        status: 'applied',
      };
    });
  }
}

export const inventoryAdjustmentsService = new InventoryAdjustmentsService();
