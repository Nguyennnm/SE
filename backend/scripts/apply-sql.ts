// Chạy một file SQL (migration/seed) lên database đang cấu hình trong backend/.env (local hoặc Supabase).
// Dùng: npm run db:apply -- ../database/migrations/016_accounts_rbac_customers.sql
// Chỉ dùng cho các file chỉ THÊM dữ liệu. File có TRUNCATE/DROP sẽ bị từ chối.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { env } from '../src/config/env.js';
import { pool } from '../src/config/database.js';

const file = process.argv[2];
if (!file) {
  console.error('Thiếu đường dẫn file SQL. Ví dụ: npm run db:apply -- ../database/migrations/016_accounts_rbac_customers.sql');
  process.exit(1);
}
const sql = readFileSync(path.resolve(file), 'utf8');
if (/\b(truncate|drop\s+table|drop\s+schema)\b/i.test(sql.replace(/--.*$/gm, ''))) {
  console.error('Từ chối: file có TRUNCATE/DROP TABLE/DROP SCHEMA. Hãy hỏi người phụ trách database.');
  process.exit(1);
}
console.log(`Đang chạy ${path.basename(file)} trên ${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME} ...`);
try {
  const result = await pool.query(sql);
  const results = Array.isArray(result) ? result : [result];
  const last = [...results].reverse().find(r => r.command === 'SELECT' && r.rows.length);
  if (last) console.table(last.rows);
  console.log('XONG — không có lỗi.');
} catch (error) {
  console.error('LỖI:', (error as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
