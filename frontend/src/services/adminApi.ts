import { apiClient } from './apiClient';
import type { DemoMail } from './authApi';
import type { Pagination } from './productApi';

interface Envelope<T> { success: boolean; data: T; message?: string; pagination?: Pagination }

export interface Role { code: string; name: string; description: string | null; isSystem: boolean; isStaff: boolean; permissions: string[]; userCount: number }
export interface Permission { code: string; name: string; group: string }
export interface UserRow {
  id: number; email: string; fullName: string; phone: string | null; role: string; roleName: string;
  isStaff: boolean; isActive: boolean; createdAt: string; lastLoginAt: string | null;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== '') search.set(key, String(value)); });
  const text = search.toString();
  return text ? `?${text}` : '';
};
export { qs };

export const listRoles = async () => (await apiClient.get<Envelope<Role[]>>('/admin/roles')).data.data;
export const listPermissions = async () => (await apiClient.get<Envelope<Permission[]>>('/admin/permissions')).data.data;
export const createRole = async (body: { name: string; description: string; permissions: string[] }) =>
  (await apiClient.request<Envelope<Role>>('/admin/roles', { method: 'POST', body })).data;
export const updateRole = async (code: string, body: { name: string; description: string; permissions: string[] }) =>
  (await apiClient.request<Envelope<Role>>(`/admin/roles/${encodeURIComponent(code)}`, { method: 'PUT', body })).data;
export const deleteRole = async (code: string) =>
  (await apiClient.request<Envelope<null>>(`/admin/roles/${encodeURIComponent(code)}`, { method: 'DELETE' })).data;

export const listUsers = async (params: { q?: string; role?: string; status?: string; scope?: string; page?: number }) =>
  (await apiClient.get<Envelope<UserRow[]>>(`/admin/users${qs(params)}`)).data;
export const createStaff = async (body: { fullName: string; email: string; phone: string; roleCode: string }) =>
  (await apiClient.request<Envelope<{ user: UserRow; demoMail?: DemoMail }>>('/admin/users', { method: 'POST', body })).data;
export const assignRole = async (id: number, roleCode: string) =>
  (await apiClient.request<Envelope<UserRow>>(`/admin/users/${id}/role`, { method: 'PATCH', body: { roleCode } })).data;
export const setUserStatus = async (id: number, isActive: boolean) =>
  (await apiClient.request<Envelope<UserRow>>(`/admin/users/${id}/status`, { method: 'PATCH', body: { isActive } })).data;
