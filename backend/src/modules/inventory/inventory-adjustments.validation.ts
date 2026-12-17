import { AppError } from '../../middleware/errorHandler.js';

export type InventoryAdjustmentStatus = 'pending' | 'approved' | 'applied' | 'all';

export interface InventoryAdjustmentFilters {
  q: string;
  status: InventoryAdjustmentStatus;
  page: number;
  pageSize: number;
}

interface InventoryAdjustmentInput {
  sku: string;
  quantityDelta: number;
  reason: string;
  evidenceBasis: string;
}

export function validateInventoryAdjustmentInput(body: unknown): InventoryAdjustmentInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Thông tin điều chỉnh không hợp lệ.', 400, 'INVALID_ADJUSTMENT');
  }
  const input = body as Record<string, unknown>;
  const sku = typeof input.sku === 'string' ? input.sku.trim() : '';
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  const evidenceBasis = typeof input.evidenceBasis === 'string' ? input.evidenceBasis.trim() : '';
  const quantityDelta = input.quantityDelta;
  if (!sku || sku.length > 180) throw new AppError('SKU không hợp lệ.', 400, 'INVALID_SKU');
  if (typeof quantityDelta !== 'number' || !Number.isInteger(quantityDelta)
    || quantityDelta < -2_147_483_648 || quantityDelta > 2_147_483_647 || quantityDelta === 0) {
    throw new AppError('Số lượng điều chỉnh phải là số nguyên khác 0.', 400, 'INVALID_ADJUSTMENT_QUANTITY');
  }
  if (!reason || reason.length > 500) throw new AppError('Lý do điều chỉnh là bắt buộc và tối đa 500 ký tự.', 400, 'INVALID_ADJUSTMENT_REASON');
  if (!evidenceBasis || evidenceBasis.length > 500) {
    throw new AppError('Căn cứ đối chiếu là bắt buộc và tối đa 500 ký tự.', 400, 'INVALID_ADJUSTMENT_BASIS');
  }
  return { sku, quantityDelta, reason, evidenceBasis };
}

export function validateInventoryAdjustmentFilters(query: Record<string, unknown>): InventoryAdjustmentFilters {
  const q = query.q === undefined ? '' : typeof query.q === 'string' ? query.q.trim() : '';
  const statusValue = query.status === undefined || query.status === '' ? 'all' : query.status;
  const status = statusValue === 'pending' || statusValue === 'approved' || statusValue === 'applied' || statusValue === 'all'
    ? statusValue : null;
  const page = query.page === undefined ? 1 : typeof query.page === 'string' ? Number(query.page) : Number.NaN;
  const pageSize = query.pageSize === undefined ? 20 : typeof query.pageSize === 'string' ? Number(query.pageSize) : Number.NaN;
  const offset = (page - 1) * pageSize;
  if (typeof query.q !== 'undefined' && typeof query.q !== 'string') {
    throw new AppError('Từ khóa tìm kiếm không hợp lệ.', 400, 'INVALID_ADJUSTMENT_FILTER');
  }
  if (q.length > 180) throw new AppError('Từ khóa tối đa 180 ký tự.', 400, 'INVALID_ADJUSTMENT_FILTER');
  if (!status) throw new AppError('Trạng thái điều chỉnh không hợp lệ.', 400, 'INVALID_ADJUSTMENT_STATUS');
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100
    || !Number.isSafeInteger(offset) || offset > 2_147_483_647) {
    throw new AppError('Thông tin phân trang không hợp lệ.', 400, 'INVALID_PAGINATION');
  }
  return { q, status, page, pageSize };
}

export function validateInventoryAdjustmentId(value: unknown): string {
  const maxBigint = '9223372036854775807';
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value)
    || value.length === maxBigint.length && value > maxBigint) {
    throw new AppError('Mã yêu cầu điều chỉnh không hợp lệ.', 400, 'INVALID_ADJUSTMENT_ID');
  }
  return value;
}
