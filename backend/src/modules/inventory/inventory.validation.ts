import { AppError } from '../../middleware/errorHandler.js';

const MOVEMENT_TYPES = ['opening', 'receipt', 'sale', 'reservation', 'release', 'adjustment', 'count'] as const;
export type InventoryMovementType = typeof MOVEMENT_TYPES[number];

export interface InventoryMovementSearchFilters {
  from: string;
  to: string;
  q: string;
  type: InventoryMovementType | '';
  page: number;
  pageSize: number;
}

function isValidDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(date.getTime())
    && date.toISOString().slice(0, 10) === value;
}

function queryString(value: unknown, field: string): string {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw new AppError(`Bộ lọc ${field} không hợp lệ.`, 400, 'INVALID_INVENTORY_FILTER');
  return value.trim();
}

function queryNumber(value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  return typeof value === 'string' ? Number(value) : Number.NaN;
}

export function validateInventoryMovementFilters(query: Record<string, unknown>): InventoryMovementSearchFilters {
  const from = queryString(query.from, 'từ ngày');
  const to = queryString(query.to, 'đến ngày');
  const q = queryString(query.q, 'sản phẩm');
  const typeValue = queryString(query.type, 'loại biến động');
  const type = MOVEMENT_TYPES.find(movementType => movementType === typeValue) ?? '';
  const page = queryNumber(query.page, 1);
  const pageSize = queryNumber(query.pageSize, 20);
  const offset = (page - 1) * pageSize;

  if (from && !isValidDate(from)) throw new AppError('Ngày bắt đầu không hợp lệ.', 400, 'INVALID_INVENTORY_DATE');
  if (to && !isValidDate(to)) throw new AppError('Ngày kết thúc không hợp lệ.', 400, 'INVALID_INVENTORY_DATE');
  if (from && to && from > to) throw new AppError('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.', 400, 'INVALID_INVENTORY_DATE_RANGE');
  if (q.length > 180) throw new AppError('Từ khóa tìm kiếm tối đa 180 ký tự.', 400, 'INVALID_INVENTORY_FILTER');
  if (typeValue && !type) {
    throw new AppError('Loại biến động không hợp lệ.', 400, 'INVALID_INVENTORY_MOVEMENT_TYPE');
  }
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100
    || !Number.isSafeInteger(offset) || offset > 2_147_483_647) {
    throw new AppError('Thông tin phân trang không hợp lệ.', 400, 'INVALID_PAGINATION');
  }

  return { from, to, q, type, page, pageSize };
}

export function validateInventoryMovementId(value: unknown): string {
  const maxBigint = '9223372036854775807';
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)
    || value.length === maxBigint.length && value > maxBigint) {
    throw new AppError('Mã giao dịch kho không hợp lệ.', 400, 'INVALID_INVENTORY_MOVEMENT_ID');
  }
  return value;
}
