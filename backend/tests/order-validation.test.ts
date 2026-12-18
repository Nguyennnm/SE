import assert from 'node:assert/strict';
import { AppError } from '../src/middleware/errorHandler.js';
import { validateCancellationReason, validateCheckoutInput } from '../src/modules/order/order.validation.js';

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

const checkoutInput = {
  requestKey: '0123456789abcdef',
  fullName: 'Nguyen Van A',
  phone: '0912345678',
  address: '1 Duong ABC',
  paymentMethod: 'cod',
  couponCode: null,
  confirmedItems: [
    { sku: 'SKU-1', quantity: 1, unitPrice: 100 },
    { sku: 'SKU-1', quantity: 2, unitPrice: 200 },
  ],
};
assert.throws(
  () => validateCheckoutInput(checkoutInput),
  error => error instanceof AppError && error.code === 'DUPLICATE_CONFIRMED_ITEM'
);
assert.equal(validateCheckoutInput({
  ...checkoutInput,
  confirmedItems: [{ sku: 'SKU-1', quantity: 1, unitPrice: 100 }],
}).confirmedItems.length, 1);
assert.equal(validateCheckoutInput({
  ...checkoutInput,
  paymentMethod: 'vnpay',
  confirmedItems: [{ sku: 'SKU-1', quantity: 1, unitPrice: 100 }],
}).paymentMethod, 'vnpay');

console.log('Order validation: 9 checks passed.');
