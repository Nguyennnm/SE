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
const backendPort = Number(process.env.PORT) || 5000;
const paymentSandboxPort = Number(process.env.PAY_SANDBOX_PORT) || 4242;
const apiBaseUrl = (process.env.API_BASE_URL || `http://localhost:${backendPort}/api`).replace(/\/+$/, '');

// Khóa ký JWT. Nên đặt JWT_SECRET trong .env. Nếu thiếu (máy dev), tạo khóa cố định
// từ mật khẩu database để token không bị mất mỗi lần backend khởi động lại.
const jwtSecret = process.env.JWT_SECRET
  || createHash('sha256').update(`techstore-dev-jwt:${dbPassword}`).digest('hex');
if (!process.env.JWT_SECRET && process.env.NODE_ENV !== 'test') {
  console.warn('[Auth] Chưa đặt JWT_SECRET trong .env, đang dùng khóa phát triển tự sinh.');
}

export const env = {
  PORT: backendPort,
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
  API_BASE_URL: apiBaseUrl,
  PAY_SANDBOX_HOST: process.env.PAY_SANDBOX_HOST || '127.0.0.1',
  PAY_SANDBOX_PORT: paymentSandboxPort,
  PAY_SANDBOX_URL: (process.env.PAY_SANDBOX_URL || `http://localhost:${paymentSandboxPort}/vnpay`).replace(/\/+$/, ''),
  VNPAY_TMN_CODE: process.env.VNPAY_TMN_CODE || 'PAYSBX01',
  VNPAY_HASH_SECRET: process.env.VNPAY_HASH_SECRET || 'PAYSANDBOXVNPAYHASHSECRET0000001',
  VNPAY_IPN_URL: process.env.VNPAY_IPN_URL || `${apiBaseUrl}/orders/payment/vnpay/ipn`,
  VNPAY_RETURN_URL: process.env.VNPAY_RETURN_URL || `${apiBaseUrl}/orders/payment/vnpay/return`,
  JWT_SECRET: jwtSecret,
  // Thời hạn phiên đăng nhập (giờ)
  SESSION_HOURS: Number(process.env.SESSION_HOURS) || 12,
  // Mô phỏng email: trả mã đặt lại mật khẩu về giao diện (chỉ khi không phải production)
  DEMO_EMAIL: process.env.DEMO_EMAIL !== 'false' && process.env.NODE_ENV !== 'production',

  AI_ENABLED: process.env.AI_ENABLED === 'true',
  AI_PROVIDER: process.env.AI_PROVIDER || 'gemini',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  XKIRO_API_KEY: process.env.XKIRO_API_KEY || '',

  AI_CHAT_PROVIDER: process.env.AI_CHAT_PROVIDER || 'gemini',
  AI_CHAT_MODEL: process.env.AI_CHAT_MODEL || 'gemini-helium',
  AI_CHAT_FALLBACK_MODEL: process.env.AI_CHAT_FALLBACK_MODEL || 'gemini-3.5-flash-lite',
  AI_EMBEDDING_MODEL: process.env.AI_EMBEDDING_MODEL || 'gemini-embedding-2',
  AI_EMBEDDING_DIMENSIONS: Number(process.env.AI_EMBEDDING_DIMENSIONS || 1536),

  AI_RETRIEVAL_TOP_K: Number(process.env.AI_RETRIEVAL_TOP_K || 20),
  AI_CONTEXT_TOP_K: Number(process.env.AI_CONTEXT_TOP_K || 5),
  AI_RRF_K: Number(process.env.AI_RRF_K || 60),
  AI_EMBEDDING_BATCH_SIZE: Number(process.env.AI_EMBEDDING_BATCH_SIZE || 32),

  AI_MEMORY_WINDOW: Number(process.env.AI_MEMORY_WINDOW || 10),
  AI_AGENT_ENABLED: process.env.AI_AGENT_ENABLED === 'true',
  AI_MAX_TOOL_CALLS: Number(process.env.AI_MAX_TOOL_CALLS || 5),

  AI_WEB_SEARCH_ENABLED: process.env.AI_WEB_SEARCH_ENABLED === 'true',
  AI_WEB_SEARCH_PROVIDER: process.env.AI_WEB_SEARCH_PROVIDER || 'tavily',
  TAVILY_API_KEY: process.env.TAVILY_API_KEY || '',
  AI_WEB_SEARCH_MAX_CALLS: Number(process.env.AI_WEB_SEARCH_MAX_CALLS || 1),
  AI_WEB_SEARCH_TIMEOUT_MS: Number(process.env.AI_WEB_SEARCH_TIMEOUT_MS || 30000),

  AI_REQUEST_TIMEOUT_MS: Number(process.env.AI_REQUEST_TIMEOUT_MS || 20000),
  AI_MAX_OUTPUT_TOKENS: Number(process.env.AI_MAX_OUTPUT_TOKENS || 1200),
  AI_MAX_MESSAGE_LENGTH: Number(process.env.AI_MAX_MESSAGE_LENGTH || 2000),
  AI_RATE_LIMIT_PER_MINUTE: Number(process.env.AI_RATE_LIMIT_PER_MINUTE || 10),
  AI_LOGGING_ENABLED: process.env.AI_LOGGING_ENABLED === 'true',
};
