import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveCategoryCode } from '../src/modules/ai-advisor/agent/catalog.constraints.js';
import { mergeConstraints, type Intent } from '../src/modules/ai-advisor/agent/intent.router.js';

const categories = [
  { code: 'laptop', name: 'Laptop' },
  { code: 'phone', name: 'Điện thoại' },
  { code: 'camera', name: 'Máy ảnh' },
];

test('descriptive categories resolve to codes from the live category list', () => {
  assert.equal(resolveCategoryCode('laptop gaming', categories), 'laptop');
  assert.equal(resolveCategoryCode('máy tính xách tay cho văn phòng', categories), 'laptop');
  assert.equal(resolveCategoryCode('điện thoại chụp ảnh đẹp', categories), 'phone');
  assert.equal(resolveCategoryCode('máy ảnh cho người mới', categories), 'camera');
});

test('unknown or ambiguous category descriptions need clarification', () => {
  assert.equal(resolveCategoryCode('laptop hoặc điện thoại', categories), null);
  assert.equal(resolveCategoryCode('máy tính bảng', categories), null);
  assert.equal(resolveCategoryCode('laptopwatch', categories), null);
});

test('a narrower budget in the same category preserves previous specifications and preferences', () => {
  const initial: Intent = {
    intent: 'recommendation', category: 'laptop', minPrice: 20_000_000, maxPrice: 50_000_000, priceExclusive: false,
    minRamGb: 16, ramMode: 'exact', minStorageGb: 512, storageMode: 'exact', storageType: 'ssd',
    gpu: null, gpuMode: null, brands: [], inStock: null, purpose: 'gaming, học IT, ưu tiên pin lâu',
    referencedSkus: [], referencedModels: [], informationTypes: [], technicalQuery: null,
    requiresFreshExternalInfo: false, usePreviousContext: false, clearConstraints: [],
  };
  const previous = mergeConstraints(null, initial);
  const narrower = {
    ...initial, maxPrice: 30_000_000, minRamGb: null, minStorageGb: null, storageType: null, purpose: 'gaming',
  };
  const continued = mergeConstraints(previous, narrower);
  assert.equal(continued.maxPrice, 30_000_000);
  assert.equal(continued.minRamGb, 16);
  assert.equal(continued.minStorageGb, 512);
  assert.equal(continued.storageType, 'ssd');
  assert.equal(continued.purpose, previous.purpose);
  assert.equal(mergeConstraints(previous, { ...narrower, startsNewSearch: true }).minRamGb, null);
  assert.equal(mergeConstraints(previous, { ...narrower, clearConstraints: ['ram'] }).minRamGb, null);
});
