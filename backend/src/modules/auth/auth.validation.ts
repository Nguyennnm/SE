import { AppError } from '../../middleware/errorHandler.js';
import { passwordPolicyError } from '../../shared/password.js';

/** Lỗi dữ liệu đầu vào kèm tên trường để giao diện đánh dấu đúng ô bị sai (UC01 A1). */
export function fieldError(field: string, message: string, code = 'VALIDATION_ERROR', status = 400): AppError {
  const error = new AppError(message, status, code);
  (error as AppError & { field?: string }).field = field;
  return error;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Số điện thoại Việt Nam: 0xxxxxxxxx (10 số) hoặc +84xxxxxxxxx
const PHONE_PATTERN = /^(0|\+84)(3|5|7|8|9)\d{8}$/;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function validateEmail(value: unknown, field = 'email'): string {
  const email = text(value).toLowerCase();
  if (!email) throw fieldError(field, 'Vui lòng nhập email.');
  if (email.length > 255 || !EMAIL_PATTERN.test(email)) throw fieldError(field, 'Email không đúng định dạng.');
  return email;
}

export function validatePhone(value: unknown, required: boolean, field = 'phone'): string | null {
  const phone = text(value).replace(/[\s.-]/g, '');
  if (!phone) {
    if (required) throw fieldError(field, 'Vui lòng nhập số điện thoại.');
    return null;
  }
  if (!PHONE_PATTERN.test(phone)) throw fieldError(field, 'Số điện thoại không hợp lệ (ví dụ 0912345678).');
  return phone.startsWith('+84') ? `0${phone.slice(3)}` : phone;
}

export function validateFullName(value: unknown, field = 'fullName'): string {
  const name = text(value).replace(/\s+/g, ' ');
  if (!name) throw fieldError(field, 'Vui lòng nhập họ tên.');
  if (name.length < 2 || name.length > 150) throw fieldError(field, 'Họ tên phải từ 2 đến 150 ký tự.');
  if (/[<>{}\d]/.test(name)) throw fieldError(field, 'Họ tên không được chứa số hoặc ký tự đặc biệt.');
  return name;
}

export function validateOptionalText(value: unknown, field: string, max: number): string | null {
  const content = text(value);
  if (!content) return null;
  if (content.length > max) throw fieldError(field, `Tối đa ${max} ký tự.`);
  return content;
}

/** Mật khẩu mới + xác nhận (UC01 A3, UC05 A3, UC06 A2). */
export function validateNewPassword(password: unknown, confirm: unknown, field = 'password'): string {
  if (typeof password !== 'string' || !password) throw fieldError(field, 'Vui lòng nhập mật khẩu.');
  const policy = passwordPolicyError(password);
  if (policy) throw fieldError(field, policy, 'WEAK_PASSWORD');
  if (password !== confirm) throw fieldError('confirmPassword', 'Mật khẩu xác nhận không khớp.', 'PASSWORD_MISMATCH');
  return password;
}

export function requiredPassword(value: unknown, field = 'password'): string {
  if (typeof value !== 'string' || !value) throw fieldError(field, 'Vui lòng nhập mật khẩu.');
  if (value.length > 200) throw fieldError(field, 'Mật khẩu không hợp lệ.');
  return value;
}

export function validateResetCode(value: unknown): string {
  const code = text(value);
  if (!/^\d{6}$/.test(code)) throw fieldError('code', 'Mã xác minh gồm 6 chữ số.');
  return code;
}

export interface RegisterInput { fullName: string; email: string; phone: string; password: string }
export function validateRegister(body: any): RegisterInput {
  return {
    fullName: validateFullName(body?.fullName),
    email: validateEmail(body?.email),
    phone: validatePhone(body?.phone, true)!,
    password: validateNewPassword(body?.password, body?.confirmPassword),
  };
}

export interface ProfileInput { fullName: string; email: string; phone: string | null; address: string | null }
export function validateProfile(body: any): ProfileInput {
  return {
    fullName: validateFullName(body?.fullName),
    email: validateEmail(body?.email),
    phone: validatePhone(body?.phone, false),
    address: validateOptionalText(body?.address, 'address', 255),
  };
}
