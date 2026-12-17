import { AppError } from '../../middleware/errorHandler.js';

export function invalid(message: string): never {
  throw new AppError(message, 400, 'INVALID_INVENTORY_INPUT');
}

export function entityId(value: unknown, label = 'Mã định danh', allowZero = false): string {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(value)
    || BigInt(value) > 9223372036854775807n || (!allowZero && value === '0')) {
    invalid(`${label} không hợp lệ.`);
  }
  return value;
}

export function quantity(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 2147483647) {
    invalid(`${label} phải là số nguyên không âm, tối đa 2.147.483.647.`);
  }
  return value;
}

export function inputText(value: unknown, label: string, max: number, required = false): string {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > max || (required && !value.trim())) {
    invalid(`${label} không hợp lệ (tối đa ${max} ký tự).`);
  }
  return value.trim();
}

export function option<T extends string>(value: unknown, values: readonly T[], label: string): T | undefined {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !values.includes(value as T)) invalid(`${label} không hợp lệ.`);
  return value as T;
}

export function fields(body: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) {
    invalid('Dữ liệu gửi lên chứa trường không hợp lệ.');
  }
  return body as Record<string, unknown>;
}

export function listFilters(query: Record<string, unknown>) {
  const page = query.page === undefined ? 1 : Number(entityId(query.page, 'Trang'));
  if (page > 10000) invalid('Trang không hợp lệ.');
  return { page, q: inputText(query.q, 'Từ khóa', 200) };
}
