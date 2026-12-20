import { AppError } from '../../middleware/errorHandler.js';

export interface InventoryAlertFilters {
  q: string;
  page: number;
  pageSize: number;
  status?: 'open' | 'processed';
}

function queryString(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw new AppError('Từ khóa tìm kiếm không hợp lệ.', 400, 'INVALID_ALERT_FILTER');
  const text = value.trim();
  if (text.length > 180) throw new AppError('Từ khóa tối đa 180 ký tự.', 400, 'INVALID_ALERT_FILTER');
  return text;
}

export function validateInventoryAlertFilters(query: Record<string, unknown>): InventoryAlertFilters {
  const q = queryString(query.q);
  const page = query.page === undefined ? 1 : typeof query.page === 'string' ? Number(query.page) : Number.NaN;
  const pageSize = query.pageSize === undefined ? 20 : typeof query.pageSize === 'string' ? Number(query.pageSize) : Number.NaN;
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100
    || !Number.isSafeInteger(offset) || offset > 2_147_483_647) {
    throw new AppError('Thông tin phân trang không hợp lệ.', 400, 'INVALID_PAGINATION');
  }
  const result: InventoryAlertFilters = { q, page, pageSize };
  if (query.status !== undefined && query.status !== '' && query.status !== 'all') {
    if (query.status !== 'open' && query.status !== 'processed') {
      throw new AppError('Trạng thái cảnh báo không hợp lệ.', 400, 'INVALID_ALERT_STATUS');
    }
    result.status = query.status;
  }
  return result;
}

export function validateMinimumAvailable(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 10000) {
    throw new AppError('Ngưỡng cảnh báo phải là số nguyên từ 0 đến 10000.', 400, 'INVALID_INVENTORY_ALERT_THRESHOLD');
  }
  return value;
}

export function validateInventoryAlertId(value: unknown): string {
  const maxBigint = '9223372036854775807';
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)
    || value.length === maxBigint.length && value > maxBigint) {
    throw new AppError('Mã cảnh báo không hợp lệ.', 400, 'INVALID_INVENTORY_ALERT_ID');
  }
  return value;
}

export function validateAlertSku(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 180) {
    throw new AppError('SKU không hợp lệ.', 400, 'INVALID_SKU');
  }
  return value.trim();
}
