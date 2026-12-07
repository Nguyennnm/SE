import dotenv from 'dotenv';
import { createHash } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

// Resolve directory
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Try loading .env from backend folder or root SE folder
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const dbPassword = process.env.DB_PASSWORD || process.env.POSTGRES_PASSWORD || '';

// Khóa ký JWT. Nên đặt JWT_SECRET trong .env. Nếu thiếu (máy dev), tạo khóa cố định
// từ mật khẩu database để token không bị mất mỗi lần backend khởi động lại.
const jwtSecret = process.env.JWT_SECRET
  || createHash('sha256').update(`techstore-dev-jwt:${dbPassword}`).digest('hex');
if (!process.env.JWT_SECRET && process.env.NODE_ENV !== 'test') {
  console.warn('[Auth] Chưa đặt JWT_SECRET trong .env, đang dùng khóa phát triển tự sinh.');
}

export const env = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  ALLOW_MOCK_DATA: process.env.ALLOW_MOCK_DATA === 'true',
  DB_HOST: process.env.DB_HOST || process.env.POSTGRES_HOST || '127.0.0.1',
  DB_PORT: Number(process.env.DB_PORT || process.env.HOST_POSTGRES_PORT || process.env.POSTGRES_PORT || 5434),
  DB_USER: process.env.DB_USER || process.env.POSTGRES_USER || 'ses_user',
  DB_PASSWORD: dbPassword,
  DB_NAME: process.env.DB_NAME || process.env.POSTGRES_DB || 'smart_electronics_store',
  DB_SSL: process.env.DB_SSL === 'true',
  DB_SSL_CA_FILE: process.env.DB_SSL_CA_FILE || '',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  JWT_SECRET: jwtSecret,
  // Thời hạn phiên đăng nhập (giờ)
  SESSION_HOURS: Number(process.env.SESSION_HOURS) || 12,
  // Mô phỏng email: trả mã đặt lại mật khẩu về giao diện (chỉ khi không phải production)
  DEMO_EMAIL: process.env.DEMO_EMAIL !== 'false' && process.env.NODE_ENV !== 'production',
};
