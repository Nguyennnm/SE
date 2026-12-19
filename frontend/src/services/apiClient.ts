import { clearSession, getAuthToken } from './session';

const baseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, public status: number, public code = '', public field?: string, public details?: any) { super(message); }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
  credentials?: RequestCredentials;
  timeoutMs?: number;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<{ data: T }> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 15000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const token = getAuthToken();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        // Đã đăng nhập → tự gắn token (JWT) cho mọi yêu cầu.
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal,
      credentials: options.credentials,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(timeout.aborted ? 'Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.' : 'Không kết nối được máy chủ. Hãy kiểm tra backend đang chạy tại cổng 5000.', 0);
  }
  const data = await response.json();
  if (!response.ok || data.success === false) {
    const code = data.error?.code ?? '';
    // Phiên hết hạn / bị thu hồi (đăng xuất nơi khác, tài khoản bị khóa) → xóa phiên trên trình duyệt.
    if (response.status === 401 && token && token === getAuthToken() && code === 'AUTH_SESSION_EXPIRED') clearSession();
    throw new ApiError(data.error?.message || 'Không tải được dữ liệu. Vui lòng thử lại.', response.status, code, data.error?.field, data.error?.details);
  }
  return { data: data as T };
}

export const apiClient = {
  get: <T>(path: string, options: Pick<RequestOptions, 'signal' | 'headers'> = {}) => request<T>(path, options),
  request,
};

export const errorMessage = (error: unknown, fallback = 'Đã xảy ra lỗi. Vui lòng thử lại.') =>
  error instanceof Error && error.message ? error.message : fallback;
