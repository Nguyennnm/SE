import { apiClient } from './apiClient';
import { clearSession, getCartToken, saveSession, updateSessionUser, type SessionUser } from './session';

interface Envelope<T> { success: boolean; data: T; message?: string }
export interface DemoMail { to: string; code: string; expiresAt: string; note: string }
export interface CartMerge { mergedSkus: string[]; adjustedSkus: string[]; skippedSkus: string[] }

export async function register(body: { fullName: string; email: string; phone: string; password: string; confirmPassword: string }) {
  const { data } = await apiClient.request<Envelope<SessionUser>>('/auth/register', { method: 'POST', body });
  return data.message ?? 'Đăng ký thành công.';
}

/** Đăng nhập; gửi kèm mã giỏ khách để backend gộp giỏ (UC19). */
export async function login(email: string, password: string) {
  const { data } = await apiClient.request<Envelope<{ token: string; user: SessionUser; cartMerge: CartMerge | null }>>('/auth/login', {
    method: 'POST', body: { email, password }, headers: { 'X-Cart-Token': getCartToken() },
  });
  saveSession(data.data.token, data.data.user);
  return data.data;
}

export async function logout() {
  try { await apiClient.request('/auth/logout', { method: 'POST' }); } catch { /* phiên đã hết hạn vẫn coi như đăng xuất (UC03 A1) */ }
  clearSession();
}

export async function fetchMe() {
  const { data } = await apiClient.get<Envelope<SessionUser>>('/auth/me');
  updateSessionUser(data.data);
  return data.data;
}

export async function updateProfile(body: { fullName: string; email: string; phone: string; address: string }) {
  const { data } = await apiClient.request<Envelope<SessionUser>>('/auth/me', { method: 'PATCH', body });
  updateSessionUser(data.data);
  return data;
}

export async function changePassword(body: { currentPassword: string; newPassword: string; confirmPassword: string }) {
  const { data } = await apiClient.request<Envelope<null>>('/auth/change-password', { method: 'POST', body });
  return data.message ?? 'Đổi mật khẩu thành công.';
}

export async function forgotPassword(email: string) {
  const { data } = await apiClient.request<Envelope<{ demoMail?: DemoMail } | null>>('/auth/forgot-password', { method: 'POST', body: { email } });
  return { message: data.message ?? '', demoMail: data.data?.demoMail };
}

export async function resetPassword(body: { email: string; code: string; newPassword: string; confirmPassword: string }) {
  const { data } = await apiClient.request<Envelope<null>>('/auth/reset-password', { method: 'POST', body });
  return data.message ?? 'Đặt lại mật khẩu thành công.';
}
