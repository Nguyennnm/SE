import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import express from 'express';
import pg from 'pg';
import dotenv from 'dotenv';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createInventoryRouter, type InventoryPermission } from '../src/modules/inventory/inventory.routes.js';

// Use only a freshly installed, disposable database in the local Docker instance.
const database = process.env.WAREHOUSE_TEST_DB ?? '';
assert.match(database, /^ses_warehouse_verify_[0-9]+$/);
const local = dotenv.parse(readFileSync(new URL('../../.env', import.meta.url)));
const pool = new pg.Pool({ host: '127.0.0.1', port: Number(local.HOST_POSTGRES_PORT || 5434),
  user: local.POSTGRES_USER, password: local.POSTGRES_PASSWORD, database, connectionTimeoutMillis: 5000 });
const roles: Record<string, InventoryPermission[]> = {
  clerk: ['inventory:adjust:request', 'inventory:adjust:apply'],
  manager: ['inventory:adjust:approve'],
  viewer: ['inventory:read'],
};
const app = express();
app.use('/api/inventory', createInventoryRouter(pool, req => {
  const role = req.get('x-test-role');
  return role && Object.hasOwn(roles, role) ? { id: role, name: role, permissions: roles[role] } : null;
}));
app.use(errorHandler);
const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const path = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/inventory`;
const send = async (endpoint: string, role?: string, body?: unknown, method = 'POST') => {
  const response = await fetch(path + endpoint, { method,
    headers: { ...(role ? { 'x-test-role': role } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const readStock = async (id: string) => (await pool.query<{
  quantity_on_hand: number; quantity_reserved: number; version: string;
}>('SELECT quantity_on_hand,quantity_reserved,on_hand_version::text AS version FROM inventory_items WHERE variant_id=$1', [id])).rows[0];

try {
  const found = await pool.query<{ id: string }>('SELECT variant_id::text AS id FROM inventory_items ORDER BY variant_id LIMIT 1');
  const id = found.rows[0].id;
  await pool.query('UPDATE inventory_items SET quantity_on_hand=12,quantity_reserved=3 WHERE variant_id=$1', [id]);
  const stock = await readStock(id);
  const input = { variant_id: id, expected_on_hand: 12, expected_on_hand_version: stock.version,
    counted_on_hand: 8, request_key: randomUUID(), reason: 'Verified quantity in test fixture' };
  assert.equal((await send('/adjustments', undefined, input)).status, 401);
  assert.equal((await send('/adjustments', 'viewer', input)).status, 403);
  assert.equal((await send('/adjustments', 'clerk', { ...input, reason: ' ' })).status, 400);
  assert.equal((await send('/adjustments', 'clerk', { ...input, counted_on_hand: 2 })).body.error.code, 'INVENTORY_BELOW_RESERVED');
  const submitted = await Promise.all(Array.from({ length: 2 }, () => send('/adjustments', 'clerk', input)));
  assert.deepEqual(submitted.map(result => result.status).sort(), [200, 201]);
  const request = submitted[0].body.data;
  assert.equal(submitted[1].body.data.id, request.id);
  assert.equal(request.status, 'pending');
  assert.equal((await send('/adjustments', 'clerk', { ...input, counted_on_hand: 7 })).body.error.code, 'INVENTORY_REQUEST_KEY_REUSED');
  const endpoint = '/adjustments/' + request.id;
  assert.equal((await send(endpoint + '/apply', 'clerk')).body.error.code, 'INVENTORY_APPROVAL_REQUIRED');
  assert.equal((await send(endpoint + '/approve', 'clerk')).status, 403);
  assert.equal((await send(endpoint + '/approve', 'manager')).body.data.status, 'approved');
  assert.deepEqual(await readStock(id), stock);

  await pool.query('UPDATE inventory_items SET quantity_reserved=9 WHERE variant_id=$1', [id]);
  assert.equal((await send(endpoint + '/apply', 'clerk')).body.error.code, 'INVENTORY_BELOW_RESERVED');
  assert.equal((await readStock(id)).quantity_on_hand, 12);
  await pool.query('UPDATE inventory_items SET quantity_reserved=3 WHERE variant_id=$1', [id]);

  // Force the audit insert to fail and confirm the stock update rolls back as well.
  const duplicate = await pool.query<{ id: string }>(`INSERT INTO inventory_movements
    (variant_id,movement_type,on_hand_before,on_hand_after,reserved_before,reserved_after,actor_id,actor_name,source_type,source_id)
    VALUES ($1,'adjustment',12,8,3,3,'fixture','Fixture','stock_adjustment',$2) RETURNING id::text`, [id, request.id]);
  assert.equal((await send(endpoint + '/apply', 'clerk')).status, 500);
  assert.deepEqual(await readStock(id), stock);
  assert.equal((await send(endpoint, 'clerk', undefined, 'GET')).body.data.status, 'approved');
  await pool.query('DELETE FROM inventory_movements WHERE id=$1', [duplicate.rows[0].id]);

  const applications = await Promise.all(Array.from({ length: 3 }, () => send(endpoint + '/apply', 'clerk')));
  assert(applications.every(result => result.status === 200 && result.body.data.status === 'applied'));
  assert.deepEqual(await readStock(id), { quantity_on_hand: 8, quantity_reserved: 3, version: String(BigInt(stock.version) + 1n) });
  const audit = await pool.query(`SELECT on_hand_before,on_hand_after,reserved_before,reserved_after,actor_id,reason
    FROM inventory_movements WHERE source_type='stock_adjustment' AND source_id=$1`, [request.id]);
  assert.deepEqual(audit.rows, [{ on_hand_before: 12, on_hand_after: 8, reserved_before: 3, reserved_after: 3,
    actor_id: 'clerk', reason: input.reason }]);

  const baseline = await readStock(id);
  const second = await send('/adjustments', 'clerk', { ...input, request_key: randomUUID(), expected_on_hand: 8,
    expected_on_hand_version: baseline.version, counted_on_hand: 7 });
  assert.equal(second.status, 201);
  const later = '/adjustments/' + second.body.data.id;
  await send(later + '/approve', 'manager');
  await pool.query('UPDATE inventory_items SET quantity_on_hand=10 WHERE variant_id=$1', [id]);
  await pool.query('UPDATE inventory_items SET quantity_on_hand=8 WHERE variant_id=$1', [id]);
  assert.equal((await send(later + '/apply', 'clerk')).body.error.code, 'INVENTORY_CHANGED');
  console.log('PASS UC39 authorization, approval, reserved limits, transaction rollback, concurrent replay and stale counts.');
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pool.end();
}
