import { pool } from '../../config/database.js';
import { requireDatabase } from '../auth/auth.service.js';
import type { InventoryReportFilters, OrderStatusFilters, Period, ProductReportFilters } from './reporting.validation.js';

/*
 * Báo cáo UC48–UC52. Chỉ ĐỌC dữ liệu, không sửa bản ghi nghiệp vụ.
 * BR15: doanh thu chỉ tính đơn "completed" (Hoàn tất), sau giảm giá; loại đơn hủy/chưa hoàn tất.
 * Bảng orders hiện có (migration 009) chưa có cột giảm giá/thanh toán/kênh. Nếu nhóm E (checkout) thêm các cột
 * discount_vnd, payment_status, channel, cancel_reason thì báo cáo tự dùng, không cần sửa code.
 */

interface OrderColumns { discount: boolean; payment: boolean; channel: boolean; cancelReason: boolean; alertSettings: boolean }
let columnCache: { at: number; value: OrderColumns } | null = null;

async function orderColumns(): Promise<OrderColumns> {
  if (columnCache && Date.now() - columnCache.at < 60_000) return columnCache.value;
  const result = await pool.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'orders'`
  );
  const names = new Set(result.rows.map(row => row.column_name));
  const alert = await pool.query<{ t: string | null }>(`SELECT to_regclass('inventory_alert_settings')::text AS t`);
  const value = {
    discount: names.has('discount_vnd'),
    payment: names.has('payment_status'),
    channel: names.has('channel'),
    cancelReason: names.has('cancel_reason'),
    alertSettings: alert.rows[0].t != null,
  };
  columnCache = { at: Date.now(), value };
  return value;
}

/** Khoảng thời gian [from 00:00, to+1 00:00) theo giờ Việt Nam. */
const RANGE = (column: string, a = 1, b = 2) =>
  `${column} >= ($${a}::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
   AND ${column} < ($${b}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`;

/** Điều kiện đơn được tính doanh thu (BR15). */
function revenueCondition(cols: OrderColumns): string {
  // COD (payment_status = 'not_required') thu tiền khi giao, nên đơn Hoàn tất vẫn tính doanh thu.
  return `o.status = 'completed'${cols.payment ? ` AND o.payment_status IN ('paid', 'not_required')` : ''}`;
}

/** CTE: tổng tiền hàng và giảm giá của từng đơn. */
function orderTotalsCte(cols: OrderColumns, where: string): string {
  return `order_totals AS (
    SELECT o.id, o.order_code, o.status, o.created_at, o.confirmed_at, o.user_id,
      ${cols.channel ? 'o.channel' : `'online'::text`} AS channel,
      COALESCE(SUM(oi.quantity), 0)::int AS items,
      COALESCE(SUM(oi.quantity * oi.unit_price_vnd), 0)::numeric AS gross,
      ${cols.discount ? 'COALESCE(MAX(o.discount_vnd), 0)' : '0'}::numeric AS discount
    FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
    WHERE ${where}
    GROUP BY o.id)`;
}

const num = (value: unknown) => Number(value ?? 0);

export class ReportingService {
  /** UC48 — Bảng điều khiển kinh doanh. */
  async dashboard(period: Period) {
    requireDatabase();
    const cols = await orderColumns();
    const params = [period.from, period.to];
    const [summary, statuses, daily, top, inventory, customers] = await Promise.all([
      pool.query(
        `WITH ${orderTotalsCte(cols, `${revenueCondition(cols)} AND ${RANGE('o.confirmed_at')}`)}
         SELECT COUNT(*)::int AS orders, COALESCE(SUM(gross - discount), 0) AS revenue, COALESCE(SUM(items), 0)::int AS items
         FROM order_totals`, params),
      pool.query(
        `SELECT o.status, COUNT(*)::int AS count FROM orders o WHERE ${RANGE('o.created_at')} GROUP BY o.status ORDER BY count DESC`, params),
      pool.query(
        `WITH days AS (
           SELECT d::date AS day FROM generate_series($1::date, $2::date, interval '1 day') d
         ), ${orderTotalsCte(cols, `${revenueCondition(cols)} AND ${RANGE('o.confirmed_at')}`)}
         SELECT to_char(days.day, 'YYYY-MM-DD') AS date,
           COALESCE(SUM(t.gross - t.discount), 0) AS revenue, COUNT(t.id)::int AS orders
         FROM days LEFT JOIN order_totals t
           ON (t.confirmed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = days.day
         GROUP BY days.day ORDER BY days.day`, params),
      pool.query(
        `SELECT v.sku, COALESCE(NULLIF(v.variant_name, ''), p.model_name) AS name,
           SUM(oi.quantity)::int AS quantity, SUM(oi.quantity * oi.unit_price_vnd) AS revenue
         FROM orders o JOIN order_items oi ON oi.order_id = o.id
         JOIN product_variants v ON v.id = oi.variant_id JOIN products p ON p.id = v.product_id
         WHERE ${revenueCondition(cols)} AND ${RANGE('o.confirmed_at')}
         GROUP BY v.id, p.model_name ORDER BY quantity DESC, revenue DESC LIMIT 5`, params),
      pool.query(
        `SELECT COUNT(*)::int AS sku_count,
           COALESCE(SUM(i.quantity_on_hand), 0)::int AS units,
           COALESCE(SUM(i.quantity_on_hand * COALESCE(v.selling_price_vnd, 0)), 0) AS value,
           COUNT(*) FILTER (WHERE i.quantity_on_hand - i.quantity_reserved <= 0)::int AS out_of_stock,
           COUNT(*) FILTER (WHERE i.quantity_on_hand - i.quantity_reserved > 0
             AND i.quantity_on_hand - i.quantity_reserved <= ${cols.alertSettings
               ? 'COALESCE((SELECT s.minimum_available FROM inventory_alert_settings s WHERE s.variant_id = v.id), 5)'
               : '5'})::int AS low_stock
         FROM inventory_items i JOIN product_variants v ON v.id = i.variant_id WHERE v.is_active`),
      pool.query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE ${RANGE('created_at')})::int AS new_in_period FROM customers`, params),
    ]);
    const s = summary.rows[0];
    const totalOrders = statuses.rows.reduce((sum, row) => sum + num(row.count), 0);
    const inv = inventory.rows[0];
    return {
      period,
      generatedAt: new Date().toISOString(),
      revenue: num(s.revenue),
      completedOrders: num(s.orders),
      itemsSold: num(s.items),
      averageOrderValue: num(s.orders) ? Math.round(num(s.revenue) / num(s.orders)) : 0,
      totalOrders,
      ordersByStatus: statuses.rows.map(row => ({ status: row.status, count: num(row.count) })),
      revenueByDay: daily.rows.map(row => ({ date: row.date, revenue: num(row.revenue), orders: num(row.orders) })),
      topProducts: top.rows.map(row => ({ sku: row.sku, name: row.name, quantity: num(row.quantity), revenue: num(row.revenue) })),
      inventory: {
        skuCount: num(inv.sku_count), totalUnits: num(inv.units), stockValue: num(inv.value),
        lowStock: num(inv.low_stock), outOfStock: num(inv.out_of_stock),
      },
      customers: { total: num(customers.rows[0].total), newInPeriod: num(customers.rows[0].new_in_period) },
      note: 'Doanh thu chỉ tính đơn Hoàn tất (BR15). Dữ liệu đơn hiện gồm đơn demo; tồn kho là số liệu mô phỏng.',
    };
  }

  /** UC49 — Báo cáo bán hàng và doanh thu theo ngày/tuần/tháng và theo kênh. */
  async sales(period: Period, groupBy: 'day' | 'week' | 'month') {
    requireDatabase();
    const cols = await orderColumns();
    const params = [period.from, period.to];
    const bucket = `date_trunc('${groupBy}', confirmed_at AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
    const cte = orderTotalsCte(cols, `${revenueCondition(cols)} AND ${RANGE('o.confirmed_at')}`);
    const [rows, channels, excluded] = await Promise.all([
      pool.query(
        `WITH ${cte}
         SELECT to_char(${bucket}, 'YYYY-MM-DD') AS period_start, COUNT(*)::int AS orders, SUM(items)::int AS items,
           SUM(gross) AS gross, SUM(discount) AS discount, SUM(gross - discount) AS revenue
         FROM order_totals GROUP BY ${bucket} ORDER BY ${bucket}`, params),
      pool.query(
        `WITH ${cte}
         SELECT channel, COUNT(*)::int AS orders, SUM(gross - discount) AS revenue FROM order_totals GROUP BY channel ORDER BY revenue DESC`, params),
      pool.query(
        `SELECT o.status, COUNT(*)::int AS count FROM orders o
         WHERE NOT (${revenueCondition(cols)}) AND ${RANGE('o.created_at')} GROUP BY o.status`, params),
    ]);
    const data = rows.rows.map(row => ({
      periodStart: row.period_start, orders: num(row.orders), items: num(row.items),
      grossRevenue: num(row.gross), discount: num(row.discount), revenue: num(row.revenue),
    }));
    const sum = (key: 'orders' | 'items' | 'grossRevenue' | 'discount' | 'revenue') => data.reduce((t, row) => t + row[key], 0);
    return {
      period, groupBy, generatedAt: new Date().toISOString(),
      rows: data,
      totals: { orders: sum('orders'), items: sum('items'), grossRevenue: sum('grossRevenue'), discount: sum('discount'), revenue: sum('revenue') },
      byChannel: channels.rows.map(row => ({ channel: row.channel, orders: num(row.orders), revenue: num(row.revenue) })),
      excludedOrders: excluded.rows.map(row => ({ status: row.status, count: num(row.count) })),
      note: 'Chỉ tính đơn Hoàn tất; đơn chờ xác nhận/đã xác nhận/đã hủy không được tính doanh thu (BR15).',
    };
  }

  /** UC50 — Doanh số theo sản phẩm (SKU), lọc theo danh mục / thương hiệu / từ khóa. */
  async products(filters: ProductReportFilters) {
    requireDatabase();
    const cols = await orderColumns();
    const params: unknown[] = [filters.from, filters.to];
    const where = [revenueCondition(cols), RANGE('o.confirmed_at')];
    if (filters.category) { params.push(filters.category); where.push(`(c.code = $${params.length} OR c.name = $${params.length})`); }
    if (filters.brand) { params.push(filters.brand.toLowerCase()); where.push(`lower(b.name) = $${params.length}`); }
    if (filters.q) {
      params.push(`%${filters.q.toLowerCase()}%`);
      where.push(`(lower(p.model_name) LIKE $${params.length} OR lower(v.sku) LIKE $${params.length} OR lower(coalesce(v.variant_name, '')) LIKE $${params.length})`);
    }
    params.push(filters.limit);
    const result = await pool.query(
      `SELECT v.sku, p.model_name AS product_name, v.variant_name, c.name AS category, b.name AS brand,
         (p.is_active AND v.is_active) AS is_active,
         SUM(oi.quantity)::int AS quantity, SUM(oi.quantity * oi.unit_price_vnd) AS revenue,
         COUNT(DISTINCT o.id)::int AS orders
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       JOIN product_variants v ON v.id = oi.variant_id JOIN products p ON p.id = v.product_id
       JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
       WHERE ${where.join(' AND ')}
       GROUP BY v.id, p.id, c.name, b.name
       ORDER BY quantity DESC, revenue DESC, v.sku
       LIMIT $${params.length}`, params);
    const rows = result.rows.map((row, index) => ({
      rank: index + 1, sku: row.sku, productName: row.product_name, variantName: row.variant_name,
      category: row.category, brand: row.brand, isActive: row.is_active,
      quantity: num(row.quantity), revenue: num(row.revenue), orders: num(row.orders),
    }));
    return {
      period: { from: filters.from, to: filters.to }, filters, generatedAt: new Date().toISOString(), rows,
      totals: { quantity: rows.reduce((t, r) => t + r.quantity, 0), revenue: rows.reduce((t, r) => t + r.revenue, 0) },
    };
  }

  /** UC51 — Báo cáo tồn kho: số lượng, giá trị tồn, mặt hàng dưới ngưỡng. */
  async inventory(filters: InventoryReportFilters) {
    requireDatabase();
    const cols = await orderColumns();
    const params: unknown[] = [filters.threshold];
    const where = ['v.is_active', 'p.is_active'];
    if (filters.category) { params.push(filters.category); where.push(`(c.code = $${params.length} OR c.name = $${params.length})`); }
    if (filters.q) {
      params.push(`%${filters.q.toLowerCase()}%`);
      where.push(`(lower(p.model_name) LIKE $${params.length} OR lower(v.sku) LIKE $${params.length})`);
    }
    const threshold = cols.alertSettings
      ? 'COALESCE((SELECT s.minimum_available FROM inventory_alert_settings s WHERE s.variant_id = v.id), $1)'
      : '$1';
    const result = await pool.query(
      `SELECT * FROM (
         SELECT v.sku, p.model_name AS product_name, v.variant_name, c.name AS category, b.name AS brand,
           i.id IS NOT NULL AS tracked,
           COALESCE(i.quantity_on_hand, 0)::int AS on_hand, COALESCE(i.quantity_reserved, 0)::int AS reserved,
           i.updated_at AS last_updated_at,
           GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)::int AS available,
           v.selling_price_vnd AS unit_price,
           (COALESCE(i.quantity_on_hand, 0) * COALESCE(v.selling_price_vnd, 0)) AS stock_value,
           (${threshold})::int AS threshold
         FROM product_variants v JOIN products p ON p.id = v.product_id
         JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
         LEFT JOIN inventory_items i ON i.variant_id = v.id
         WHERE ${where.join(' AND ')}
       ) x
       ${filters.level === 'out' ? 'WHERE available = 0' : filters.level === 'low' ? 'WHERE available <= threshold' : ''}
       ORDER BY (available = 0) DESC, (available <= threshold) DESC, available, sku`, params);
    const rows = result.rows.map(row => ({
      sku: row.sku, productName: row.product_name, variantName: row.variant_name, category: row.category, brand: row.brand,
      tracked: row.tracked, onHand: num(row.on_hand), reserved: num(row.reserved), available: num(row.available),
      lastUpdatedAt: row.last_updated_at ? new Date(row.last_updated_at).toISOString() : null,
      unitPrice: row.unit_price == null ? null : num(row.unit_price), stockValue: num(row.stock_value), threshold: num(row.threshold),
      level: num(row.available) === 0 ? 'out' : num(row.available) <= num(row.threshold) ? 'low' : 'ok',
    }));
    return {
      snapshotAt: new Date().toISOString(), filters, rows,
      summary: {
        skuCount: rows.length,
        totalUnits: rows.reduce((t, r) => t + r.onHand, 0),
        totalValue: rows.reduce((t, r) => t + r.stockValue, 0),
        lowStock: rows.filter(r => r.level === 'low').length,
        outOfStock: rows.filter(r => r.level === 'out').length,
        untracked: rows.filter(r => !r.tracked).length,
      },
      note: 'Số liệu tồn tại thời điểm xem; báo cáo chỉ đọc và không tự điều chỉnh số lượng.',
    };
  }

  /** UC52 — Báo cáo trạng thái đơn: số đơn theo trạng thái, thời gian xác nhận, danh sách chi tiết. */
  async orderStatus(filters: OrderStatusFilters) {
    requireDatabase();
    const cols = await orderColumns();
    const params = [filters.from, filters.to];
    const [byStatus, timing] = await Promise.all([
      pool.query(
        `SELECT o.status, COUNT(*)::int AS count FROM orders o WHERE ${RANGE('o.created_at')} GROUP BY o.status ORDER BY count DESC`, params),
      pool.query(
        `SELECT AVG(EXTRACT(EPOCH FROM (o.confirmed_at - o.created_at)) / 3600)
           FILTER (WHERE o.confirmed_at IS NOT NULL) AS avg_confirm_hours
         FROM orders o WHERE ${RANGE('o.created_at')}`, params),
    ]);
    let orders: unknown[] = [];
    if (filters.status) {
      const list = await pool.query(
        `WITH ${orderTotalsCte(cols, `o.status = $3 AND ${RANGE('o.created_at')}`)}
         SELECT t.order_code, t.status, t.created_at, t.confirmed_at, t.items, t.gross - t.discount AS total, t.channel,
           u.full_name AS customer_name, u.email AS customer_email
           ${cols.cancelReason ? ', (SELECT o2.cancel_reason FROM orders o2 WHERE o2.id = t.id) AS cancel_reason' : ', NULL::text AS cancel_reason'}
         FROM order_totals t LEFT JOIN users u ON u.id = t.user_id
         ORDER BY t.created_at DESC LIMIT 200`, [...params, filters.status]);
      orders = list.rows.map(row => ({
        orderCode: row.order_code, status: row.status, channel: row.channel,
        createdAt: new Date(row.created_at).toISOString(),
        confirmedAt: row.confirmed_at ? new Date(row.confirmed_at).toISOString() : null,
        items: num(row.items), total: num(row.total),
        customer: row.customer_name ? `${row.customer_name} (${row.customer_email})` : 'Khách vãng lai / đơn demo',
        cancelReason: row.cancel_reason,
      }));
    }
    const statuses = byStatus.rows.map(row => ({ status: row.status, count: num(row.count) }));
    const total = statuses.reduce((t, row) => t + row.count, 0);
    const cancelled = statuses.find(row => row.status === 'cancelled')?.count ?? 0;
    const avg = timing.rows[0].avg_confirm_hours;
    return {
      period: { from: filters.from, to: filters.to }, generatedAt: new Date().toISOString(),
      total, byStatus: statuses,
      cancellationRate: total ? Math.round((cancelled / total) * 1000) / 10 : 0,
      averageConfirmHours: avg == null ? null : Math.round(Number(avg) * 10) / 10,
      selectedStatus: filters.status || null,
      orders,
    };
  }
}

export const reportingService = new ReportingService();
