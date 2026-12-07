import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { AuthUser } from '../../middleware/authMiddleware.js';
import { hashPassword } from '../../shared/password.js';
import { createCode, inTransaction, requireDatabase, revokeSessions, type DemoMail } from '../auth/auth.service.js';
import { fieldError } from '../auth/auth.validation.js';
import type { RoleInput, StaffInput, UserFilters } from './users.validation.js';

export interface RoleView {
  code: string; name: string; description: string | null; isSystem: boolean; isStaff: boolean;
  permissions: string[]; userCount: number;
}
export interface PermissionView { code: string; name: string; group: string }
export interface UserView {
  id: number; email: string; fullName: string; phone: string | null; role: string; roleName: string;
  isStaff: boolean; isActive: boolean; createdAt: string; lastLoginAt: string | null;
}

async function audit(client: PoolClient | typeof pool, actorId: number, targetId: number | null, action: string, detail: object) {
  await client.query(
    'INSERT INTO account_audit_logs (actor_user_id, target_user_id, action, detail) VALUES ($1, $2, $3, $4)',
    [actorId, targetId, action, JSON.stringify(detail)]
  );
}

/** Tạo mã vai trò từ tên tiếng Việt: "Thu ngân ca tối" → thu_ngan_ca_toi */
function slugify(name: string): string {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const code = /^[a-z]/.test(base) ? base : `role_${base}`;
  return code.slice(0, 32) || 'role';
}

const toUser = (row: any): UserView => ({
  id: Number(row.id), email: row.email, fullName: row.full_name, phone: row.phone,
  role: row.role_code, roleName: row.role_name, isStaff: row.is_staff, isActive: row.is_active,
  createdAt: new Date(row.created_at).toISOString(),
  lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
});

const USER_SELECT = `SELECT u.id, u.email, u.full_name, u.phone, u.role_code, r.name AS role_name, r.is_staff,
  u.is_active, u.created_at, u.last_login_at FROM users u JOIN roles r ON r.code = u.role_code`;

export class UsersService {
  // ---------- UC07: vai trò và quyền ----------
  async listPermissions(): Promise<PermissionView[]> {
    requireDatabase();
    const result = await pool.query('SELECT code, name, group_name FROM permissions ORDER BY group_name, code');
    return result.rows.map(row => ({ code: row.code, name: row.name, group: row.group_name }));
  }

  async listRoles(): Promise<RoleView[]> {
    requireDatabase();
    const result = await pool.query(
      `SELECT r.code, r.name, r.description, r.is_system, r.is_staff,
         ARRAY(SELECT permission_code FROM role_permissions rp WHERE rp.role_code = r.code ORDER BY 1) AS permissions,
         (SELECT COUNT(*) FROM users u WHERE u.role_code = r.code)::int AS user_count
       FROM roles r ORDER BY r.is_staff, r.is_system DESC, r.name`
    );
    return result.rows.map(row => ({
      code: row.code, name: row.name, description: row.description, isSystem: row.is_system,
      isStaff: row.is_staff, permissions: row.permissions ?? [], userCount: Number(row.user_count),
    }));
  }

  private async assertPermissionsExist(client: PoolClient, permissions: string[]) {
    if (!permissions.length) return;
    const found = await client.query<{ code: string }>('SELECT code FROM permissions WHERE code = ANY($1::text[])', [permissions]);
    if (found.rowCount !== permissions.length) {
      throw fieldError('permissions', 'Có quyền không tồn tại trong hệ thống.', 'INVALID_PERMISSION');
    }
  }

  private async assertRoleNameFree(client: PoolClient, name: string, exceptCode?: string) {
    const taken = await client.query('SELECT 1 FROM roles WHERE lower(name) = lower($1) AND code IS DISTINCT FROM $2', [name, exceptCode ?? null]);
    if (taken.rowCount) throw fieldError('name', 'Tên vai trò đã tồn tại. Vui lòng chọn tên khác.', 'ROLE_NAME_TAKEN', 409);
  }

  async createRole(actor: AuthUser, input: RoleInput): Promise<RoleView> {
    requireDatabase();
    const code = await inTransaction(async client => {
      await this.assertRoleNameFree(client, input.name);
      await this.assertPermissionsExist(client, input.permissions);
      let code = slugify(input.name);
      for (let i = 2; (await client.query('SELECT 1 FROM roles WHERE code = $1', [code])).rowCount; i++) code = `${slugify(input.name)}_${i}`;
      await client.query('INSERT INTO roles (code, name, description, is_system, is_staff) VALUES ($1, $2, $3, FALSE, TRUE)',
        [code, input.name, input.description]);
      for (const permission of input.permissions) {
        await client.query('INSERT INTO role_permissions (role_code, permission_code) VALUES ($1, $2)', [code, permission]);
      }
      await audit(client, actor.id, null, 'role.create', { code, ...input });
      return code;
    });
    return (await this.listRoles()).find(role => role.code === code)!;
  }

  async updateRole(actor: AuthUser, code: string, input: RoleInput): Promise<RoleView> {
    requireDatabase();
    await inTransaction(async client => {
      const role = await client.query('SELECT code FROM roles WHERE code = $1 FOR UPDATE', [code]);
      if (!role.rowCount) throw new AppError('Vai trò không tồn tại.', 404, 'ROLE_NOT_FOUND');
      if (code === 'admin') throw new AppError('Không thể sửa quyền của vai trò Quản trị viên (luôn có toàn quyền).', 409, 'ROLE_PROTECTED');
      await this.assertRoleNameFree(client, input.name, code);
      await this.assertPermissionsExist(client, input.permissions);
      await client.query('UPDATE roles SET name = $2, description = $3, updated_at = NOW() WHERE code = $1', [code, input.name, input.description]);
      await client.query('DELETE FROM role_permissions WHERE role_code = $1', [code]);
      for (const permission of input.permissions) {
        await client.query('INSERT INTO role_permissions (role_code, permission_code) VALUES ($1, $2)', [code, permission]);
      }
      await audit(client, actor.id, null, 'role.update', { code, ...input });
    });
    return (await this.listRoles()).find(role => role.code === code)!;
  }

  async deleteRole(actor: AuthUser, code: string): Promise<void> {
    requireDatabase();
    await inTransaction(async client => {
      const role = await client.query<{ is_system: boolean }>('SELECT is_system FROM roles WHERE code = $1 FOR UPDATE', [code]);
      if (!role.rows[0]) throw new AppError('Vai trò không tồn tại.', 404, 'ROLE_NOT_FOUND');
      if (role.rows[0].is_system) throw new AppError('Không thể xóa vai trò mặc định của hệ thống.', 409, 'ROLE_PROTECTED');
      const used = await client.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM users WHERE role_code = $1', [code]);
      if (used.rows[0].n > 0) {
        throw new AppError(`Vai trò đang được ${used.rows[0].n} tài khoản sử dụng. Hãy chuyển các tài khoản sang vai trò khác trước.`, 409, 'ROLE_IN_USE');
      }
      await client.query('DELETE FROM roles WHERE code = $1', [code]);
      await audit(client, actor.id, null, 'role.delete', { code });
    });
  }

  // ---------- UC08: tài khoản nhân viên ----------
  async listUsers(filters: UserFilters) {
    requireDatabase();
    const where: string[] = [];
    const params: unknown[] = [];
    if (filters.scope === 'staff') where.push('r.is_staff');
    if (filters.q) {
      params.push(`%${filters.q.toLowerCase()}%`);
      where.push(`(lower(u.email) LIKE $${params.length} OR lower(u.full_name) LIKE $${params.length} OR u.phone LIKE $${params.length})`);
    }
    if (filters.role) { params.push(filters.role); where.push(`u.role_code = $${params.length}`); }
    if (filters.status) where.push(filters.status === 'active' ? 'u.is_active' : 'NOT u.is_active');
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = await pool.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM users u JOIN roles r ON r.code = u.role_code ${clause}`, params);
    params.push(filters.pageSize, (filters.page - 1) * filters.pageSize);
    const rows = await pool.query(`${USER_SELECT} ${clause} ORDER BY u.is_active DESC, r.is_staff DESC, u.id
      LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    const count = total.rows[0].n;
    return {
      items: rows.rows.map(toUser),
      pagination: { page: filters.page, pageSize: filters.pageSize, total: count, totalPages: Math.max(1, Math.ceil(count / filters.pageSize)) },
    };
  }

  private async getUser(client: PoolClient | typeof pool, id: number): Promise<UserView> {
    const result = await client.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
    if (!result.rows[0]) throw new AppError('Tài khoản không tồn tại.', 404, 'USER_NOT_FOUND');
    return toUser(result.rows[0]);
  }

  private async requireRole(client: PoolClient, code: string, staffOnly: boolean) {
    const role = await client.query<{ is_staff: boolean }>('SELECT is_staff FROM roles WHERE code = $1', [code]);
    if (!role.rows[0]) throw fieldError('roleCode', 'Vai trò không tồn tại hoặc không còn khả dụng.', 'ROLE_NOT_FOUND');
    if (staffOnly && !role.rows[0].is_staff) throw fieldError('roleCode', 'Tài khoản nhân viên phải có vai trò nội bộ.', 'ROLE_NOT_STAFF');
  }

  /** Cấp tài khoản nhân viên. Nhân viên đặt mật khẩu bằng mã thiết lập (mô phỏng email, UC05). */
  async createStaff(actor: AuthUser, input: StaffInput): Promise<{ user: UserView; demoMail?: DemoMail }> {
    requireDatabase();
    // Mật khẩu ngẫu nhiên không ai biết; nhân viên phải đặt mật khẩu bằng mã thiết lập.
    const placeholderHash = await hashPassword(randomBytes(24).toString('base64url'));
    return inTransaction(async client => {
      await this.requireRole(client, input.roleCode, true);
      const dup = await client.query(
        'SELECT (SELECT 1 FROM users WHERE lower(email) = $1) AS e, (SELECT 1 FROM users WHERE $2::text IS NOT NULL AND phone = $2) AS p',
        [input.email, input.phone]
      );
      if (dup.rows[0].e) throw fieldError('email', 'Email đã được dùng cho tài khoản khác.', 'EMAIL_TAKEN', 409);
      if (dup.rows[0].p) throw fieldError('phone', 'Số điện thoại đã được dùng cho tài khoản khác.', 'PHONE_TAKEN', 409);
      const created = await client.query<{ id: number }>(
        `INSERT INTO users (email, full_name, phone, password_hash, role_code) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [input.email, input.fullName, input.phone, placeholderHash, input.roleCode]
      );
      const id = Number(created.rows[0].id);
      const mail = await createCode(client, id, 'staff_setup', input.email);
      await audit(client, actor.id, id, 'staff.create', { email: input.email, role: input.roleCode });
      const user = await this.getUser(client, id);
      return env.DEMO_EMAIL ? { user, demoMail: mail } : { user };
    });
  }

  /** UC07 bước 7 — gán vai trò cho tài khoản. */
  async assignRole(actor: AuthUser, userId: number, roleCode: string): Promise<UserView> {
    requireDatabase();
    if (userId === actor.id && roleCode !== actor.role) {
      throw new AppError('Bạn không thể tự đổi vai trò của chính mình.', 409, 'SELF_ROLE_CHANGE');
    }
    return inTransaction(async client => {
      const user = await this.getUser(client, userId);
      await this.requireRole(client, roleCode, false);
      if (user.role !== roleCode) {
        await client.query('UPDATE users SET role_code = $2, updated_at = NOW() WHERE id = $1', [userId, roleCode]);
        await audit(client, actor.id, userId, 'user.role', { from: user.role, to: roleCode });
      }
      return this.getUser(client, userId);
    });
  }

  /** UC08 A1 — khóa / mở khóa. Khóa thì thu hồi mọi phiên đang mở. */
  async setActive(actor: AuthUser, userId: number, isActive: boolean): Promise<UserView> {
    requireDatabase();
    if (userId === actor.id) throw new AppError('Bạn không thể tự khóa tài khoản của chính mình.', 409, 'SELF_LOCK');
    return inTransaction(async client => {
      const user = await this.getUser(client, userId);
      if (user.isActive === isActive) {
        throw new AppError(isActive ? 'Tài khoản đang hoạt động.' : 'Tài khoản đã bị khóa trước đó.', 409, 'STATUS_UNCHANGED');
      }
      await client.query('UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1', [userId, isActive]);
      if (!isActive) await revokeSessions(client, userId);
      await audit(client, actor.id, userId, isActive ? 'user.unlock' : 'user.lock', {});
      return this.getUser(client, userId);
    });
  }
}

export const usersService = new UsersService();
