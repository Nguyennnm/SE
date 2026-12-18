import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '../src/config/env.js';
import { pool } from '../src/config/database.js';

const migrationsDirectory = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
const migrationLockKey = 731024;

interface Migration {
  name: string;
  sql: string;
  checksum: string;
}

function loadMigrations(): Migration[] {
  return readdirSync(migrationsDirectory)
    .filter(name => /^\d{3}_.+\.sql$/.test(name))
    .sort((left, right) => {
      const versionDifference = Number(left.slice(0, 3)) - Number(right.slice(0, 3));
      return versionDifference || left.localeCompare(right);
    })
    .map(name => {
      const sql = readFileSync(new URL(`../../database/migrations/${name}`, import.meta.url), 'utf8');
      return {
        name,
        sql,
        checksum: createHash('sha256').update(sql).digest('hex'),
      };
    });
}

function prepareSql(sql: string): string {
  return sql
    .replace(/^\s*\\set\s+ON_ERROR_STOP\s+on\s*$/gim, '')
    .replace(/^\s*BEGIN;\s*$/im, '')
    .replace(/^\s*COMMIT;\s*$/im, '');
}

const migrations = loadMigrations();
if (!migrations.length) {
  throw new Error(`Không tìm thấy migration SQL trong ${migrationsDirectory}.`);
}

if (process.argv.includes('--list')) {
  console.log(`Tìm thấy ${migrations.length} migration:`);
  for (const migration of migrations) console.log(`- ${migration.name}`);
  process.exit(0);
}

const client = await pool.connect();
let lockAcquired = false;
try {
  await client.query('SELECT pg_advisory_lock($1)', [migrationLockKey]);
  lockAcquired = true;
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      migration_name TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  console.log(`Đang áp dụng migration lên ${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME} ...`);
  for (const migration of migrations) {
    const recorded = await client.query<{ checksum: string }>(
      'SELECT checksum FROM public.schema_migrations WHERE migration_name = $1',
      [migration.name]
    );
    if (recorded.rows[0]) {
      if (recorded.rows[0].checksum !== migration.checksum) {
        throw new Error(`Migration ${migration.name} đã chạy nhưng nội dung file đã thay đổi.`);
      }
      console.log(`Bỏ qua ${migration.name} (đã áp dụng).`);
      continue;
    }

    console.log(`Đang chạy ${migration.name} ...`);
    await client.query('BEGIN');
    try {
      await client.query(prepareSql(migration.sql));
      await client.query(
        'INSERT INTO public.schema_migrations (migration_name, checksum) VALUES ($1, $2)',
        [migration.name, migration.checksum]
      );
      await client.query('COMMIT');
      console.log(`Đã áp dụng ${migration.name}.`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }
  console.log('Hoàn tất tất cả migration.');
} catch (error) {
  console.error('Không thể áp dụng migration:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  if (lockAcquired) await client.query('SELECT pg_advisory_unlock($1)', [migrationLockKey]);
  client.release();
  await pool.end();
}
