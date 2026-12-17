import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { isDatabaseConnected, pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { AuthUser } from '../../middleware/authMiddleware.js';
import type { CheckoutInput } from './order.validation.js';

export interface CheckoutOrder {
  id: number;
  orderCode: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  paymentMethod: 'cod' | 'sandbox';
  paymentStatus: 'not_required' | 'pending' | 'paid' | 'failed';
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  items: Array<{ sku: string; name: string; quantity: number; unitPrice: number }>;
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
    id: number; order_code: string; status: CheckoutOrder['status']; payment_method: 'cod' | 'sandbox';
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
    'SELECT id, coupon_code FROM shopping_carts WHERE user_id = $1',
    [userId]
  );
  if (!cart.rows[0]) return [];
  const result = await client.query<CartRow>(
    `SELECT c.id AS cart_id, ci.variant_id, v.sku,
            COALESCE(v.variant_name, p.model_name) AS name,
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
     FOR UPDATE OF ci, i, v, p`,
    [cart.rows[0].id]
  );
  return result.rows;
}

export class OrderService {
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

      const cartItems = cart.map(row => ({
        sku: row.sku,
        quantity: Number(row.quantity),
        unitPrice: Number(row.unit_price),
      }));
      if (JSON.stringify([...cartItems].sort((a, b) => a.sku.localeCompare(b.sku)))
        !== JSON.stringify([...input.confirmedItems].sort((a, b) => a.sku.localeCompare(b.sku)))) {
        throw new AppError('Nội dung giỏ hàng xác nhận đã thay đổi. Vui lòng xác nhận lại.', 409, 'ORDER_CART_CHANGED');
      }

      for (const row of cart) {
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
      if (couponCode && couponCode !== 'TECH500K') {
        throw new AppError('Mã giảm giá không hợp lệ.', 400, 'INVALID_COUPON');
      }

      const subtotal = cart.reduce((sum, row) => sum + Number(row.unit_price) * Number(row.quantity), 0);
      const discount = couponCode === 'TECH500K' && subtotal >= 5_000_000 ? 500_000 : 0;
      if (couponCode === 'TECH500K' && subtotal < 5_000_000) {
        throw new AppError('Mã giảm giá đã hết hiệu lực.', 409, 'COUPON_MINIMUM_NOT_MET');
      }
      const total = Math.max(0, subtotal - discount);
      const requestHash = canonicalHash(input, cartItems);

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

      for (const row of cart) {
        await client.query(
          `INSERT INTO order_items (order_id, variant_id, quantity, unit_price_vnd)
           VALUES ($1, $2, $3, $4)`,
          [orderId, row.variant_id, row.quantity, row.unit_price]
        );
        await client.query(
          `UPDATE inventory_items
           SET quantity_reserved = quantity_reserved + $2
           WHERE variant_id = $1`,
          [row.variant_id, row.quantity]
        );
      }

      await client.query('DELETE FROM cart_items WHERE cart_id = $1', [cart[0].cart_id]);
      await client.query(
        'UPDATE shopping_carts SET coupon_code = NULL, updated_at = NOW() WHERE id = $1',
        [cart[0].cart_id]
      );
      await client.query(
        `UPDATE order_requests
         SET status = 'completed', order_id = $2, request_hash = $3,
             confirmed_items = $4::jsonb, updated_at = NOW()
         WHERE id = $1`,
        [requestId, orderId, requestHash, JSON.stringify(cartItems)]
      );

      return { order: await readOrder(client, orderId), repeated: false };
    }).catch(error => {
      if (error instanceof AppError) throw error;
      throw error;
    });
  }
}

export const orderService = new OrderService();
