import { pool } from '../../config/database.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { AuthUser } from '../../middleware/authMiddleware.js';
import { inTransaction, requireDatabase } from '../auth/auth.service.js';
import type { CustomerInput, CustomerSearch } from './customer.validation.js';

export interface CustomerView {
  id: number; code: string; fullName: string; email: string | null; phone: string | null; address: string | null;
  notes: string | null; hasAccount: boolean; accountActive: boolean | null; orderCount: number;
  createdAt: string; updatedAt: string;
}
export interface CustomerOrder { orderCode: string; status: string; createdAt: string; itemCount: number; total: number }

const SELECT = `SELECT c.id, c.customer_code, c.full_name, c.email, c.phone, c.address, c.notes, c.user_id,
  u.is_active AS account_active, c.created_at, c.updated_at,
  (SELECT COUNT(*) FROM orders o WHERE c.user_id IS NOT NULL AND o.user_id = c.user_id)::int AS order_count
  FROM customers c LEFT JOIN users u ON u.id = c.user_id`;

const noAccent = (expr: string) => `translate(unaccent(lower(${expr})), 'đ', 'd')`;

const toView = (row: any): CustomerView => ({
  id: Number(row.id), code: row.customer_code, fullName: row.full_name, email: row.email, phone: row.phone,
  address: row.address, notes: row.notes, hasAccount: row.user_id != null,
  accountActive: row.user_id != null ? row.account_active : null, orderCount: Number(row.order_count),
  createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(),
});

/** Hồ sơ có cùng email hoặc SĐT (UC44 A2). */
async function findDuplicates(email: string | null, phone: string | null, exceptId?: number): Promise<CustomerView[]> {
  const result = await pool.query(
    `${SELECT} WHERE c.id IS DISTINCT FROM $3 AND ((($1::text) IS NOT NULL AND lower(c.email) = $1) OR (($2::text) IS NOT NULL AND c.phone = $2))`,
    [email, phone, exceptId ?? null]
  );
  return result.rows.map(toView);
}

export class CustomerService {
  /** UC45 — tìm theo tên, email, SĐT hoặc mã KHxxxxxx. */
  async search({ q, page, pageSize }: CustomerSearch) {
    requireDatabase();
    const params: unknown[] = [];
    let where = '';
    if (q) {
      // Tìm không phân biệt dấu tiếng Việt như UC17 (cần extension unaccent – migration 005). Sửa lỗi B010.
      params.push(`%${q.toLowerCase()}%`);
      where = `WHERE ${noAccent('c.full_name')} LIKE ${noAccent('$1')}
        OR lower(coalesce(c.email, '')) LIKE $1
        OR coalesce(c.phone, '') LIKE $1 OR lower(c.customer_code) LIKE $1`;
    }
    const total = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM customers c ${where}`, params);
    params.push(pageSize, (page - 1) * pageSize);
    const rows = await pool.query(`${SELECT} ${where} ORDER BY c.updated_at DESC, c.id DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    const n = total.rows[0].n;
    return { items: rows.rows.map(toView), pagination: { page, pageSize, total: n, totalPages: Math.max(1, Math.ceil(n / pageSize)) } };
  }

  /** UC45 — chi tiết hồ sơ + lịch sử đơn hàng liên quan. */
  async detail(id: number): Promise<{ customer: CustomerView; orders: CustomerOrder[] }> {
    requireDatabase();
    const found = await pool.query(`${SELECT} WHERE c.id = $1`, [id]);
    if (!found.rows[0]) throw new AppError('Không tìm thấy hồ sơ khách hàng.', 404, 'CUSTOMER_NOT_FOUND');
    const customer = toView(found.rows[0]);
    const userId = found.rows[0].user_id;
    const orders = userId == null ? { rows: [] as any[] } : await pool.query(
      `SELECT o.order_code, o.status, o.created_at,
              COALESCE(SUM(oi.quantity), 0)::int AS item_count,
              COALESCE(SUM(oi.quantity * oi.unit_price_vnd), 0) AS total
       FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = $1 GROUP BY o.id ORDER BY o.created_at DESC LIMIT 50`,
      [userId]
    );
    return {
      customer,
      orders: orders.rows.map(row => ({
        orderCode: row.order_code, status: row.status, createdAt: new Date(row.created_at).toISOString(),
        itemCount: Number(row.item_count), total: Number(row.total),
      })),
    };
  }

  private async duplicateError(input: CustomerInput, exceptId?: number) {
    const duplicates = await findDuplicates(input.email, input.phone, exceptId);
    if (duplicates.length) {
      const error = new AppError('Email hoặc số điện thoại đã có trong hồ sơ khác. Kiểm tra các hồ sơ có thể trùng bên dưới.', 409, 'CUSTOMER_DUPLICATE');
      (error as any).details = { duplicates };
      throw error;
    }
  }

  /** UC44 — tạo hồ sơ (ví dụ khách mua tại quầy). */
  async create(actor: AuthUser, input: CustomerInput): Promise<CustomerView> {
    requireDatabase();
    await this.duplicateError(input);
    const id = await inTransaction(async client => {
      const created = await client.query<{ id: number }>(
        `INSERT INTO customers (full_name, email, phone, address, notes, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`,
        [input.fullName, input.email, input.phone, input.address, input.notes, actor.id]
      );
      return Number(created.rows[0].id);
    }).catch(async error => {
      if (error?.code === '23505') await this.duplicateError(input);
      throw error;
    });
    return (await this.detail(id)).customer;
  }

  /** UC44 — cập nhật hồ sơ. Hồ sơ gắn tài khoản online giữ nguyên email đăng nhập. */
  async update(actor: AuthUser, id: number, input: CustomerInput): Promise<CustomerView> {
    requireDatabase();
    const current = await pool.query<{ user_id: number | null; email: string | null }>('SELECT user_id, email FROM customers WHERE id = $1', [id]);
    if (!current.rows[0]) throw new AppError('Không tìm thấy hồ sơ khách hàng.', 404, 'CUSTOMER_NOT_FOUND');
    if (current.rows[0].user_id != null && (input.email ?? '') !== (current.rows[0].email ?? '')) {
      throw new AppError('Hồ sơ gắn với tài khoản online: email do khách tự đổi trong trang Hồ sơ.', 409, 'CUSTOMER_EMAIL_LOCKED');
    }
    await this.duplicateError(input, id);
    const userId = current.rows[0].user_id;
    await inTransaction(async client => {
      if (userId != null && input.phone) {
        const taken = await client.query('SELECT 1 FROM users WHERE phone = $1 AND id <> $2', [input.phone, userId]);
        if (taken.rowCount) throw new AppError('Số điện thoại đã được dùng cho tài khoản khác.', 409, 'PHONE_TAKEN');
      }
      await client.query(
        `UPDATE customers SET full_name = $2, email = $3, phone = $4, address = $5, notes = $6, updated_by = $7, updated_at = NOW()
         WHERE id = $1`,
        [id, input.fullName, input.email, input.phone, input.address, input.notes, actor.id]
      );
      // Hồ sơ gắn tài khoản online: đồng bộ họ tên, SĐT, địa chỉ sang bảng users để trang #/ho-so thấy cùng dữ liệu (sửa lỗi B011).
      if (userId != null) {
        await client.query(
          'UPDATE users SET full_name = $2, phone = $3, address = $4, updated_at = NOW() WHERE id = $1',
          [userId, input.fullName, input.phone, input.address]
        );
      }
    }).catch(async error => {
      if (error?.code === '23505') await this.duplicateError(input, id);
      throw error;
    });
    return (await this.detail(id)).customer;
  }
}

export const customerService = new CustomerService();
