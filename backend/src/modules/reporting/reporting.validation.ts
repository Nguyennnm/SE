import { fieldError } from '../auth/auth.validation.js';

export interface Period { from: string; to: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;

function isRealDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function todayVN(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}

function shift(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Kỳ báo cáo: from/to dạng YYYY-MM-DD. Mặc định 30 ngày gần nhất (UC49 A2: kỳ không hợp lệ → yêu cầu sửa). */
export function validatePeriod(query: any): Period {
  const to = typeof query?.to === 'string' && query.to ? query.to : todayVN();
  const from = typeof query?.from === 'string' && query.from ? query.from : shift(to, -29);
  if (!DATE.test(from) || !isRealDate(from)) throw fieldError('from', 'Ngày bắt đầu không hợp lệ (định dạng YYYY-MM-DD).', 'INVALID_PERIOD');
  if (!DATE.test(to) || !isRealDate(to)) throw fieldError('to', 'Ngày kết thúc không hợp lệ (định dạng YYYY-MM-DD).', 'INVALID_PERIOD');
  if (from > to) throw fieldError('from', 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.', 'INVALID_PERIOD');
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  if (days > MAX_DAYS) throw fieldError('from', 'Kỳ báo cáo tối đa 366 ngày.', 'INVALID_PERIOD');
  return { from, to };
}

export function validateGroupBy(value: unknown): 'day' | 'week' | 'month' {
  if (value === undefined || value === '') return 'day';
  if (value === 'day' || value === 'week' || value === 'month') return value;
  throw fieldError('groupBy', 'Tiêu chí tổng hợp phải là ngày, tuần hoặc tháng.', 'INVALID_GROUP_BY');
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export interface ProductReportFilters extends Period { category: string; brand: string; q: string; limit: number }
export function validateProductFilters(query: any): ProductReportFilters {
  const limit = Number.parseInt(query?.limit, 10);
  return {
    ...validatePeriod(query),
    category: text(query?.category, 60),
    brand: text(query?.brand, 80),
    q: text(query?.q, 100),
    limit: Number.isFinite(limit) ? Math.min(200, Math.max(1, limit)) : 50,
  };
}

export interface InventoryReportFilters { category: string; level: 'all' | 'low' | 'out'; threshold: number; q: string }
export function validateInventoryFilters(query: any): InventoryReportFilters {
  const level = query?.level === 'low' || query?.level === 'out' ? query.level : 'all';
  const threshold = query?.threshold === undefined || query.threshold === '' ? 5 : Number(query.threshold);
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 10000) {
    throw fieldError('threshold', 'Ngưỡng cảnh báo phải là số nguyên từ 0 đến 10000.', 'INVALID_THRESHOLD');
  }
  return { category: text(query?.category, 60), level, threshold, q: text(query?.q, 100) };
}

export interface OrderStatusFilters extends Period { status: string }
export function validateOrderStatusFilters(query: any): OrderStatusFilters {
  const status = text(query?.status, 30);
  if (status && !/^[a-z_]+$/.test(status)) throw fieldError('status', 'Trạng thái đơn không hợp lệ.', 'INVALID_STATUS');
  return { ...validatePeriod(query), status };
}
