import type { PoolClient } from 'pg';
import { isDatabaseConnected, pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { InventoryAlertFilters } from './inventory-alerts.validation.js';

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

const CURRENT_STOCK = `
  SELECT v.id AS variant_id, v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
         i.id IS NOT NULL AS tracked,
         COALESCE(i.quantity_on_hand, 0)::int AS on_hand,
         COALESCE(i.quantity_reserved, 0)::int AS reserved,
         GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)::int AS available,
         COALESCE(s.minimum_available, 5)::int AS minimum_available,
         i.updated_at AS inventory_updated_at
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  LEFT JOIN inventory_items i ON i.variant_id = v.id
  LEFT JOIN inventory_alert_settings s ON s.variant_id = v.id
  WHERE v.is_active AND p.is_active
`;

async function reconcileAlerts(client: PoolClient): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(37037)');
  await client.query(
    `UPDATE inventory_alerts a
     SET status = CASE WHEN stock.available < stock.minimum_available THEN a.status ELSE 'resolved' END,
         last_evaluated_at = NOW(),
         resolved_at = CASE WHEN stock.available < stock.minimum_available THEN a.resolved_at ELSE NOW() END
     FROM (${CURRENT_STOCK}) stock
     WHERE a.variant_id = stock.variant_id
       AND stock.tracked
       AND a.status IN ('open', 'processed')`
  );
  await client.query(
    `INSERT INTO inventory_alerts
       (variant_id, status, minimum_available, available_at_detection, inventory_updated_at_snapshot)
     SELECT stock.variant_id, 'open', stock.minimum_available, stock.available, stock.inventory_updated_at
     FROM (${CURRENT_STOCK}) stock
     WHERE stock.tracked AND stock.available < stock.minimum_available
       AND NOT EXISTS (
         SELECT 1 FROM inventory_alerts active
         WHERE active.variant_id = stock.variant_id AND active.status IN ('open', 'processed')
       )
     ON CONFLICT (variant_id) WHERE status IN ('open', 'processed') DO NOTHING`
  );
}

export class InventoryAlertsService {
  async listAlerts(filters: InventoryAlertFilters) {
    requireDatabase();
    return inTransaction(async client => {
      await reconcileAlerts(client);
      const baseWhere: string[] = [`a.status IN ('open', 'processed')`];
      const baseParams: unknown[] = [];
      if (filters.q) {
        baseParams.push(`%${filters.q.toLowerCase()}%`);
        baseWhere.push(`(lower(v.sku) LIKE $1 OR lower(v.variant_name) LIKE $1 OR lower(p.model_name) LIKE $1)`);
      }
      const summaryCondition = `WHERE ${baseWhere.join(' AND ')}`;
      const summaryQuery = await client.query<{ open_count: number; processed_count: number; out_of_stock_count: number }>(
        `SELECT COUNT(*) FILTER (WHERE a.status = 'open')::int AS open_count,
                COUNT(*) FILTER (WHERE a.status = 'processed')::int AS processed_count,
                COUNT(*) FILTER (WHERE a.status = 'open' AND i.id IS NOT NULL AND GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) = 0)::int AS out_of_stock_count
         FROM inventory_alerts a
         JOIN product_variants v ON v.id = a.variant_id
         JOIN products p ON p.id = v.product_id
         LEFT JOIN inventory_items i ON i.variant_id = v.id
         ${summaryCondition}`,
        baseParams
      );
      const where = [...baseWhere];
      const params = [...baseParams];
      if (filters.status) {
        params.push(filters.status);
        where.push(`a.status = $${params.length}`);
      }
      const condition = `WHERE ${where.join(' AND ')}`;
      const count = await client.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM inventory_alerts a
         JOIN product_variants v ON v.id = a.variant_id
         JOIN products p ON p.id = v.product_id
         ${condition}`,
        params
      );
      const offset = (filters.page - 1) * filters.pageSize;
      params.push(filters.pageSize, offset);
      const result = await client.query<{
        id: string; sku: string; product_name: string; status: string;
        minimum_available: number; available_at_detection: number; current_minimum: number;
        tracked: boolean; on_hand: number; reserved: number; available: number; inventory_updated_at: Date | null;
        inventory_updated_at_snapshot: Date | null; detected_at: Date; last_evaluated_at: Date;
        processed_at: Date | null; processed_by_name: string | null;
      }>(
        `SELECT a.id::text AS id, v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
                a.status, a.minimum_available, a.available_at_detection,
                COALESCE(s.minimum_available, 5)::int AS current_minimum,
                i.id IS NOT NULL AS tracked,
                COALESCE(i.quantity_on_hand, 0)::int AS on_hand,
                COALESCE(i.quantity_reserved, 0)::int AS reserved,
                GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)::int AS available,
                i.updated_at AS inventory_updated_at, a.inventory_updated_at_snapshot,
                a.detected_at, a.last_evaluated_at, a.processed_at,
                u.full_name AS processed_by_name
         FROM inventory_alerts a
         JOIN product_variants v ON v.id = a.variant_id
         JOIN products p ON p.id = v.product_id
         LEFT JOIN inventory_items i ON i.variant_id = v.id
         LEFT JOIN inventory_alert_settings s ON s.variant_id = v.id
         LEFT JOIN users u ON u.id = a.processed_by
         ${condition}
         ORDER BY CASE a.status WHEN 'open' THEN 0 ELSE 1 END, a.detected_at DESC, a.id DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );
      const untrackedParams: unknown[] = filters.q ? [`%${filters.q.toLowerCase()}%`] : [];
      const untrackedSearch = filters.q
        ? 'AND (lower(v.sku) LIKE $1 OR lower(v.variant_name) LIKE $1 OR lower(p.model_name) LIKE $1)'
        : '';
      const untracked = await client.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM product_variants v JOIN products p ON p.id = v.product_id
         LEFT JOIN inventory_items i ON i.variant_id = v.id
         WHERE v.is_active AND p.is_active AND i.id IS NULL ${untrackedSearch}`,
        untrackedParams
      );
      return {
        alerts: result.rows.map(row => ({
          id: row.id,
          sku: row.sku,
          productName: row.product_name,
          status: row.status,
          thresholdAtDetection: Number(row.minimum_available),
          availableAtDetection: Number(row.available_at_detection),
          threshold: Number(row.current_minimum),
          tracked: row.tracked,
          onHand: Number(row.on_hand),
          reserved: Number(row.reserved),
          available: Number(row.available),
          inventoryUpdatedAt: row.inventory_updated_at ? new Date(row.inventory_updated_at).toISOString() : null,
          inventoryUpdatedAtAtDetection: row.inventory_updated_at_snapshot
            ? new Date(row.inventory_updated_at_snapshot).toISOString() : null,
          detectedAt: new Date(row.detected_at).toISOString(),
          lastEvaluatedAt: new Date(row.last_evaluated_at).toISOString(),
          processedAt: row.processed_at ? new Date(row.processed_at).toISOString() : null,
          processedBy: row.processed_by_name,
        })),
        pagination: {
          page: filters.page,
          pageSize: filters.pageSize,
          total: Number(count.rows[0].total),
          totalPages: Math.max(1, Math.ceil(Number(count.rows[0].total) / filters.pageSize)),
        },
        summary: {
          openCount: Number(summaryQuery.rows[0]?.open_count ?? 0),
          processedCount: Number(summaryQuery.rows[0]?.processed_count ?? 0),
          outOfStockCount: Number(summaryQuery.rows[0]?.out_of_stock_count ?? 0),
        },
        untrackedCount: Number(untracked.rows[0].total),
        snapshotAt: new Date().toISOString(),
      };
    });
  }

  async listSettings(filters: InventoryAlertFilters) {
    requireDatabase();
    const params: unknown[] = [];
    const where = ['v.is_active', 'p.is_active'];
    if (filters.q) {
      params.push(`%${filters.q.toLowerCase()}%`);
      where.push(`(lower(v.sku) LIKE $1 OR lower(v.variant_name) LIKE $1 OR lower(p.model_name) LIKE $1)`);
    }
    const condition = `WHERE ${where.join(' AND ')}`;
    const count = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM product_variants v JOIN products p ON p.id = v.product_id
       ${condition}`,
      params
    );
    params.push(filters.pageSize, (filters.page - 1) * filters.pageSize);
    const result = await pool.query<{
      sku: string; product_name: string; tracked: boolean; on_hand: number;
      reserved: number; available: number; minimum_available: number;
      is_custom: boolean; updated_at: Date | null;
    }>(
      `SELECT v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
              i.id IS NOT NULL AS tracked,
              COALESCE(i.quantity_on_hand, 0)::int AS on_hand,
              COALESCE(i.quantity_reserved, 0)::int AS reserved,
              GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)::int AS available,
              COALESCE(s.minimum_available, 5)::int AS minimum_available,
              s.variant_id IS NOT NULL AS is_custom,
              s.updated_at
       FROM product_variants v JOIN products p ON p.id = v.product_id
       LEFT JOIN inventory_items i ON i.variant_id = v.id
       LEFT JOIN inventory_alert_settings s ON s.variant_id = v.id
       ${condition}
       ORDER BY v.sku
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const total = Number(count.rows[0].total);
    return {
      settings: result.rows.map(row => ({
        sku: row.sku,
        productName: row.product_name,
        tracked: row.tracked,
        onHand: Number(row.on_hand),
        reserved: Number(row.reserved),
        available: Number(row.available),
        minimumAvailable: Number(row.minimum_available),
        isCustom: row.is_custom,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
      })),
      pagination: { page: filters.page, pageSize: filters.pageSize, total, totalPages: Math.max(1, Math.ceil(total / filters.pageSize)) },
    };
  }

  async saveSetting(sku: string, minimumAvailable: number, userId: number) {
    requireDatabase();
    const result = await pool.query<{
      sku: string; product_name: string; minimum_available: number; updated_at: Date;
    }>(
      `WITH saved AS (
         INSERT INTO inventory_alert_settings (variant_id, minimum_available, updated_by)
         SELECT v.id, $2, $3
         FROM product_variants v JOIN products p ON p.id = v.product_id
         WHERE v.sku = $1 AND v.is_active AND p.is_active
         ON CONFLICT (variant_id) DO UPDATE
         SET minimum_available = EXCLUDED.minimum_available, updated_at = NOW(), updated_by = EXCLUDED.updated_by
         RETURNING variant_id, minimum_available, updated_at
       )
       SELECT v.sku, COALESCE(v.variant_name, p.model_name) AS product_name,
              saved.minimum_available, saved.updated_at
       FROM saved
       JOIN product_variants v ON v.id = saved.variant_id
       JOIN products p ON p.id = v.product_id`,
      [sku, minimumAvailable, userId]
    );
    const row = result.rows[0];
    if (!row) throw new AppError('Không tìm thấy sản phẩm/biến thể đang kinh doanh.', 404, 'INVENTORY_SKU_NOT_FOUND');
    return {
      sku: row.sku,
      productName: row.product_name,
      minimumAvailable: Number(row.minimum_available),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async processAlert(id: string, userId: number) {
    requireDatabase();
    const result = await pool.query<{
      id: string; status: string; processed_at: Date | null; processed_by_name: string | null;
    }>(
      `UPDATE inventory_alerts a
       SET status = 'processed', processed_at = COALESCE(a.processed_at, NOW()),
           processed_by = COALESCE(a.processed_by, $2)
       FROM product_variants v
       WHERE a.id = $1 AND v.id = a.variant_id AND a.status IN ('open', 'processed')
       RETURNING a.id::text AS id, a.status, a.processed_at,
         (SELECT full_name FROM users WHERE id = a.processed_by) AS processed_by_name`,
      [id, userId]
    );
    const row = result.rows[0];
    if (row) return {
      id: row.id, status: row.status,
      processedAt: row.processed_at ? new Date(row.processed_at).toISOString() : null,
      processedBy: row.processed_by_name,
    };
    const existing = await pool.query<{ status: string }>('SELECT status FROM inventory_alerts WHERE id = $1', [id]);
    if (!existing.rowCount) throw new AppError('Không tìm thấy cảnh báo tồn kho.', 404, 'INVENTORY_ALERT_NOT_FOUND');
    throw new AppError('Cảnh báo đã được xử lý hoặc đã được giải quyết.', 409, 'INVENTORY_ALERT_ALREADY_CLOSED');
  }
}

export const inventoryAlertsService = new InventoryAlertsService();
