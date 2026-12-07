import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, isDatabaseConnected } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { loadAuthUser, type AuthUser } from '../../middleware/authMiddleware.js';
import { burnPasswordCheck, hashPassword, sha256, sixDigitCode, verifyPassword } from '../../shared/password.js';
import { createToken } from '../../shared/token.js';
import { cartService, type CartMergeResult } from '../cart/cart.service.js';
import { fieldError, type ProfileInput, type RegisterInput } from './auth.validation.js';

export interface PublicUser {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  address: string | null;
  role: string;
  roleName: string;
  isStaff: boolean;
  permissions: string[];
}

export interface LoginResult {
  token: string;
  expiresAt: string;
  user: PublicUser;
  cartMerge: CartMergeResult | null;
}

/** Mô phỏng email (UC05, UC08): không gửi email thật, chỉ in ra console và trả về giao diện khi chạy dev. */
export interface DemoMail { to: string; code: string; expiresAt: string; note: string }

const RESET_MINUTES = 15;
const STAFF_SETUP_HOURS = 24;
const MAX_CODE_ATTEMPTS = 5;
export const NEUTRAL_RESET_MESSAGE = 'Nếu email đã được đăng ký, mã đặt lại mật khẩu đã được gửi đến email đó. Mã có hiệu lực 15 phút.';

export function requireDatabase(): void {
  if (!isDatabaseConnected()) {
    throw new AppError('Chưa kết nối được database. Vui lòng thử lại sau.', 503, 'DATABASE_UNAVAILABLE');
  }
}

export async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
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

export const toPublicUser = (user: AuthUser): PublicUser => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  phone: user.phone,
  address: user.address,
  role: user.role,
  roleName: user.roleName,
  isStaff: user.isStaff,
  permissions: user.permissions,
});

/** Kiểm tra email / số điện thoại đã thuộc tài khoản khác chưa (UC01 A2, UC04 A2). */
async function assertUnique(client: PoolClient, email: string, phone: string | null, exceptUserId?: number) {
  const result = await client.query<{ email_taken: boolean; phone_taken: boolean }>(
    `SELECT
       EXISTS (SELECT 1 FROM users WHERE lower(email) = $1 AND id IS DISTINCT FROM $3) AS email_taken,
       ($2::text IS NOT NULL AND EXISTS (SELECT 1 FROM users WHERE phone = $2 AND id IS DISTINCT FROM $3)) AS phone_taken`,
    [email, phone, exceptUserId ?? null]
  );
  if (result.rows[0].email_taken) {
    throw fieldError('email', 'Email đã được đăng ký. Bạn có thể đăng nhập hoặc dùng chức năng Quên mật khẩu.', 'EMAIL_TAKEN', 409);
  }
  if (result.rows[0].phone_taken) {
    throw fieldError('phone', 'Số điện thoại đã được đăng ký cho tài khoản khác.', 'PHONE_TAKEN', 409);
  }
}

/** Lỗi trùng do 2 yêu cầu chạy cùng lúc (unique index) → trả lỗi dễ hiểu. */
function mapUniqueViolation(error: any): never {
  if (error?.code === '23505') {
    const constraint = String(error.constraint ?? '');
    if (constraint.includes('phone')) throw fieldError('phone', 'Số điện thoại đã được sử dụng.', 'PHONE_TAKEN', 409);
    throw fieldError('email', 'Email đã được sử dụng.', 'EMAIL_TAKEN', 409);
  }
  throw error;
}

/** Tạo/gắn hồ sơ khách hàng (UC44) cho tài khoản khách: nếu nhân viên đã tạo hồ sơ cùng email/SĐT thì liên kết. */
async function linkCustomerProfile(client: PoolClient, userId: number, input: { fullName: string; email: string; phone: string | null; address?: string | null }) {
  const existing = await client.query<{ id: number }>(
    `SELECT id FROM customers
     WHERE user_id IS NULL AND (lower(email) = $1 OR ($2::text IS NOT NULL AND phone = $2))
     ORDER BY id LIMIT 1 FOR UPDATE`,
    [input.email, input.phone]
  );
  if (existing.rows[0]) {
    await client.query(
      `UPDATE customers SET user_id = $2, full_name = $3, email = $4, phone = COALESCE($5, phone), updated_at = NOW()
       WHERE id = $1`,
      [existing.rows[0].id, userId, input.fullName, input.email, input.phone]
    );
    return;
  }
  await client.query(
    `INSERT INTO customers (user_id, full_name, email, phone, address)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING`,
    [userId, input.fullName, input.email, input.phone, input.address ?? null]
  );
}

async function revokeSessions(client: PoolClient, userId: number, exceptSessionId?: string) {
  await client.query(
    `UPDATE auth_sessions SET revoked_at = NOW()
     WHERE user_id = $1 AND revoked_at IS NULL AND id IS DISTINCT FROM $2::uuid`,
    [userId, exceptSessionId ?? null]
  );
}
export { revokeSessions };

async function createCode(client: PoolClient, userId: number, purpose: 'reset' | 'staff_setup', email: string): Promise<DemoMail> {
  // Mã cũ chưa dùng bị vô hiệu hóa, chỉ mã mới nhất còn hiệu lực.
  await client.query('UPDATE password_reset_codes SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [userId]);
  const code = sixDigitCode();
  const minutes = purpose === 'reset' ? RESET_MINUTES : STAFF_SETUP_HOURS * 60;
  const expires = await client.query<{ expires_at: Date }>(
    `INSERT INTO password_reset_codes (user_id, code_hash, purpose, expires_at)
     VALUES ($1, $2, $3, NOW() + make_interval(mins => $4))
     RETURNING expires_at`,
    [userId, sha256(`${userId}:${code}`), purpose, minutes]
  );
  const mail: DemoMail = {
    to: email,
    code,
    expiresAt: new Date(expires.rows[0].expires_at).toISOString(),
    note: 'MÔ PHỎNG EMAIL — hệ thống demo không gửi email thật.',
  };
  console.log(`[Email mô phỏng] Gửi tới ${email}: mã ${purpose === 'reset' ? 'đặt lại' : 'thiết lập'} mật khẩu ${code} (hết hạn ${mail.expiresAt})`);
  return mail;
}
export { createCode };

export class AuthService {
  /** UC01 — Đăng ký tài khoản khách hàng. */
  async register(input: RegisterInput): Promise<PublicUser> {
    requireDatabase();
    const passwordHash = await hashPassword(input.password);
    const userId = await inTransaction(async client => {
      await assertUnique(client, input.email, input.phone);
      try {
        const created = await client.query<{ id: number }>(
          `INSERT INTO users (email, full_name, phone, password_hash, role_code, password_changed_at)
           VALUES ($1, $2, $3, $4, 'customer', NOW()) RETURNING id`,
          [input.email, input.fullName, input.phone, passwordHash]
        );
        const id = Number(created.rows[0].id);
        await linkCustomerProfile(client, id, input);
        return id;
      } catch (error) {
        mapUniqueViolation(error);
      }
    });
    return this.getPublicUserById(userId);
  }

  /** UC02 — Đăng nhập. Nếu gửi kèm X-Cart-Token thì gộp giỏ khách vào giỏ tài khoản (UC19). */
  async login(email: string, password: string, userAgent: string | undefined, guestCartToken: string | null): Promise<LoginResult> {
    requireDatabase();
    const found = await pool.query<{ id: number; password_hash: string; is_active: boolean }>(
      'SELECT id, password_hash, is_active FROM users WHERE lower(email) = $1',
      [email]
    );
    const user = found.rows[0];
    if (!user) {
      await burnPasswordCheck(password);
      throw new AppError('Email hoặc mật khẩu không đúng.', 401, 'AUTH_INVALID_CREDENTIALS');
    }
    if (!(await verifyPassword(password, user.password_hash))) {
      throw new AppError('Email hoặc mật khẩu không đúng.', 401, 'AUTH_INVALID_CREDENTIALS');
    }
    if (!user.is_active) {
      throw new AppError('Tài khoản đã bị khóa. Vui lòng liên hệ cửa hàng để được hỗ trợ.', 403, 'AUTH_ACCOUNT_LOCKED');
    }
    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + env.SESSION_HOURS * 3600 * 1000);
    await inTransaction(async client => {
      await client.query(
        'INSERT INTO auth_sessions (id, user_id, expires_at, user_agent) VALUES ($1, $2, $3, $4)',
        [sessionId, user.id, expiresAt, userAgent?.slice(0, 255) ?? null]
      );
      await client.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    });
    const token = createToken(Number(user.id), sessionId, expiresAt);
    const authUser = await loadAuthUser(token);
    if (!authUser) throw new AppError('Không tạo được phiên đăng nhập. Vui lòng thử lại.', 500, 'AUTH_SESSION_FAILED');

    let cartMerge: CartMergeResult | null = null;
    if (guestCartToken) {
      try {
        cartMerge = await cartService.mergeGuestCart(authUser.id, guestCartToken);
      } catch (error) {
        // Đăng nhập vẫn thành công nếu gộp giỏ lỗi; giỏ khách được giữ nguyên.
        console.error('[Auth] Không gộp được giỏ khách:', (error as Error).message);
      }
    }
    return { token, expiresAt: expiresAt.toISOString(), user: toPublicUser(authUser), cartMerge };
  }

  /** UC03 — Đăng xuất: thu hồi phiên hiện tại. */
  async logout(sessionId: string): Promise<void> {
    requireDatabase();
    await pool.query('UPDATE auth_sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL', [sessionId]);
  }

  async getPublicUserById(userId: number): Promise<PublicUser> {
    const result = await pool.query(
      `SELECT u.id, u.email, u.full_name, u.phone, u.address, u.role_code, r.name AS role_name, r.is_staff,
              ARRAY(SELECT permission_code FROM role_permissions WHERE role_code = u.role_code ORDER BY 1) AS permissions
       FROM users u JOIN roles r ON r.code = u.role_code WHERE u.id = $1`,
      [userId]
    );
    const row = result.rows[0];
    if (!row) throw new AppError('Không tìm thấy tài khoản.', 404, 'USER_NOT_FOUND');
    return {
      id: Number(row.id), email: row.email, fullName: row.full_name, phone: row.phone, address: row.address,
      role: row.role_code, roleName: row.role_name, isStaff: row.is_staff, permissions: row.permissions ?? [],
    };
  }

  /** UC04 — Cập nhật hồ sơ cá nhân (đồng bộ sang hồ sơ khách hàng nếu có). */
  async updateProfile(userId: number, input: ProfileInput): Promise<PublicUser> {
    requireDatabase();
    await inTransaction(async client => {
      await assertUnique(client, input.email, input.phone, userId);
      try {
        await client.query(
          `UPDATE users SET full_name = $2, email = $3, phone = $4, address = $5, updated_at = NOW() WHERE id = $1`,
          [userId, input.fullName, input.email, input.phone, input.address]
        );
        await client.query(
          `UPDATE customers SET full_name = $2, email = $3, phone = $4, address = $5, updated_by = $1, updated_at = NOW()
           WHERE user_id = $1`,
          [userId, input.fullName, input.email, input.phone, input.address]
        );
      } catch (error) {
        mapUniqueViolation(error);
      }
    });
    return this.getPublicUserById(userId);
  }

  /** UC06 — Đổi mật khẩu khi đang đăng nhập. Các phiên khác bị đăng xuất. */
  async changePassword(user: AuthUser, currentPassword: string, newPassword: string): Promise<void> {
    requireDatabase();
    const result = await pool.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    if (!(await verifyPassword(currentPassword, result.rows[0]?.password_hash))) {
      throw fieldError('currentPassword', 'Mật khẩu hiện tại không đúng.', 'WRONG_CURRENT_PASSWORD');
    }
    if (currentPassword === newPassword) {
      throw fieldError('newPassword', 'Mật khẩu mới phải khác mật khẩu hiện tại.', 'SAME_PASSWORD');
    }
    const passwordHash = await hashPassword(newPassword);
    await inTransaction(async client => {
      await client.query(
        'UPDATE users SET password_hash = $2, password_changed_at = NOW(), updated_at = NOW() WHERE id = $1',
        [user.id, passwordHash]
      );
      await revokeSessions(client, user.id, user.sessionId);
    });
  }

  /** UC05 bước 1–3 — Yêu cầu mã đặt lại. Thông báo luôn giống nhau dù email có tồn tại hay không. */
  async forgotPassword(email: string): Promise<{ message: string; demoMail?: DemoMail }> {
    requireDatabase();
    const found = await pool.query<{ id: number; is_active: boolean }>('SELECT id, is_active FROM users WHERE lower(email) = $1', [email]);
    const user = found.rows[0];
    if (!user || !user.is_active) {
      console.log(`[Email mô phỏng] Yêu cầu đặt lại mật khẩu cho ${email}: không có tài khoản hoạt động, không gửi mã.`);
      return { message: NEUTRAL_RESET_MESSAGE };
    }
    const mail = await inTransaction(client => createCode(client, Number(user.id), 'reset', email));
    return env.DEMO_EMAIL ? { message: NEUTRAL_RESET_MESSAGE, demoMail: mail } : { message: NEUTRAL_RESET_MESSAGE };
  }

  /** UC05 bước 4–9 — Xác minh mã và đặt mật khẩu mới. Mọi phiên cũ bị thu hồi. */
  async resetPassword(email: string, code: string, newPassword: string): Promise<void> {
    requireDatabase();
    const invalid = () => fieldError('code', 'Mã xác minh không đúng hoặc đã hết hạn. Vui lòng yêu cầu mã mới.', 'RESET_CODE_INVALID');
    const passwordHash = await hashPassword(newPassword);
    const outcome = await inTransaction(async client => {
      const found = await client.query<{ id: number; user_id: number; code_hash: string; attempts: number; is_active: boolean }>(
        `SELECT c.id, c.user_id, c.code_hash, c.attempts, u.is_active
         FROM password_reset_codes c JOIN users u ON u.id = c.user_id
         WHERE lower(u.email) = $1 AND c.used_at IS NULL AND c.expires_at > NOW()
         ORDER BY c.created_at DESC LIMIT 1 FOR UPDATE OF c`,
        [email]
      );
      const row = found.rows[0];
      if (!row || !row.is_active || row.attempts >= MAX_CODE_ATTEMPTS) return 'invalid';
      if (row.code_hash !== sha256(`${row.user_id}:${code}`)) {
        await client.query(
          `UPDATE password_reset_codes SET attempts = attempts + 1,
             used_at = CASE WHEN attempts + 1 >= $2 THEN NOW() ELSE used_at END
           WHERE id = $1`,
          [row.id, MAX_CODE_ATTEMPTS]
        );
        return 'invalid';
      }
      await client.query(
        'UPDATE users SET password_hash = $2, password_changed_at = NOW(), updated_at = NOW() WHERE id = $1',
        [row.user_id, passwordHash]
      );
      await client.query('UPDATE password_reset_codes SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [row.user_id]);
      await revokeSessions(client, Number(row.user_id));
      return 'ok';
    });
    if (outcome !== 'ok') throw invalid();
  }
}

export const authService = new AuthService();
