import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { isDatabaseConnected, pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { AuthUser } from '../../middleware/authMiddleware.js';
import type { CheckoutInput } from './order.validation.js';
import type { PaymentResult, PaymentResultInput } from './order.validation.js';
import { promotionService } from '../promotions/promotion.service.js';
import { env } from '../../config/env.js';
import { dateFormat, ProductCode, VnpLocale } from 'vnpay';
import { parseVnpayQuery, vnpayClient } from './vnpay.js';

export interface CheckoutOrder {
  id: number;
  orderCode: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  paymentMethod: 'cod' | 'sandbox' | 'vnpay';
  paymentStatus: 'not_required' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'unverified';
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  items: Array<{ sku: string; name: string; quantity: number; unitPrice: number }>;
}

export interface TrackedOrder {
  id: number;
  orderCode: string;
  status: string;
  paymentMethod: 'cod' | 'sandbox' | 'vnpay';
  paymentStatus: string;
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  fullName: string;
  phone: string;
  shippingAddress: string;
  items: Array<{ sku: string; name: string; quantity: number; unitPrice: number }>;
  history: Array<{ status: string; note: string | null; createdAt: string }>;
  paymentTransactions: Array<{
    transactionCode: string;
    amount: number;
    status: string;
    createdAt: string;
    updatedAt: string;
  }>;
}

interface CartRow {
  cart_id: number;
  variant_id: number;
  sku: string;
  name: string;
  quantity: number;
  unit_price: number;
  available_stock: number;
  product_active: boolean;
  variant_active: boolean;
  coupon_code: string | null;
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

function canonicalHash(input: CheckoutInput, items: CheckoutInput['confirmedItems']): string {
  const payload = {
    fullName: input.fullName,
    phone: input.phone,
    address: input.address,
    paymentMethod: input.paymentMethod,
    couponCode: input.couponCode,
    items: [...items].sort((a, b) => a.sku.localeCompare(b.sku)),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

async function readOrder(client: PoolClient, orderId: number): Promise<CheckoutOrder> {
  const order = await client.query<{
    id: number; order_code: string; status: CheckoutOrder['status']; payment_method: 'cod' | 'sandbox' | 'vnpay';
    payment_status: CheckoutOrder['paymentStatus']; subtotal_vnd: number; discount_vnd: number;
    total_vnd: number; created_at: Date;
  }>(
    `SELECT id, order_code, status, payment_method, payment_status,
            subtotal_vnd, discount_vnd, total_vnd, created_at
     FROM orders WHERE id = $1`,
    [orderId]
  );
  const row = order.rows[0];
  if (!row) throw new AppError('Không tìm thấy đơn hàng.', 404, 'ORDER_NOT_FOUND');
  const items = await client.query<{ sku: string; name: string; quantity: number; unit_price_vnd: number }>(
    `SELECT v.sku, COALESCE(v.variant_name, p.model_name) AS name,
            oi.quantity, oi.unit_price_vnd
     FROM order_items oi
     JOIN product_variants v ON v.id = oi.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE oi.order_id = $1
     ORDER BY v.sku`,
    [orderId]
  );
  return {
    id: Number(row.id),
    orderCode: row.order_code,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    subtotal: Number(row.subtotal_vnd),
    discount: Number(row.discount_vnd),
    total: Number(row.total_vnd),
    createdAt: new Date(row.created_at).toISOString(),
    items: items.rows.map(item => ({
      sku: item.sku,
      name: item.name,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price_vnd),
    })),
  };
}

async function readCart(client: PoolClient, userId: number): Promise<CartRow[]> {
  const cart = await client.query<{ id: number; coupon_code: string | null }>(
    'SELECT id, coupon_code FROM shopping_carts WHERE user_id = $1 FOR UPDATE',
    [userId]
  );
  if (!cart.rows[0]) return [];
  // PostgreSQL không cho FOR UPDATE trên bảng ở phía LEFT JOIN (có thể NULL),
  // nên khóa dòng tồn kho của các SKU trong giỏ bằng một truy vấn riêng trước.
  await client.query(
    `SELECT i.id FROM inventory_items i
     JOIN cart_items ci ON ci.variant_id = i.variant_id
     WHERE ci.cart_id = $1
     ORDER BY i.variant_id
     FOR UPDATE OF i`,
    [cart.rows[0].id]
  );
  const result = await client.query<CartRow>(
    `SELECT c.id AS cart_id, ci.variant_id, v.sku,
            p.model_name AS name,
            ci.quantity, v.selling_price_vnd AS unit_price,
            GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock,
            p.is_active AS product_active, v.is_active AS variant_active, c.coupon_code
     FROM shopping_carts c
     JOIN cart_items ci ON ci.cart_id = c.id
     JOIN product_variants v ON v.id = ci.variant_id
     JOIN products p ON p.id = v.product_id
     LEFT JOIN inventory_items i ON i.variant_id = v.id
     WHERE c.id = $1
     ORDER BY v.sku
     FOR UPDATE OF ci, v, p`,
    [cart.rows[0].id]
  );
  return result.rows;
}

export class OrderService {
  async listOrders(user: AuthUser): Promise<Array<{
    id: number; orderCode: string; status: string; paymentMethod: string; paymentStatus: string;
    total: number; createdAt: string; itemCount: number;
  }>> {
    requireDatabase();
    const result = await pool.query<{
      id: number; order_code: string; status: string; payment_method: string; payment_status: string;
      total_vnd: number; created_at: Date; item_count: number;
    }>(
      `SELECT o.id, o.order_code, o.status, o.payment_method, o.payment_status,
              o.total_vnd, o.created_at,
              COALESCE(SUM(oi.quantity), 0)::int AS item_count
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = $1
       GROUP BY o.id
       ORDER BY o.created_at DESC, o.id DESC`,
      [user.id]
    );
    return result.rows.map(row => ({
      id: Number(row.id),
      orderCode: row.order_code,
      status: row.status,
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      total: Number(row.total_vnd),
      createdAt: new Date(row.created_at).toISOString(),
      itemCount: Number(row.item_count),
    }));
  }

  async orderDetail(user: AuthUser, orderCode: string): Promise<TrackedOrder> {
    requireDatabase();
    const found = await pool.query<{
      id: number; order_code: string; status: string; payment_method: 'cod' | 'sandbox' | 'vnpay';
      payment_status: string; subtotal_vnd: number; discount_vnd: number; total_vnd: number;
      created_at: Date; full_name: string | null; phone: string | null; shipping_address: string | null;
    }>(
      `SELECT id, order_code, status, payment_method, payment_status,
              subtotal_vnd, discount_vnd, total_vnd, created_at,
              full_name, phone, shipping_address
       FROM orders
       WHERE order_code = $1 AND user_id = $2`,
      [orderCode, user.id]
    );
    const row = found.rows[0];
    if (!row) throw new AppError('Không tìm thấy đơn hàng hoặc đơn hàng không thuộc tài khoản của bạn.', 404, 'ORDER_NOT_FOUND');

    const [items, history, paymentTransactions] = await Promise.all([
      pool.query<{ sku: string; name: string; quantity: number; unit_price_vnd: number }>(
        `SELECT v.sku, COALESCE(v.variant_name, p.model_name) AS name,
                oi.quantity, oi.unit_price_vnd
         FROM order_items oi
         JOIN product_variants v ON v.id = oi.variant_id
         JOIN products p ON p.id = v.product_id
         WHERE oi.order_id = $1
         ORDER BY v.sku`,
        [row.id]
      ),
      pool.query<{ status: string; note: string | null; created_at: Date }>(
        `SELECT status, note, created_at
         FROM order_status_history
         WHERE order_id = $1
         ORDER BY created_at ASC, id ASC`,
        [row.id]
      ),
      pool.query<{
        transaction_code: string; amount_vnd: number; status: string;
        created_at: Date; updated_at: Date;
      }>(
        `SELECT transaction_code, amount_vnd, status, created_at, updated_at
         FROM payment_transactions
         WHERE order_id = $1
         ORDER BY created_at ASC, id ASC`,
        [row.id]
      ),
    ]);
    return {
      id: Number(row.id),
      orderCode: row.order_code,
      status: row.status,
      paymentMethod: row.payment_method,
      paymentStatus: row.payment_status,
      subtotal: Number(row.subtotal_vnd),
      discount: Number(row.discount_vnd),
      total: Number(row.total_vnd),
      createdAt: new Date(row.created_at).toISOString(),
      fullName: row.full_name ?? '',
      phone: row.phone ?? '',
      shippingAddress: row.shipping_address ?? '',
      items: items.rows.map(item => ({
        sku: item.sku,
        name: item.name,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unit_price_vnd),
      })),
      history: history.rows.map(entry => ({
        status: entry.status,
        note: entry.note,
        createdAt: new Date(entry.created_at).toISOString(),
      })),
      paymentTransactions: paymentTransactions.rows.map(transaction => ({
        transactionCode: transaction.transaction_code,
        amount: Number(transaction.amount_vnd),
        status: transaction.status,
        createdAt: new Date(transaction.created_at).toISOString(),
        updatedAt: new Date(transaction.updated_at).toISOString(),
      })),
    };
  }

  async cancelOrder(user: AuthUser, orderCode: string, reason: string): Promise<{
    orderCode: string;
    status: 'cancelled';
    refundReviewRequired: boolean;
    repeated: boolean;
  }> {
    requireDatabase();
    return inTransaction(async client => {
      const found = await client.query<{
        id: number; status: string; payment_status: string;
      }>(
        `SELECT id, status, payment_status
         FROM orders
         WHERE order_code = $1 AND user_id = $2
         FOR UPDATE`,
        [orderCode, user.id]
      );
      const order = found.rows[0];
      if (!order) {
        throw new AppError('Không tìm thấy đơn hàng hoặc đơn hàng không thuộc tài khoản của bạn.', 404, 'ORDER_NOT_FOUND');
      }

      const refundReviewRequired = order.payment_status === 'paid';
      if (order.status === 'cancelled') {
        return { orderCode, status: 'cancelled', refundReviewRequired, repeated: true };
      }
      if (order.status !== 'pending') {
        const statusText = order.status === 'confirmed' ? 'Đã xác nhận'
          : order.status === 'completed' ? 'Hoàn tất' : order.status;
        throw new AppError(
          `Không thể tự hủy đơn hàng ở trạng thái "${statusText}". Vui lòng liên hệ nhân viên để được hỗ trợ.`,
          409,
          'ORDER_NOT_CANCELLABLE'
        );
      }

      const orderItems = await client.query<{ variant_id: number; quantity: number }>(
        'SELECT variant_id, quantity FROM order_items WHERE order_id = $1 ORDER BY variant_id FOR UPDATE',
        [order.id]
      );
      for (const item of orderItems.rows) {
        const released = await client.query<{ quantity_on_hand: number; quantity_reserved: number }>(
          `UPDATE inventory_items
           SET quantity_reserved = quantity_reserved - $2, updated_at = NOW()
           WHERE variant_id = $1 AND quantity_reserved >= $2
           RETURNING quantity_on_hand, quantity_reserved`,
          [item.variant_id, item.quantity]
        );
        if (!released.rowCount) {
          throw new AppError('Không thể giải phóng lượng hàng giữ chỗ; đơn hàng chưa bị hủy.', 409, 'ORDER_RESERVATION_MISMATCH');
        }
        await client.query(
          `INSERT INTO inventory_movements
             (variant_id, movement_type, quantity_reserved_delta,
              quantity_on_hand_before, quantity_on_hand_after, quantity_reserved_before, quantity_reserved_after,
              reason, reference_code, changed_by)
           VALUES ($1, 'release', $2, $3, $3, $4, $5, $6, $7, $8)`,
          [
            item.variant_id, -item.quantity, Number(released.rows[0].quantity_on_hand),
            Number(released.rows[0].quantity_reserved) + item.quantity, Number(released.rows[0].quantity_reserved),
            `Khách hàng hủy đơn. Lý do: ${reason}`, orderCode, user.id,
          ]
        );
      }

      const cancelled = await client.query(
        `UPDATE orders
         SET status = 'cancelled'
         WHERE id = $1 AND status = 'pending'
         RETURNING id`,
        [order.id]
      );
      if (!cancelled.rowCount) {
        throw new AppError('Trạng thái đơn hàng vừa thay đổi. Vui lòng tải lại và kiểm tra đơn hàng.', 409, 'ORDER_STATUS_CHANGED');
      }

      await client.query(
        `INSERT INTO order_status_history (order_id, status, note, changed_by)
         VALUES ($1, 'cancelled', $2, $3)`,
        [order.id, `Khách hàng hủy đơn. Lý do: ${reason}`, user.id]
      );
      if (refundReviewRequired) {
        await client.query(
          `INSERT INTO payment_audit (order_id, event, detail)
           VALUES ($1, 'refund.review_required', $2::jsonb)`,
          [order.id, JSON.stringify({ reason, requestedBy: user.id, paymentStatus: order.payment_status })]
        );
      }

      return { orderCode, status: 'cancelled', refundReviewRequired, repeated: false };
    });
  }

  async checkout(user: AuthUser, input: CheckoutInput): Promise<{ order: CheckoutOrder; repeated: boolean }> {
    requireDatabase();
    return inTransaction(async client => {
      const existingRequest = await client.query<{
        id: number; status: 'processing' | 'completed' | 'failed'; order_id: number | null;
        request_hash: string | null;
      }>(
        `SELECT id, status, order_id, request_hash
         FROM order_requests
         WHERE user_id = $1 AND request_key = $2
         FOR UPDATE`,
        [user.id, input.requestKey]
      );

      if (existingRequest.rows[0]?.status === 'processing') {
        throw new AppError('Yêu cầu đặt hàng này đang được xử lý.', 409, 'ORDER_REQUEST_PROCESSING');
      }
      if (existingRequest.rows[0]?.status === 'completed' && existingRequest.rows[0].order_id) {
        const replayHash = canonicalHash(input, input.confirmedItems);
        if (existingRequest.rows[0].request_hash !== replayHash) {
          throw new AppError('Mã yêu cầu đã được dùng với nội dung khác.', 409, 'ORDER_REQUEST_CONTENT_MISMATCH');
        }
        return { order: await readOrder(client, existingRequest.rows[0].order_id), repeated: true };
      }

      let requestId = existingRequest.rows[0]?.id;
      if (!requestId) {
        const created = await client.query<{ id: number }>(
          `INSERT INTO order_requests (user_id, request_key, status)
           VALUES ($1, $2, 'processing')
           ON CONFLICT (user_id, request_key) DO NOTHING
           RETURNING id`,
          [user.id, input.requestKey]
        );
        requestId = created.rows[0]?.id;
        if (!requestId) {
          throw new AppError('Yêu cầu đặt hàng đang được xử lý.', 409, 'ORDER_REQUEST_PROCESSING');
        }
      } else {
        await client.query(
          `UPDATE order_requests SET status = 'processing', error_code = NULL, updated_at = NOW()
           WHERE id = $1`,
          [requestId]
        );
      }

      const cart = await readCart(client, user.id);
      if (!cart.length) {
        throw new AppError('Giỏ hàng đang trống.', 409, 'CART_EMPTY');
      }

      const selectedSkus = new Set(input.confirmedItems.map(item => item.sku));
      const selectedCart = cart.filter(row => selectedSkus.has(row.sku));
      const selectedCartItems = selectedCart.map(row => ({
        sku: row.sku,
        quantity: Number(row.quantity),
        unitPrice: Number(row.unit_price),
      }));
      if (selectedCart.length !== input.confirmedItems.length
        || JSON.stringify([...selectedCartItems].sort((a, b) => a.sku.localeCompare(b.sku)))
        !== JSON.stringify([...input.confirmedItems].sort((a, b) => a.sku.localeCompare(b.sku)))) {
        throw new AppError('Sản phẩm được chọn hoặc nội dung giỏ hàng đã thay đổi. Vui lòng kiểm tra lại.', 409, 'ORDER_CART_CHANGED');
      }

      for (const row of selectedCart) {
        if (!row.product_active || !row.variant_active) {
          throw new AppError(`Sản phẩm ${row.sku} đã ngừng kinh doanh.`, 409, 'ORDER_PRODUCT_UNAVAILABLE');
        }
        if (!Number.isFinite(row.unit_price) || row.unit_price <= 0) {
          throw new AppError(`Sản phẩm ${row.sku} chưa có giá bán.`, 409, 'ORDER_PRICE_UNAVAILABLE');
        }
        if (!Number.isSafeInteger(row.quantity) || row.quantity < 1) {
          throw new AppError('Số lượng đặt hàng phải là số nguyên dương.', 400, 'INVALID_QUANTITY');
        }
        if (row.available_stock < row.quantity) {
          throw new AppError(`Sản phẩm ${row.sku} không đủ tồn kho.`, 409, 'ORDER_INSUFFICIENT_STOCK');
        }
      }

      const couponCode = cart[0].coupon_code;
      if (couponCode !== input.couponCode) {
        throw new AppError('Mã giảm giá đã thay đổi. Vui lòng kiểm tra lại tóm tắt đơn hàng.', 409, 'ORDER_COUPON_CHANGED');
      }

      const subtotal = selectedCart.reduce((sum, row) => sum + Number(row.unit_price) * Number(row.quantity), 0);
      const promotion = couponCode
        ? await promotionService.validate(client, couponCode, subtotal, user.id, true)
        : null;
      const discount = promotion?.discount ?? 0;
      const total = Math.max(0, subtotal - discount);
      const requestHash = canonicalHash(input, selectedCartItems);

      const orderCode = `DH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const order = await client.query<{ id: number }>(
        `INSERT INTO orders (
           order_code, user_id, status, is_demo, full_name, phone, shipping_address,
           payment_method, payment_status, coupon_code, subtotal_vnd, discount_vnd, total_vnd,
           request_key, request_hash
         ) VALUES ($1, $2, 'pending', FALSE, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id`,
        [
          orderCode, user.id, input.fullName, input.phone, input.address,
          input.paymentMethod,
          input.paymentMethod === 'cod' ? 'not_required' : 'pending',
          couponCode, subtotal, discount, total, input.requestKey, requestHash,
        ]
      );
      const orderId = Number(order.rows[0].id);
      if (promotion) {
        const usage = await client.query(
          `UPDATE promotions SET usage_count = usage_count + 1, updated_at = NOW()
           WHERE id = $1 AND (usage_limit IS NULL OR usage_count < usage_limit)
           RETURNING id`,
          [promotion.id]
        );
        if (!usage.rowCount) {
          throw new AppError('Mã giảm giá vừa hết lượt sử dụng. Vui lòng chọn mã khác.', 409, 'PROMOTION_USAGE_LIMIT_REACHED');
        }
        await client.query(
          `INSERT INTO promotion_redemptions (promotion_id, user_id, order_id, discount_vnd)
           VALUES ($1, $2, $3, $4)`,
          [promotion.id, user.id, orderId, promotion.discount]
        );
      }
      await client.query(
        `INSERT INTO order_status_history (order_id, status, note)
         VALUES ($1, 'pending', 'Đơn hàng đã được tạo')`,
        [orderId]
      );

      for (const row of selectedCart) {
        await client.query(
          `INSERT INTO order_items (order_id, variant_id, quantity, unit_price_vnd)
           VALUES ($1, $2, $3, $4)`,
          [orderId, row.variant_id, row.quantity, row.unit_price]
        );
        const reserved = await client.query<{ quantity_on_hand: number; quantity_reserved: number }>(
          `UPDATE inventory_items
           SET quantity_reserved = quantity_reserved + $2, updated_at = NOW()
           WHERE variant_id = $1
           RETURNING quantity_on_hand, quantity_reserved`,
          [row.variant_id, row.quantity]
        );
        if (!reserved.rowCount) {
          throw new AppError('Không tìm thấy bản ghi tồn kho để giữ chỗ; đơn hàng chưa được tạo.', 409, 'ORDER_RESERVATION_MISMATCH');
        }
        await client.query(
          `INSERT INTO inventory_movements
             (variant_id, movement_type, quantity_reserved_delta,
              quantity_on_hand_before, quantity_on_hand_after, quantity_reserved_before, quantity_reserved_after,
              reason, reference_code, changed_by)
           VALUES ($1, 'reservation', $2, $3, $3, $4, $5, $6, $7, $8)`,
          [
            row.variant_id, row.quantity, Number(reserved.rows[0].quantity_on_hand),
            Number(reserved.rows[0].quantity_reserved) - row.quantity, Number(reserved.rows[0].quantity_reserved),
            'Giữ chỗ hàng cho đơn trực tuyến', orderCode, user.id,
          ]
        );
      }

      await client.query(
        'DELETE FROM cart_items WHERE cart_id = $1 AND variant_id = ANY($2::bigint[])',
        [selectedCart[0].cart_id, selectedCart.map(row => row.variant_id)]
      );
      const remaining = await client.query(
        'SELECT 1 FROM cart_items WHERE cart_id = $1 LIMIT 1',
        [selectedCart[0].cart_id]
      );
      if (!remaining.rowCount) {
        await client.query(
          'UPDATE shopping_carts SET coupon_code = NULL, updated_at = NOW() WHERE id = $1',
          [selectedCart[0].cart_id]
        );
      }
      await client.query(
        `UPDATE order_requests
         SET status = 'completed', order_id = $2, request_hash = $3,
             confirmed_items = $4::jsonb, updated_at = NOW()
         WHERE id = $1`,
        [requestId, orderId, requestHash, JSON.stringify(selectedCartItems)]
      );

      return { order: await readOrder(client, orderId), repeated: false };
    }).catch(error => {
      if (error instanceof AppError) throw error;
      throw error;
    });
  }

  async startPayment(user: AuthUser, orderCode: string): Promise<{
    orderCode: string; transactionCode: string; amount: number; status: string;
  }> {
    requireDatabase();
    return inTransaction(async client => {
      const order = await client.query<{
        id: number; order_code: string; payment_method: string; payment_status: string;
        total_vnd: number; status: string;
      }>(
        `SELECT id, order_code, payment_method, payment_status, total_vnd, status
         FROM orders
         WHERE order_code = $1 AND user_id = $2
         FOR UPDATE`,
        [orderCode, user.id]
      );
      const row = order.rows[0];
      if (!row) throw new AppError('Không tìm thấy đơn hàng hoặc đơn hàng không thuộc tài khoản của bạn.', 404, 'ORDER_NOT_FOUND');
      if (row.payment_method !== 'sandbox') {
        throw new AppError('Đơn hàng này không sử dụng thanh toán Sandbox.', 409, 'INVALID_PAYMENT_METHOD');
      }
      if (row.status === 'cancelled') {
        throw new AppError('Đơn hàng đã bị hủy.', 409, 'ORDER_CANCELLED');
      }
      if (row.payment_status === 'paid') {
        throw new AppError('Đơn hàng đã được thanh toán thành công.', 409, 'PAYMENT_ALREADY_PAID');
      }

      const pending = await client.query<{
        transaction_code: string; amount_vnd: number; status: string;
      }>(
        `SELECT transaction_code, amount_vnd, status
         FROM payment_transactions
         WHERE order_id = $1 AND status = 'pending'
         ORDER BY created_at DESC, id DESC
         LIMIT 1
         FOR UPDATE`,
        [row.id]
      );
      if (pending.rows[0]) {
        return {
          orderCode: row.order_code,
          transactionCode: pending.rows[0].transaction_code,
          amount: Number(pending.rows[0].amount_vnd),
          status: 'pending',
        };
      }

      const transactionCode = `SBX-${randomBytes(8).toString('hex').toUpperCase()}`;
      const created = await client.query<{ transaction_code: string; amount_vnd: number; status: string }>(
        `INSERT INTO payment_transactions (order_id, transaction_code, amount_vnd, status)
         VALUES ($1, $2, $3, 'pending')
         RETURNING transaction_code, amount_vnd, status`,
        [row.id, transactionCode, Number(row.total_vnd)]
      );
      await client.query(
        `UPDATE orders SET payment_status = 'pending'
         WHERE id = $1`,
        [row.id]
      );
      await client.query(
        `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
         VALUES ($1, $2, 'payment.requested', $3::jsonb)`,
        [row.id, transactionCode, JSON.stringify({ amount: Number(row.total_vnd) })]
      );
      const createdRow = created.rows[0];
      return {
        orderCode: row.order_code,
        transactionCode: createdRow.transaction_code,
        amount: Number(createdRow.amount_vnd),
        status: createdRow.status,
      };
    });
  }

  async startVnpayPayment(user: AuthUser, orderCode: string, ipAddr: string) {
    requireDatabase();
    return inTransaction(async client => {
      const orderResult = await client.query<{
        id: number; order_code: string; payment_method: string; payment_status: string;
        total_vnd: number; status: string;
      }>(
        `SELECT id, order_code, payment_method, payment_status, total_vnd, status
         FROM orders
         WHERE order_code = $1 AND user_id = $2
         FOR UPDATE`,
        [orderCode, user.id]
      );
      const order = orderResult.rows[0];
      if (!order) throw new AppError('Không tìm thấy đơn hàng hoặc đơn hàng không thuộc tài khoản của bạn.', 404, 'ORDER_NOT_FOUND');
      if (order.payment_method !== 'vnpay') throw new AppError('Đơn hàng này không sử dụng VNPay Sandbox.', 409, 'INVALID_PAYMENT_METHOD');
      if (order.status === 'cancelled') throw new AppError('Đơn hàng đã bị hủy.', 409, 'ORDER_CANCELLED');
      if (order.payment_status === 'paid') throw new AppError('Đơn hàng đã được thanh toán thành công.', 409, 'PAYMENT_ALREADY_PAID');

      const pending = await client.query<{ transaction_code: string }>(
        `SELECT transaction_code FROM payment_transactions
         WHERE order_id = $1 AND status = 'pending'
         ORDER BY created_at DESC, id DESC
         LIMIT 1 FOR UPDATE`,
        [order.id]
      );
      const transactionCode = pending.rows[0]?.transaction_code ?? `VNP-${randomBytes(12).toString('hex').toUpperCase()}`;
      if (!pending.rows[0]) {
        await client.query(
          `INSERT INTO payment_transactions (order_id, transaction_code, amount_vnd, status)
           VALUES ($1, $2, $3, 'pending')`,
          [order.id, transactionCode, Number(order.total_vnd)]
        );
      }
      await client.query(
        'UPDATE orders SET payment_status = $2 WHERE id = $1',
        [order.id, 'pending']
      );
      await client.query(
        `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
         VALUES ($1, $2, 'payment.requested', $3::jsonb)`,
        [order.id, transactionCode, JSON.stringify({ provider: 'vnpay', amount: Number(order.total_vnd) })]
      );

      const clientIp = ipAddr.replace(/^::ffff:/, '');
      const createdAt = new Date();
      const expiresAt = new Date(createdAt.getTime() + 15 * 60_000);
      const paymentUrl = vnpayClient.buildPaymentUrl({
        vnp_Amount: Number(order.total_vnd),
        vnp_CreateDate: dateFormat(createdAt),
        vnp_ExpireDate: dateFormat(expiresAt),
        vnp_IpAddr: clientIp === '::1' ? '127.0.0.1' : clientIp || '127.0.0.1',
        vnp_TxnRef: transactionCode,
        vnp_OrderInfo: `Thanh toan don hang ${order.order_code}`,
        vnp_OrderType: ProductCode.Other,
        vnp_ReturnUrl: env.VNPAY_RETURN_URL,
        vnp_Locale: VnpLocale.VN,
      });

      return {
        orderCode: order.order_code,
        transactionCode,
        amount: Number(order.total_vnd),
        paymentUrl,
      };
    });
  }

  async processVnpayIpn(input: unknown): Promise<{ RspCode: string; Message: string }> {
    const params = parseVnpayQuery(input);
    if (!params) return { RspCode: '97', Message: 'Invalid Checksum' };
    const verified = vnpayClient.verifyIpnCall(params);
    if (!verified.isVerified) return { RspCode: '97', Message: 'Invalid Checksum' };

    requireDatabase();
    return inTransaction(async client => {
      const result = await client.query<{
        id: number; order_id: number; transaction_code: string; amount_vnd: number; status: string;
        order_code: string; order_status: string; payment_status: string;
      }>(
        `SELECT pt.id, pt.order_id, pt.transaction_code, pt.amount_vnd, pt.status,
                o.order_code, o.status AS order_status, o.payment_status
         FROM payment_transactions pt
         JOIN orders o ON o.id = pt.order_id
         WHERE pt.transaction_code = $1
         FOR UPDATE OF pt, o`,
        [verified.vnp_TxnRef]
      );
      const transaction = result.rows[0];
      if (!transaction) return { RspCode: '01', Message: 'Order not found' };
      if (Number(verified.vnp_Amount) !== Number(transaction.amount_vnd)) {
        return { RspCode: '04', Message: 'Invalid amount' };
      }
      if (transaction.status !== 'pending' || transaction.payment_status === 'paid') {
        return { RspCode: '02', Message: 'Order already confirmed' };
      }

      const responseCode = String(verified.vnp_ResponseCode);
      const transactionStatus = String(verified.vnp_TransactionStatus ?? '');
      const status: PaymentResult = verified.isSuccess && transactionStatus === '00'
        ? 'paid'
        : responseCode === '24'
          ? 'cancelled'
          : responseCode === '07'
            ? 'unverified'
            : 'failed';
      const gatewayResult = {
        responseCode,
        transactionStatus,
        transactionNo: verified.vnp_TransactionNo == null ? null : String(verified.vnp_TransactionNo),
        bankCode: verified.vnp_BankCode ?? null,
        payDate: verified.vnp_PayDate == null ? null : String(verified.vnp_PayDate),
      };
      await client.query(
        `UPDATE payment_transactions
         SET status = $2, gateway_result = $3::jsonb, updated_at = NOW()
         WHERE id = $1`,
        [transaction.id, status, JSON.stringify(gatewayResult)]
      );
      await client.query('UPDATE orders SET payment_status = $2 WHERE id = $1', [transaction.order_id, status]);
      await client.query(
        `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [
          transaction.order_id,
          transaction.transaction_code,
          `payment.${status}`,
          JSON.stringify({ ...gatewayResult, orderCode: transaction.order_code }),
        ]
      );
      if (status === 'paid' && transaction.order_status === 'cancelled') {
        await client.query(
          `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
           VALUES ($1, $2, 'refund.review_required', $3::jsonb)`,
          [transaction.order_id, transaction.transaction_code, JSON.stringify({ reason: 'vnpay_payment_after_order_cancelled' })]
        );
      }
      return { RspCode: '00', Message: 'Confirm Success' };
    });
  }

  async verifyVnpayReturn(input: unknown): Promise<{ orderCode: string }> {
    const params = parseVnpayQuery(input);
    if (!params || !vnpayClient.verifyReturnUrl(params).isVerified) {
      throw new AppError('Thông tin trả về từ VNPay không hợp lệ.', 400, 'VNPAY_INVALID_RETURN');
    }
    requireDatabase();
    const result = await pool.query<{ order_code: string }>(
      `SELECT o.order_code
       FROM payment_transactions pt JOIN orders o ON o.id = pt.order_id
       WHERE pt.transaction_code = $1`,
      [params.vnp_TxnRef]
    );
    if (!result.rows[0]) throw new AppError('Không tìm thấy đơn hàng từ giao dịch VNPay.', 404, 'ORDER_NOT_FOUND');
    return { orderCode: result.rows[0].order_code };
  }

  async recordPaymentResult(user: AuthUser, input: PaymentResultInput): Promise<{
    orderCode: string; transactionCode: string; amount: number; status: PaymentResult;
    repeated: boolean; orderStatus: string;
  }> {
    requireDatabase();
    return inTransaction(async client => {
      const order = await client.query<{
        id: number; order_code: string; payment_method: string; total_vnd: number; status: string;
      }>(
        `SELECT id, order_code, payment_method, total_vnd, status
         FROM orders
         WHERE order_code = $1 AND user_id = $2
         FOR UPDATE`,
        [input.orderCode, user.id]
      );
      const row = order.rows[0];
      if (!row) {
        await client.query(
          `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
           VALUES (NULL, $1, 'payment.mismatch', $2::jsonb)`,
          [input.transactionCode, JSON.stringify({ reason: 'order_not_found_or_not_owned', orderCode: input.orderCode, amount: input.amount })]
        );
        throw new AppError('Đơn hàng không tồn tại hoặc không thuộc tài khoản của bạn.', 404, 'ORDER_NOT_FOUND');
      }
      if (row.payment_method !== 'sandbox') {
        throw new AppError('Đơn hàng không sử dụng thanh toán Sandbox.', 409, 'INVALID_PAYMENT_METHOD');
      }
      if (Number(row.total_vnd) !== input.amount) {
        await client.query(
          `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
           VALUES ($1, $2, 'payment.mismatch', $3::jsonb)`,
          [row.id, input.transactionCode, JSON.stringify({ reason: 'amount_mismatch', expected: Number(row.total_vnd), received: input.amount })]
        );
        throw new AppError('Số tiền thanh toán không khớp với đơn hàng.', 409, 'PAYMENT_AMOUNT_MISMATCH');
      }

      const transaction = await client.query<{
        id: number; status: PaymentResult | 'pending'; gateway_result: any;
      }>(
        `SELECT id, status, gateway_result
         FROM payment_transactions
         WHERE order_id = $1 AND transaction_code = $2
         FOR UPDATE`,
        [row.id, input.transactionCode]
      );
      if (!transaction.rows[0]) {
        await client.query(
          `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
           VALUES ($1, $2, 'payment.mismatch', $3::jsonb)`,
          [row.id, input.transactionCode, JSON.stringify({ reason: 'transaction_not_found' })]
        );
        throw new AppError('Mã giao dịch không thuộc đơn hàng này.', 409, 'TRANSACTION_MISMATCH');
      }

      const tx = transaction.rows[0];
      if (tx.status !== 'pending') {
        const recorded = tx.gateway_result?.result;
        if (recorded !== input.result) {
          throw new AppError('Kết quả giao dịch đã được ghi nhận trước đó.', 409, 'PAYMENT_RESULT_MISMATCH');
        }
        return {
          orderCode: row.order_code,
          transactionCode: input.transactionCode,
          amount: input.amount,
          status: tx.status as PaymentResult,
          repeated: true,
          orderStatus: row.status,
        };
      }

      await client.query(
        `UPDATE payment_transactions
         SET status = $2, gateway_result = $3::jsonb, updated_at = NOW()
         WHERE id = $1`,
        [tx.id, input.result, JSON.stringify({ result: input.result, amount: input.amount, orderCode: input.orderCode })]
      );
      await client.query(
        `UPDATE orders SET payment_status = $2 WHERE id = $1`,
        [row.id, input.result]
      );
      await client.query(
        `INSERT INTO payment_audit (order_id, transaction_code, event, detail)
         VALUES ($1, $2, $3, $4::jsonb)`,
        [
          row.id,
          input.transactionCode,
          input.result === 'paid' ? 'payment.success' : `payment.${input.result}`,
          JSON.stringify({ amount: input.amount, orderStatus: row.status }),
        ]
      );
      return {
        orderCode: row.order_code,
        transactionCode: input.transactionCode,
        amount: input.amount,
        status: input.result,
        repeated: false,
        orderStatus: row.status,
      };
    });
  }

  async paymentStatus(user: AuthUser, orderCode: string): Promise<{
    orderCode: string; orderStatus: string; paymentStatus: string;
    transaction: { transactionCode: string; amount: number; status: string; updatedAt: string } | null;
  }> {
    requireDatabase();
    return inTransaction(async client => {
      const order = await client.query<{
        id: number; order_code: string; status: string; payment_status: string;
      }>(
        `SELECT id, order_code, status, payment_status
         FROM orders
         WHERE order_code = $1 AND user_id = $2
         FOR UPDATE`,
        [orderCode, user.id]
      );
      const row = order.rows[0];
      if (!row) throw new AppError('Không tìm thấy đơn hàng hoặc đơn hàng không thuộc tài khoản của bạn.', 404, 'ORDER_NOT_FOUND');
      const tx = await client.query<{
        transaction_code: string; amount_vnd: number; status: string; updated_at: Date;
      }>(
        `SELECT transaction_code, amount_vnd, status, updated_at
         FROM payment_transactions
         WHERE order_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
        [row.id]
      );
      const latest = tx.rows[0];
      return {
        orderCode: row.order_code,
        orderStatus: row.status,
        paymentStatus: row.payment_status,
        transaction: latest ? {
          transactionCode: latest.transaction_code,
          amount: Number(latest.amount_vnd),
          status: latest.status,
          updatedAt: new Date(latest.updated_at).toISOString(),
        } : null,
      };
    });
  }
}

export const orderService = new OrderService();
