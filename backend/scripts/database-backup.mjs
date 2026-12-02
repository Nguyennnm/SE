import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const backendDir = fileURLToPath(new URL('../', import.meta.url));
const repoDir = path.dirname(backendDir);
const identifier = (value) => '"' + value.replaceAll('"', '""') + '"';
const literal = (value) => "'" + value.replaceAll("'", "''") + "'";
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const saveJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });

function runDocker(args, { input, env = {}, allowFailure = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0 && !allowFailure) reject(new Error(stderr.trim() || `Docker exited with code ${code}.`));
      else resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code });
    });
    // A failed Docker process can close stdin before consuming the SQL input.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

function stateSql(tables) {
  const fingerprints = tables.map((name) => `
    SELECT ${literal(name)} AS name, COUNT(*)::text AS row_count,
      md5(COALESCE(string_agg(row_hash, '' ORDER BY row_hash COLLATE "C"), '')) AS row_digest
    FROM (SELECT md5(row_to_json(t)::text) AS row_hash FROM public.${identifier(name)} t) hashes
  `).join(' UNION ALL ');
  return `SELECT jsonb_build_object(
    'tables', (SELECT jsonb_agg(to_jsonb(t) ORDER BY name) FROM (${fingerprints}) t),
    'columns', (SELECT jsonb_agg(to_jsonb(t) ORDER BY table_name, ordinal_position) FROM (
      SELECT table_name, column_name, ordinal_position, udt_name, is_nullable,
        column_default, is_identity, identity_generation
      FROM information_schema.columns WHERE table_schema = 'public'
    ) t),
    'constraints', (SELECT jsonb_agg(to_jsonb(t) ORDER BY table_name, name) FROM (
      SELECT c.relname AS table_name, co.conname AS name, co.contype AS type,
        co.convalidated AS validated, pg_get_constraintdef(co.oid) AS definition
      FROM pg_constraint co JOIN pg_class c ON c.oid = co.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'
    ) t),
    'indexes', (SELECT jsonb_agg(to_jsonb(t) ORDER BY indexname) FROM (
      SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
    ) t),
    'views', (SELECT jsonb_agg(to_jsonb(t) ORDER BY name) FROM (
      SELECT c.relname AS name, pg_get_viewdef(c.oid, true) AS definition
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'v'
    ) t)
  ) AS state`;
}

function loadSource() {
  dotenv.config({ path: path.join(backendDir, '.env'), quiet: true });
  dotenv.config({ path: path.join(repoDir, '.env'), quiet: true });
  const env = process.env;
  const caFile = env.DB_SSL_CA_FILE ? path.resolve(backendDir, env.DB_SSL_CA_FILE) : null;
  return {
    host: env.DB_HOST || env.POSTGRES_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || env.HOST_POSTGRES_PORT || env.POSTGRES_PORT || 5434),
    user: env.DB_USER || env.POSTGRES_USER || 'ses_user',
    password: env.DB_PASSWORD || env.POSTGRES_PASSWORD || '',
    database: env.DB_NAME || env.POSTGRES_DB || 'smart_electronics_store',
    sslEnabled: env.DB_SSL === 'true',
    caFile,
  };
}

async function backup(outputDir) {
  const outputRoot = path.resolve(outputDir || path.join(homedir(), 'SE-backups'));
  const relative = path.relative(repoDir, outputRoot);
  assert(relative && (relative.startsWith('..' + path.sep) || path.isAbsolute(relative)),
    'Choose a backup directory outside the Git repository.');
  const source = loadSource();
  assert(!source.sslEnabled || source.caFile, 'Set DB_SSL_CA_FILE to the source CA file for verified SSL backup.');
  const ca = source.sslEnabled && source.caFile ? await readFile(source.caFile, 'utf8') : undefined;
  const client = new pg.Client({
    host: source.host, port: source.port, user: source.user,
    password: source.password, database: source.database,
    ssl: source.sslEnabled ? { rejectUnauthorized: true, ca } : false,
    connectionTimeoutMillis: 15000,
  });
  await runDocker(['version', '--format', '{{.Server.Version}}']);
  await client.connect();
  let bundle;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL timezone = 'UTC'");
    await client.query('SET LOCAL search_path = public, extensions');
    const snapshotAt = new Date().toISOString();
    const server = (await client.query("SELECT current_setting('server_version') AS version, current_setting('server_version_num')::integer AS number")).rows[0];
    const image = `postgres:${Math.floor(server.number / 10000)}-alpine`;
    const tables = (await client.query("SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','p') ORDER BY c.relname")).rows.map((row) => row.name);
    assert(tables.length > 0, 'The public schema has no application tables.');
    const extensions = (await client.query("SELECT e.extname AS name, e.extversion AS version, n.nspname AS schema FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE n.nspname = 'public' OR e.extname = 'unaccent' ORDER BY e.extname")).rows;
    assert(extensions.some((extension) => extension.name === 'unaccent'), 'Install migration 005_enable_unaccent.sql before backing up this application.');
    const state = (await client.query(stateSql(tables))).rows[0].state;
    const snapshot = (await client.query('SELECT pg_export_snapshot() AS id')).rows[0].id;
    bundle = path.join(outputRoot, `se36-public-${snapshotAt.replaceAll(/[-:.]/g, '')}-${randomUUID().slice(0, 8)}`);
    await mkdir(bundle, { recursive: true });
    const args = ['run', '--rm', '--volume', `${bundle}:/backup`, '--env', 'PGPASSWORD',
      '--env', `PGSSLMODE=${source.sslEnabled ? 'verify-full' : 'disable'}`];
    if (source.sslEnabled && source.caFile) {
      args.push('--volume', `${source.caFile}:/certs/source-ca.crt:ro`, '--env', 'PGSSLROOTCERT=/certs/source-ca.crt');
    }
    args.push(image, 'pg_dump', '--host', source.host, '--port', String(source.port),
      '--username', source.user, '--dbname', source.database, '--no-password',
      '--format=custom', '--schema=public', '--strict-names', '--no-owner', '--no-privileges',
      '--no-publications', '--no-subscriptions', `--snapshot=${snapshot}`, '--file=/backup/public.dump.partial');
    console.log(`Backing up public on PostgreSQL ${server.version} with ${image}...`);
    const dump = await runDocker(args, { env: { PGPASSWORD: source.password } });
    await client.query('COMMIT');
    await rename(path.join(bundle, 'public.dump.partial'), path.join(bundle, 'public.dump'));
    const extensionSql = extensions.map((extension) =>
      `CREATE SCHEMA IF NOT EXISTS ${identifier(extension.schema)};\nCREATE EXTENSION IF NOT EXISTS ${identifier(extension.name)} WITH SCHEMA ${identifier(extension.schema)} VERSION ${literal(extension.version)};`
    ).join('\n') + '\n';
    await writeFile(path.join(bundle, 'extensions.sql'), extensionSql, { flag: 'wx' });
    const dumpHash = sha256(await readFile(path.join(bundle, 'public.dump')));
    const manifest = {
      formatVersion: 1, task: 'SE-36', snapshotAt, completedAt: new Date().toISOString(),
      scope: 'public', excluded: ['Supabase auth/storage schemas', 'Storage files', 'roles and grants', 'project settings'],
      source: { host: source.host, port: source.port, database: source.database, serverVersion: server.version },
      image, dumpFile: 'public.dump', dumpSha256: dumpHash,
      extensionFile: 'extensions.sql', extensionSha256: sha256(extensionSql), extensions, state,
    };
    await writeFile(path.join(bundle, 'public.dump.sha256'), `${dumpHash}  public.dump\n`, { flag: 'wx' });
    await writeFile(path.join(bundle, 'backup.log'), dump.stderr + '\n', { flag: 'wx' });
    await saveJson(path.join(bundle, 'manifest.json'), manifest);
    console.log(`Backup saved: ${bundle}`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (bundle) console.error(`Incomplete backup directory (do not use as a verified backup): ${bundle}`);
    // Never include the source password in logs, even if a driver returns it.
    throw new Error(source.password ? error.message.replaceAll(source.password, '[redacted]') : error.message);
  } finally {
    await client.end();
  }
  return verify(path.join(bundle, 'manifest.json'));
}

async function verify(manifestFile) {
  assert(manifestFile, 'Usage: npm run db:verify-backup -- <absolute-path-to-manifest.json>');
  const manifestPath = path.resolve(manifestFile);
  const bundle = path.dirname(manifestPath);
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.equal(manifest.formatVersion, 1);
  assert.equal(manifest.scope, 'public');
  assert.match(manifest.image, /^postgres:\d+-alpine$/);
  assert.equal(manifest.dumpFile, 'public.dump');
  assert.equal(manifest.extensionFile, 'extensions.sql');
  assert.equal(sha256(await readFile(path.join(bundle, 'public.dump'))), manifest.dumpSha256, 'Backup SHA-256 mismatch.');
  const extensionSql = await readFile(path.join(bundle, 'extensions.sql'), 'utf8');
  assert.equal(sha256(extensionSql), manifest.extensionSha256, 'Extension SQL SHA-256 mismatch.');
  const container = `se36-restore-${randomUUID()}`;
  let created = false;
  let cleanup;
  const report = { task: 'SE-36', startedAt: new Date().toISOString(), dumpSha256: manifest.dumpSha256, image: manifest.image, verified: false };
  const psql = async (sql) => (await runDocker(['exec', '--interactive', container, 'psql',
    '--no-psqlrc', '--quiet', '--tuples-only', '--no-align', '--set', 'ON_ERROR_STOP=1',
    '--username', 'postgres', '--dbname', 'postgres'], { input: sql })).stdout;
  try {
    console.log('Restoring in an isolated temporary container (no published ports, no network)...');
    await runDocker(['run', '--detach', '--rm', '--name', container, '--network', 'none',
      '--tmpfs', '/var/lib/postgresql/data', '--volume', `${bundle}:/backup:ro`,
      '--env', 'POSTGRES_PASSWORD', '--env', 'PGDATA=/var/lib/postgresql/data/pgdata', manifest.image],
    { env: { POSTGRES_PASSWORD: randomUUID() } });
    created = true;
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      const result = await runDocker(['exec', container, 'pg_isready', '--host', '127.0.0.1', '--username', 'postgres'], { allowFailure: true });
      if (result.code === 0) { ready = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert(ready, 'Temporary PostgreSQL did not become ready.');
    await psql(extensionSql);
    const list = await runDocker(['exec', container, 'pg_restore', '--list', '/backup/public.dump']);
    // A new PostgreSQL database already has public. Keep its tables and all other TOC entries.
    const filtered = list.stdout.split(/\r?\n/).filter((line) =>
      !/^\d+;\s+\d+\s+\d+\s+SCHEMA\s+-\s+public(?:\s|$)/.test(line)
    ).join('\n') + '\n';
    await runDocker(['exec', '--interactive', container, 'sh', '-c', 'cat > /tmp/restore.list'], { input: filtered });
    const restore = await runDocker(['exec', container, 'pg_restore', '--username', 'postgres',
      '--dbname', 'postgres', '--no-owner', '--no-privileges', '--single-transaction',
      '--exit-on-error', '--use-list=/tmp/restore.list', '/backup/public.dump'], { allowFailure: true });
    await writeFile(path.join(bundle, 'restore.log'), restore.stderr + '\n');
    assert.equal(restore.code, 0, restore.stderr || 'pg_restore failed.');
    const tables = manifest.state.tables.map((table) => table.name);
    const restored = JSON.parse(await psql(`BEGIN; SET LOCAL timezone='UTC'; SET LOCAL search_path=public,extensions; ${stateSql(tables)}; ROLLBACK;`));
    assert.deepEqual(restored, manifest.state, 'Restored data or schema differs from the source snapshot.');
    const normalized = await psql("SET search_path=public,extensions; SELECT translate(unaccent(lower('Điện thoại')), 'đ', 'd');");
    assert.equal(normalized, 'dien thoai', 'Vietnamese accent removal failed after restore.');
    Object.assign(report, { verified: true, tables: restored.tables, checks: [
      'dump and extension SQL SHA-256', 'restore exited with code 0',
      'all public table counts and row digests match the same source snapshot',
      'columns, constraints, indexes and view definitions match', 'Vietnamese unaccent works',
    ] });
    console.log(`PASS: ${restored.tables.length} tables, row digests, schema and unaccent match.`);
  } catch (error) {
    report.error = error.message;
    throw error;
  } finally {
    if (created) {
      cleanup = await runDocker(['rm', '--force', container], { allowFailure: true });
      report.temporaryContainerRemoved = cleanup.code === 0;
      if (cleanup.code !== 0) console.error(`Remove the temporary container manually: docker rm --force ${container}`);
    }
    report.finishedAt = new Date().toISOString();
    const reportFile = `restore-check-${report.finishedAt.replaceAll(/[-:.]/g, '')}.json`;
    await saveJson(path.join(bundle, reportFile), report);
    console.log(`Restore report: ${path.join(bundle, reportFile)}`);
  }
  assert(report.temporaryContainerRemoved, 'Restore passed, but temporary container cleanup failed.');
  return report;
}

const [command, argument, extra] = process.argv.slice(2);
try {
  assert(!extra, 'Too many arguments. Quote directory/file paths that contain spaces.');
  if (command === 'backup') await backup(argument);
  else if (command === 'verify') await verify(argument);
  else if (command === '--help') console.log('backup [output-directory-outside-repo]\nverify <manifest.json>\nBackup reads backend/.env then root .env; verify uses only Docker and the backup bundle.');
  else throw new Error('Use npm run db:backup or npm run db:verify-backup -- <manifest.json>.');
} catch (error) {
  console.error(`[SE-36] ${error.message}`);
  process.exitCode = 1;
}
