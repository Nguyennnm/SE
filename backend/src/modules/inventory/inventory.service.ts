import { isDatabaseConnected, pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { InventoryMovementSearchFilters } from './inventory.validation.js';

export interface InventoryMovementFilters {
  page: number;
  pageSize: number;
}

function requireDatabase(): void {
  if (!isDatabaseConnected()) {
    throw new AppError('Chưa kết nối được database. Vui lòng thử lại sau.', 503, 'DATABASE_UNAVAILABLE');
  }
}

export class InventoryService {
  async searchMovements(filters: InventoryMovementSearchFilters) {
    requireDatabase();
    const where: string[] = [];
    const params: unknown[] = [];
    const bind = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };
    if (filters.from) {
      const start = bind(filters.from);
      where.push(`m.created_at >= (${start}::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`);
    }
    if (filters.to) {
      const end = bind(filters.to);
      where.push(`m.created_at < ((${end}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
    }
    if (filters.q) {
      const search = bind(`%${filters.q.toLowerCase()}%`);
      where.push(`(lower(v.sku) LIKE ${search} OR lower(v.variant_name) LIKE ${search} OR lower(p.model_name) LIKE ${search})`);
    }
    if (filters.type) where.push(`m.movement_type = ${bind(filters.type)}`);
    const condition = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countResult = await pool.query<{ total: number; total_in: number; total_out: number; unique_skus: number }>(
      `SELECT COUNT(*)::int AS total,
              COALESCE(SUM(CASE WHEN m.quantity_on_hand_delta > 0 THEN m.quantity_on_hand_delta ELSE 0 END), 0)::int AS total_in,
              COALESCE(SUM(CASE WHEN m.quantity_on_hand_delta < 0 THEN ABS(m.quantity_on_hand_delta) ELSE 0 END), 0)::int AS total_out,
              COUNT(DISTINCT m.variant_id)::int AS unique_skus
       FROM inventory_movements m
       JOIN product_variants v ON v.id = m.variant_id
       JOIN products p ON p.id = v.product_id
       ${condition}`,
      params
    );
    const offset = (filters.page - 1) * filters.pageSize;
    const limit = bind(filters.pageSize);
    const offsetParam = bind(offset);
    const result = await pool.query<{
      id: string; sku: string; product_name: string; movement_type: string;
      quantity_on_hand_before: number | null; quantity_on_hand_after: number | null;
      quantity_reserved_before: number | null; quantity_reserved_after: number | null;
      quantity_on_hand_delta: number; quantity_reserved_delta: number;
      reason: string; reference_code: string | null; changed_by_name: string | null; created_at: Date;
    }>(
      `SELECT m.id::text AS id, v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
              m.movement_type, m.quantity_on_hand_before, m.quantity_on_hand_after,
              m.quantity_reserved_before, m.quantity_reserved_after,
              m.quantity_on_hand_delta, m.quantity_reserved_delta,
              m.reason, m.reference_code, u.full_name AS changed_by_name, m.created_at
       FROM inventory_movements m
       JOIN product_variants v ON v.id = m.variant_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN users u ON u.id = m.changed_by
       ${condition}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT ${limit} OFFSET ${offsetParam}`,
      params
    );
    const stats = countResult.rows[0];
    const total = Number(stats.total);
    return {
      movements: result.rows.map(row => ({
        id: row.id,
        sku: row.sku,
        productName: row.product_name,
        type: row.movement_type,
        onHandBefore: row.quantity_on_hand_before == null ? null : Number(row.quantity_on_hand_before),
        onHandAfter: row.quantity_on_hand_after == null ? null : Number(row.quantity_on_hand_after),
        reservedBefore: row.quantity_reserved_before == null ? null : Number(row.quantity_reserved_before),
        reservedAfter: row.quantity_reserved_after == null ? null : Number(row.quantity_reserved_after),
        onHandDelta: Number(row.quantity_on_hand_delta),
        reservedDelta: Number(row.quantity_reserved_delta),
        reason: row.reason,
        referenceCode: row.reference_code,
        changedBy: row.changed_by_name,
        createdAt: new Date(row.created_at).toISOString(),
      })),
      summary: {
        totalIn: Number(stats.total_in ?? 0),
        totalOut: Number(stats.total_out ?? 0),
        uniqueSkus: Number(stats.unique_skus ?? 0),
      },
      pagination: {
        page: filters.page,
        pageSize: filters.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
      },
    };
  }

  async movementDetail(id: string) {
    requireDatabase();
    const result = await pool.query<{
      id: string; sku: string; product_name: string; movement_type: string;
      quantity_on_hand_before: number | null; quantity_on_hand_after: number | null;
      quantity_reserved_before: number | null; quantity_reserved_after: number | null;
      quantity_on_hand_delta: number; quantity_reserved_delta: number;
      reason: string; reference_code: string | null; changed_by_name: string | null; created_at: Date;
    }>(
      `SELECT m.id::text AS id, v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
              m.movement_type, m.quantity_on_hand_before, m.quantity_on_hand_after,
              m.quantity_reserved_before, m.quantity_reserved_after,
              m.quantity_on_hand_delta, m.quantity_reserved_delta,
              m.reason, m.reference_code, u.full_name AS changed_by_name, m.created_at
       FROM inventory_movements m
       JOIN product_variants v ON v.id = m.variant_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN users u ON u.id = m.changed_by
       WHERE m.id = $1`,
      [id]
    );
    const row = result.rows[0];
    if (!row) throw new AppError('Không tìm thấy giao dịch kho.', 404, 'INVENTORY_MOVEMENT_NOT_FOUND');
    return {
      id: row.id,
      sku: row.sku,
      productName: row.product_name,
      type: row.movement_type,
      onHandBefore: row.quantity_on_hand_before == null ? null : Number(row.quantity_on_hand_before),
      onHandAfter: row.quantity_on_hand_after == null ? null : Number(row.quantity_on_hand_after),
      reservedBefore: row.quantity_reserved_before == null ? null : Number(row.quantity_reserved_before),
      reservedAfter: row.quantity_reserved_after == null ? null : Number(row.quantity_reserved_after),
      onHandDelta: Number(row.quantity_on_hand_delta),
      reservedDelta: Number(row.quantity_reserved_delta),
      reason: row.reason,
      referenceCode: row.reference_code,
      changedBy: row.changed_by_name,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async movementHistory(sku: string, { page, pageSize }: InventoryMovementFilters) {
    requireDatabase();
    const variant = await pool.query<{
      id: number;
      sku: string;
      variant_name: string;
      model_name: string;
      on_hand: number;
      reserved: number;
      updated_at: Date | null;
    }>(
      `SELECT v.id, v.sku, v.variant_name, p.model_name,
              COALESCE(i.quantity_on_hand, 0)::int AS on_hand,
              COALESCE(i.quantity_reserved, 0)::int AS reserved,
              i.updated_at
       FROM product_variants v
       JOIN products p ON p.id = v.product_id
       LEFT JOIN inventory_items i ON i.variant_id = v.id
       WHERE v.sku = $1`,
      [sku]
    );
    const item = variant.rows[0];
    if (!item) throw new AppError('Không tìm thấy SKU.', 404, 'INVENTORY_SKU_NOT_FOUND');

    const offset = (page - 1) * pageSize;
    const [count, movements] = await Promise.all([
      pool.query<{ total: number }>(
        'SELECT COUNT(*)::int AS total FROM inventory_movements WHERE variant_id = $1',
        [item.id]
      ),
      pool.query<{
        movement_type: string; quantity_on_hand_delta: number; quantity_reserved_delta: number;
        reason: string; reference_code: string | null; changed_by_name: string | null; created_at: Date;
      }>(
        `SELECT m.movement_type, m.quantity_on_hand_delta, m.quantity_reserved_delta,
                m.reason, m.reference_code, u.full_name AS changed_by_name, m.created_at
         FROM inventory_movements m
         LEFT JOIN users u ON u.id = m.changed_by
         WHERE m.variant_id = $1
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT $2 OFFSET $3`,
        [item.id, pageSize, offset]
      ),
    ]);
    const total = Number(count.rows[0].total);
    return {
      sku: item.sku,
      productName: item.variant_name || item.model_name,
      onHand: Number(item.on_hand),
      reserved: Number(item.reserved),
      available: Math.max(Number(item.on_hand) - Number(item.reserved), 0),
      snapshotAt: new Date().toISOString(),
      lastUpdatedAt: item.updated_at ? new Date(item.updated_at).toISOString() : null,
      movements: movements.rows.map(row => ({
        type: row.movement_type,
        onHandDelta: Number(row.quantity_on_hand_delta),
        reservedDelta: Number(row.quantity_reserved_delta),
        reason: row.reason,
        referenceCode: row.reference_code,
        changedBy: row.changed_by_name,
        createdAt: new Date(row.created_at).toISOString(),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }
}

export const inventoryService = new InventoryService();
