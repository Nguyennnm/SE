import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

// JWT (JSON Web Token) ký bằng HMAC-SHA256, tự cài bằng thư viện crypto của Node.
// Token chỉ mang id người dùng (sub) và mã phiên (sid); quyền luôn được đọc lại từ database.
export interface TokenPayload {
  sub: string;   // users.id
  sid: string;   // auth_sessions.id
  iat: number;
  exp: number;
}

const base64url = (input: Buffer | string) => Buffer.from(input).toString('base64url');

function sign(data: string): string {
  return createHmac('sha256', env.JWT_SECRET).update(data).digest('base64url');
}

export function createToken(userId: number, sessionId: string, expiresAt: Date): string {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: TokenPayload = {
    sub: String(userId),
    sid: sessionId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(expiresAt.getTime() / 1000),
  };
  const body = base64url(JSON.stringify(payload));
  return `${header}.${body}.${sign(`${header}.${body}`)}`;
}

/** Trả về payload nếu chữ ký đúng và chưa hết hạn, ngược lại trả về null. */
export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = Buffer.from(sign(`${header}.${body}`));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const head = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    if (head.alg !== 'HS256') return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string' || typeof payload.exp !== 'number') return null;
    if (payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
