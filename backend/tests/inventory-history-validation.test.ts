import assert from 'node:assert/strict';
import { AppError } from '../src/middleware/errorHandler.js';
import { validateInventoryMovementFilters, validateInventoryMovementId } from '../src/modules/inventory/inventory.validation.js';

assert.deepEqual(
  validateInventoryMovementFilters({
    from: '2026-03-01', to: '2026-03-31', q: ' SKU-1 ', type: 'receipt', page: '2', pageSize: '30',
  }),
  { from: '2026-03-01', to: '2026-03-31', q: 'SKU-1', type: 'receipt', page: 2, pageSize: 30 }
);
assert.deepEqual(
  validateInventoryMovementFilters({}),
  { from: '', to: '', q: '', type: '', page: 1, pageSize: 20 }
);

for (const query of [
  { from: '2026-02-30' },
  { from: '2026-03-02', to: '2026-03-01' },
  { type: 'unknown' },
  { page: ['1', '2'] },
  { pageSize: '101' },
]) {
  assert.throws(
    () => validateInventoryMovementFilters(query),
    error => error instanceof AppError && error.statusCode === 400
  );
}

assert.equal(validateInventoryMovementId('123456'), '123456');
assert.throws(
  () => validateInventoryMovementId('0'),
  error => error instanceof AppError && error.code === 'INVALID_INVENTORY_MOVEMENT_ID'
);
assert.throws(
  () => validateInventoryMovementId('9223372036854775808'),
  error => error instanceof AppError && error.code === 'INVALID_INVENTORY_MOVEMENT_ID'
);

console.log('Inventory history validation: 10 checks passed.');
