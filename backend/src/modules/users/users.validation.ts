import { AppError } from '../../middleware/errorHandler.js';
import { fieldError, validateEmail, validateFullName, validatePhone, validateOptionalText } from '../auth/auth.validation.js';

export function validateUserId(value: unknown): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError('Mã tài khoản không hợp lệ.', 400, 'INVALID_USER_ID');
  return id;
}

export function validateRoleCode(value: unknown, field = 'roleCode'): string {
  const code = typeof value === 'string' ? value.trim() : '';
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(code)) throw fieldError(field, 'Vui lòng chọn vai trò hợp lệ.', 'INVALID_ROLE');
  return code;
}

export function validatePermissions(value: unknown): string[] {
  if (!Array.isArray(value)) throw fieldError('permissions', 'Danh sách quyền không hợp lệ.', 'INVALID_PERMISSION');
  const list = [...new Set(value.map(item => (typeof item === 'string' ? item.trim() : '')))];
  if (list.some(item => !/^[a-z:_]{3,60}$/.test(item))) throw fieldError('permissions', 'Danh sách quyền không hợp lệ.', 'INVALID_PERMISSION');
  return list;
}

export interface RoleInput { name: string; description: string | null; permissions: string[] }
export function validateRole(body: any): RoleInput {
  const name = typeof body?.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw fieldError('name', 'Vui lòng nhập tên vai trò.', 'ROLE_NAME_REQUIRED');
  if (name.length < 3 || name.length > 80) throw fieldError('name', 'Tên vai trò từ 3 đến 80 ký tự.', 'ROLE_NAME_INVALID');
  return {
    name,
    description: validateOptionalText(body?.description, 'description', 255),
    permissions: validatePermissions(body?.permissions ?? []),
  };
}

export interface StaffInput { fullName: string; email: string; phone: string | null; roleCode: string }
export function validateStaff(body: any): StaffInput {
  return {
    fullName: validateFullName(body?.fullName),
    email: validateEmail(body?.email),
    phone: validatePhone(body?.phone, false),
    roleCode: validateRoleCode(body?.roleCode),
  };
}

export function validateActive(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new AppError('Trạng thái phải là true hoặc false.', 400, 'INVALID_STATUS');
  return value;
}

export interface UserFilters { q: string; role: string | null; status: 'active' | 'locked' | null; scope: 'staff' | 'all'; page: number; pageSize: number }
export function validateUserFilters(query: any): UserFilters {
  const q = typeof query?.q === 'string' ? query.q.trim().slice(0, 100) : '';
  const role = typeof query?.role === 'string' && query.role ? validateRoleCode(query.role, 'role') : null;
  const status = query?.status === 'active' || query?.status === 'locked' ? query.status : null;
  const scope = query?.scope === 'all' ? 'all' : 'staff';
  const page = Math.max(1, Number.parseInt(query?.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(query?.pageSize, 10) || 20));
  return { q, role, status, scope, page, pageSize };
}
