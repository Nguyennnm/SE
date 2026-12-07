import type { Request, Response, NextFunction } from 'express';
import { pool } from '../config/database.js';
import { AppError } from './errorHandler.js';
import { verifyToken } from '../shared/token.js';

/** Thông tin người dùng đã đăng nhập, gắn vào req.auth sau khi qua middleware. */
export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  address: string | null;
  role: string;
  roleName: string;
  isStaff: boolean;
  permissions: string[];
  sessionId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}

interface SessionRow {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  address: string | null;
  is_active: boolean;
  role_code: string;
  role_name: string;
  is_staff: boolean;
  permissions: string[] | null;
}

function bearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Đọc người dùng từ token. Kiểm tra: chữ ký + hạn token, phiên chưa bị thu hồi,
 * tài khoản còn hoạt động (BR01). Quyền luôn lấy mới từ database.
 */
export async function loadAuthUser(token: string): Promise<AuthUser | null> {
  const payload = verifyToken(token);
  if (!payload || !/^\d+$/.test(payload.sub)) return null;
  const result = await pool.query<SessionRow>(
    `SELECT u.id, u.email, u.full_name, u.phone, u.address, u.is_active,
            u.role_code, r.name AS role_name, r.is_staff,
            ARRAY(SELECT rp.permission_code FROM role_permissions rp
                  WHERE rp.role_code = u.role_code ORDER BY 1) AS permissions
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     JOIN roles r ON r.code = u.role_code
     WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > NOW()`,
    [payload.sid, Number(payload.sub)]
  );
  const row = result.rows[0];
  if (!row || !row.is_active) return null;
  return {
    id: Number(row.id),
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    address: row.address,
    role: row.role_code,
    roleName: row.role_name,
    isStaff: row.is_staff,
    permissions: row.permissions ?? [],
    sessionId: payload.sid,
  };
}

/** Bắt buộc đăng nhập. Không có token / token sai / phiên hết hạn → 401. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = bearerToken(req);
    if (!token) throw new AppError('Vui lòng đăng nhập để tiếp tục.', 401, 'AUTH_REQUIRED');
    const user = await loadAuthUser(token);
    if (!user) throw new AppError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 401, 'AUTH_SESSION_EXPIRED');
    req.auth = user;
    next();
  } catch (error) {
    next(error);
  }
}

/** Không bắt buộc đăng nhập (ví dụ giỏ hàng): có token hợp lệ thì gắn req.auth, sai thì coi như khách. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = bearerToken(req);
    if (token) req.auth = (await loadAuthUser(token)) ?? undefined;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Dành cho module kho (nhóm F) của Khánh: createInventoryRouter(pool, resolveInventoryIdentity).
 * Trả về { id, name, permissions } hoặc null nếu chưa đăng nhập.
 */
export async function resolveInventoryIdentity(req: Request) {
  const token = bearerToken(req);
  const user = token ? await loadAuthUser(token) : null;
  return user ? { id: String(user.id), name: user.fullName, permissions: user.permissions } : null;
}
