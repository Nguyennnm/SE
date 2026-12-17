import assert from 'node:assert/strict';
import { calculatePromotionDiscount } from '../src/modules/promotions/promotion.service.js';

assert.equal(calculatePromotionDiscount({
  discount_type: 'fixed', discount_value: 500000, max_discount_vnd: null,
}, 5_000_000), 500_000);
assert.equal(calculatePromotionDiscount({
  discount_type: 'percent', discount_value: 20, max_discount_vnd: 300000,
}, 5_000_000), 300_000);
assert.equal(calculatePromotionDiscount({
  discount_type: 'percent', discount_value: 10, max_discount_vnd: null,
}, 5_000_000), 500_000);
assert.equal(calculatePromotionDiscount({
  discount_type: 'fixed', discount_value: 500000, max_discount_vnd: null,
}, 200_000), 200_000);

console.log('Promotion discount: 4 checks passed.');
