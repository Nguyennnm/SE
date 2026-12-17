import assert from 'node:assert/strict';
import { AppError } from '../src/middleware/errorHandler.js';
import {
  validateInventoryAdjustmentFilters, validateInventoryAdjustmentId, validateInventoryAdjustmentInput,
} from '../src/modules/inventory/inventory-adjustments.validation.js';

assert.deepEqual(
  validateInventoryAdjustmentInput({
    sku: ' SKU-1 ', quantityDelta: -3, reason: 'Sai lệch kiểm kê', evidenceBasis: 'Biên bản K-01',
  }),
  { sku: 'SKU-1', quantityDelta: -3, reason: 'Sai lệch kiểm kê', evidenceBasis: 'Biên bản K-01' }
);
assert.deepEqual(validateInventoryAdjustmentFilters({}), {
  q: '', status: 'all', page: 1, pageSize: 20,
});
assert.deepEqual(validateInventoryAdjustmentFilters({ q: 'SKU-1', status: 'approved', page: '2' }), {
  q: 'SKU-1', status: 'approved', page: 2, pageSize: 20,
});
assert.equal(validateInventoryAdjustmentId('123'), '123');

for (const test of [
  () => validateInventoryAdjustmentInput(undefined),
  () => validateInventoryAdjustmentInput({ sku: 'SKU-1', quantityDelta: 0, reason: 'Lý do', evidenceBasis: 'Biên bản' }),
  () => validateInventoryAdjustmentInput({ sku: 'SKU-1', quantityDelta: 1.5, reason: 'Lý do', evidenceBasis: 'Biên bản' }),
  () => validateInventoryAdjustmentInput({ sku: 'SKU-1', quantityDelta: 1, reason: '', evidenceBasis: 'Biên bản' }),
  () => validateInventoryAdjustmentInput({ sku: 'SKU-1', quantityDelta: 1, reason: 'Lý do', evidenceBasis: '' }),
  () => validateInventoryAdjustmentFilters({ q: ['SKU-1'] }),
  () => validateInventoryAdjustmentFilters({ status: 'rejected' }),
  () => validateInventoryAdjustmentFilters({ page: '1.2' }),
  () => validateInventoryAdjustmentId('9223372036854775808'),
]) {
  assert.throws(test, error => error instanceof AppError && error.statusCode === 400);
}

console.log('Inventory adjustment validation: 13 checks passed.');
