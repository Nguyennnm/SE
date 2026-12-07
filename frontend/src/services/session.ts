// Lưu phiên đăng nhập trên trình duyệt (localStorage) và báo cho các component khi phiên thay đổi.
export interface SessionUser {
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

const TOKEN_KEY = 'techstore-auth-token';
const USER_KEY = 'techstore-auth-user';
const EVENT = 'techstore-auth-change';

const storage = () => {
  try { return window.localStorage; } catch { return null; }
};

export function getAuthToken(): string | null {
  return storage()?.getItem(TOKEN_KEY) ?? null;
}

export function getSessionUser(): SessionUser | null {
  const raw = storage()?.getItem(USER_KEY);
  if (!raw || !getAuthToken()) return null;
  try { return JSON.parse(raw) as SessionUser; } catch { return null; }
}

export function saveSession(token: string, user: SessionUser) {
  storage()?.setItem(TOKEN_KEY, token);
  storage()?.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event(EVENT));
}

export function updateSessionUser(user: SessionUser) {
  if (!getAuthToken()) return;
  storage()?.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event(EVENT));
}

export function clearSession() {
  const had = getAuthToken();
  storage()?.removeItem(TOKEN_KEY);
  storage()?.removeItem(USER_KEY);
  if (had) window.dispatchEvent(new Event(EVENT));
}

export function onSessionChange(listener: () => void): () => void {
  const storageListener = (event: StorageEvent) => { if (event.key === TOKEN_KEY || event.key === USER_KEY) listener(); };
  window.addEventListener(EVENT, listener);
  window.addEventListener('storage', storageListener);
  return () => { window.removeEventListener(EVENT, listener); window.removeEventListener('storage', storageListener); };
}

export const hasPermission = (user: SessionUser | null, ...permissions: string[]) =>
  !!user && permissions.some(permission => user.permissions.includes(permission));

/** Mã giỏ khách — dùng chung key với App.tsx để gộp giỏ khi đăng nhập. */
export function getCartToken(): string {
  const key = 'techstore-cart-token';
  const existing = storage()?.getItem(key);
  if (existing) return existing;
  const token = window.crypto.randomUUID();
  storage()?.setItem(key, token);
  return token;
}
