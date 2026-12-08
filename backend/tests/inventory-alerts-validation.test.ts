import assert from 'node:assert/strict';
import { AppError } from '../src/middleware/errorHandler.js';
import {
  validateAlertSku, validateInventoryAlertFilters, validateInventoryAlertId, validateMinimumAvailable,
} from '../src/modules/inventory/inventory-alerts.validation.js';

assert.deepEqual(validateInventoryAlertFilters({ q: ' SKU-2 ', page: '2', pageSize: '40' }), {
  q: 'SKU-2', page: 2, pageSize: 40,
});
assert.deepEqual(validateInventoryAlertFilters({}), { q: '', page: 1, pageSize: 20 });
assert.equal(validateMinimumAvailable(0), 0);
assert.equal(validateMinimumAvailable(10000), 10000);
assert.equal(validateAlertSku(' SKU-2 '), 'SKU-2');
assert.equal(validateInventoryAlertId('123'), '123');

for (const test of [
  () => validateInventoryAlertFilters({ q: ['item'] }),
  () => validateInventoryAlertFilters({ pageSize: '101' }),
  () => validateMinimumAvailable(-1),
  () => validateMinimumAvailable(1.5),
  () => validateMinimumAvailable('5'),
  () => validateAlertSku(''),
  () => validateInventoryAlertId('9223372036854775808'),
]) {
  assert.throws(test, error => error instanceof AppError && error.statusCode === 400);
}

console.log('Inventory alerts validation: 13 checks passed.');
