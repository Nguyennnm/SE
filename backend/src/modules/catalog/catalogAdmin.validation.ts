import { AppError } from '../../middleware/errorHandler.js';

export interface CatalogChanges {
  code?: string;
  name?: string;
  description?: string | null;
  is_active?: boolean;
}

export interface CatalogFilters {
  q: string;
  page: number;
  status?: boolean;
}

export function invalid(field: string, message: string): never {
  throw new AppError(message, 400, `INVALID_${field.toUpperCase()}`);
}

export function requiredText(value: unknown, field: string, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || value.includes('\0')) {
    invalid(field, `${label} phải có từ 1 đến ${max} ký tự.`);
  }
  return value.trim();
}

export function optionalText(value: unknown, field: string, label: string, max: number): string | null {
  if (value === null || (typeof value === 'string' && !value.trim())) return null;
  return requiredText(value, field, label, max);
}

export function catalogId(value: unknown, field = 'id', small = false): string {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value)
    || BigInt(value) > (small ? 32767n : 9223372036854775807n)) {
    invalid(field, 'Mã định danh không hợp lệ.');
  }
  return value;
}

export function catalogFilters(query: Record<string, unknown>): CatalogFilters {
  const q = typeof query.q === 'string' && !query.q.trim() || query.q === undefined
    ? '' : requiredText(query.q, 'q', 'Từ khóa', 200);
  const page = query.page === undefined ? 1 : Number(catalogId(query.page, 'page'));
  if (page > 10000) invalid('page', 'Trang phải nằm trong khoảng 1–10000.');
  const status = query.status;
  if (status !== undefined && status !== 'active' && status !== 'inactive') {
    invalid('status', 'Trạng thái lọc không hợp lệ.');
  }
  return { q, page, status: status === undefined ? undefined : status === 'active' };
}

export function catalogChanges(body: unknown, creating: boolean, limits: { code: number; name: number },
  extraFields: readonly string[] = []): { input: Record<string, unknown>; changes: CatalogChanges } {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    invalid('body', 'Dữ liệu phải là một đối tượng JSON.');
  }
  const input = body as Record<string, unknown>;
  const fields = new Set(['name', 'description', 'is_active', ...extraFields]);
  if (creating) fields.add('code');
  if (!Object.keys(input).length || Object.keys(input).some(key => !fields.has(key))) {
    invalid('body', 'Không có thông tin hợp lệ để lưu hoặc dữ liệu chứa trường không hỗ trợ.');
  }

  const changes: CatalogChanges = {};
  if (creating) {
    const code = requiredText(input.code, 'code', 'Mã', limits.code).toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)) {
      invalid('code', 'Mã chỉ gồm chữ cái không dấu, chữ số và dấu gạch ngang giữa các phần.');
    }
    changes.code = code;
  }
  if (creating || Object.hasOwn(input, 'name')) changes.name = requiredText(input.name, 'name', 'Tên', limits.name);
  if (Object.hasOwn(input, 'description')) {
    changes.description = optionalText(input.description, 'description', 'Mô tả', 10000);
  }
  if (Object.hasOwn(input, 'is_active')) {
    if (typeof input.is_active !== 'boolean') invalid('status', 'Trạng thái hoạt động không hợp lệ.');
    changes.is_active = input.is_active;
  }
  return { input, changes };
}
