import assert from 'node:assert/strict';
import { AppError } from '../src/middleware/errorHandler.js';
import { validateCancellationReason } from '../src/modules/order/order.validation.js';

assert.equal(validateCancellationReason({ reason: '  Đặt nhầm sản phẩm  ' }), 'Đặt nhầm sản phẩm');
assert.equal(validateCancellationReason({ reason: 'x'.repeat(500) }), 'x'.repeat(500));

for (const body of [undefined, {}, { reason: '   ' }]) {
  assert.throws(
    () => validateCancellationReason(body),
    error => error instanceof AppError && error.code === 'CANCELLATION_REASON_REQUIRED'
  );
}
assert.throws(
  () => validateCancellationReason({ reason: 'x'.repeat(501) }),
  error => error instanceof AppError && error.code === 'CANCELLATION_REASON_TOO_LONG'
);

console.log('Order validation: 6 checks passed.');
