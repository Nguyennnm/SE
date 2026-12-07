import { randomBytes, scrypt, timingSafeEqual, createHash, randomInt } from 'node:crypto';
import { promisify } from 'node:util';

// Hash mật khẩu bằng scrypt (có sẵn trong Node, không cần cài thêm thư viện).
// Định dạng lưu: scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>
const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltText, hashText] = parts;
  const expected = Buffer.from(hashText, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltText, 'base64'), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Dùng khi email không tồn tại để thời gian phản hồi gần giống trường hợp có tài khoản (UC02 A2).
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('khong-phai-mat-khau-that');
  await verifyPassword(password, await dummyHash);
}

/** Chính sách mật khẩu: 8–72 ký tự, có ít nhất 1 chữ cái và 1 chữ số. */
export function passwordPolicyError(password: string): string | null {
  if (password.length < 8) return 'Mật khẩu phải có ít nhất 8 ký tự.';
  if (password.length > 72) return 'Mật khẩu tối đa 72 ký tự.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Mật khẩu phải có cả chữ cái và chữ số.';
  return null;
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Mã 6 chữ số cho đặt lại mật khẩu. */
export const sixDigitCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
