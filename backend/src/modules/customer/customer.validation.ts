import { AppError } from '../../middleware/errorHandler.js';
import { fieldError, validateEmail, validateFullName, validateOptionalText, validatePhone } from '../auth/auth.validation.js';

export function validateCustomerId(value: unknown): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new AppError('Mã hồ sơ khách hàng không hợp lệ.', 400, 'INVALID_CUSTOMER_ID');
  return id;
}

export interface CustomerInput { fullName: string; email: string | null; phone: string | null; address: string | null; notes: string | null }
export function validateCustomer(body: any): CustomerInput {
  const email = typeof body?.email === 'string' && body.email.trim() ? validateEmail(body.email) : null;
  const phone = validatePhone(body?.phone, false);
  if (!email && !phone) throw fieldError('phone', 'Cần ít nhất số điện thoại hoặc email để liên hệ.', 'CONTACT_REQUIRED');
  return {
    fullName: validateFullName(body?.fullName),
    email,
    phone,
    address: validateOptionalText(body?.address, 'address', 255),
    notes: validateOptionalText(body?.notes, 'notes', 500),
  };
}

export interface CustomerSearch { q: string; page: number; pageSize: number }
export function validateCustomerSearch(query: any): CustomerSearch {
  const q = typeof query?.q === 'string' ? query.q.trim() : '';
  if (q.length > 100) throw fieldError('q', 'Từ khóa tìm kiếm tối đa 100 ký tự.', 'INVALID_SEARCH');
  if (q && !/[\p{L}\p{N}@]/u.test(q)) throw fieldError('q', 'Từ khóa phải có chữ hoặc số.', 'INVALID_SEARCH');
  const page = Math.max(1, Number.parseInt(query?.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(query?.pageSize, 10) || 10));
  return { q, page, pageSize };
}
