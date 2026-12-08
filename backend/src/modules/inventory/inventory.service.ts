import { isDatabaseConnected, pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';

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
