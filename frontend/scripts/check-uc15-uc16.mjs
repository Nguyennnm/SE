import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import React, { act } from 'react';

// In-memory DOM tests for Task A (UC16 description/images/branding, detail search) and Task B (UC15 navigation/pagination).
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:5173',
  pretendToBeVisual: true,
});
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'Event',
  'MouseEvent',
  'KeyboardEvent',
  'FocusEvent',
  'localStorage',
  'sessionStorage',
]) {
  Object.defineProperty(globalThis, key, {
    value: key === 'window' ? dom.window : key === 'document' ? dom.window.document : dom.window[key],
    configurable: true,
    writable: true,
  });
}
Object.defineProperty(dom.window, 'crypto', { value: globalThis.crypto, configurable: true });
dom.window.scrollTo = () => {};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import('react-dom/client');
const vite = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  server: { middlewareMode: true },
  appType: 'custom',
});
const originalFetch = globalThis.fetch;
const root = createRoot(document.querySelector('#root'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const wait = async (ms) => {
  await act(async () => {
    await sleep(ms);
  });
};
async function until(predicate, message = 'Timed out waiting for component state.') {
  for (let i = 0; i < 80; i++) {
    if (predicate()) return;
    await wait(25);
  }
  assert(predicate(), message);
}
async function typeQuery(value) {
  await act(async () => {
    const input = document.querySelector('input[role=combobox]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const SAMPLE_RAW_DESC = [
  'Laptop Asus',
  'Vivobook 14 X1404VA mang đến giải pháp làm việc hiệu quả.',
  'I. Đặc điểm nổi bật',
  'Hiệu năng ấn tượng:',
  'Chip Intel Core 7 150U xử lý mượt mà các tác vụ văn phòng.',
  'II. Đánh giá chi tiết',
  '1. Hiệu suất tối ưu cho công việc',
  'Máy được trang bị CPU mạnh mẽ cho dòng',
  'laptop văn phòng',
  ', đáp ứng đa nhiệm ổn định.',
  'Hiệu năng mạnh mẽ của Laptop Asus Vivobook 14',
  'RAM 16GB DDR5 giúp chuyển đổi ứng dụng nhanh chóng.',
  '2. Thiết kế mỏng nhẹ 1.4 kg',
  'Vỏ máy tinh tế, dễ dàng mang theo hằng ngày.',
  'Thiết kế mỏng nhẹ và di động của sản phẩm',
  'III. Mua Laptop Asus Vivobook 14 tại Phong Vũ | Giá tốt, chính hãng',
  'Quý khách có thể tham khảo và mua sản phẩm tại cửa hàng',
  'Phong Vũ',
  'trên toàn quốc hoặc truy cập phongvu.vn.',
].join('\n');

const sampleProducts = [
  {
    id: 1,
    name: 'Asus Vivobook 14',
    brand: 'ASUS',
    category: 'Laptop',
    category_code: 'laptop',
    price: 18990000,
    stock: 5,
    rating: null,
    review_count: null,
    image_url: 'https://img.test/v1-1.jpg',
    variants: [
      {
        id: 101,
        sku: 'PV-100001',
        variant_name: 'Laptop Asus Vivobook 14 16GB/512GB',
        ram_gb: 16,
        storage_gb: 512,
        selling_price_vnd: 18990000,
        stock: 5,
        specifications: { color: 'Bạc', cpu_chipset: 'Core 7 150U' },
        short_description: 'Bản tóm tắt cấu hình tại Phong Vũ.',
        source_description_text: SAMPLE_RAW_DESC,
      },
    ],
    // Cố tình xáo trộn display_order để kiểm tra frontend sắp đúng thứ tự 1 -> 2 -> 3
    images: [
      { variant_id: 101, image_url: 'https://img.test/v1-2.jpg', display_order: 2 },
      { variant_id: 101, image_url: 'https://img.test/v1-1.jpg', display_order: 1 },
      { variant_id: 101, image_url: 'https://img.test/v1-3.jpg', display_order: 3 },
    ],
  },
  {
    id: 2,
    name: 'iPhone 16 Pro',
    brand: 'Apple',
    category: 'Điện thoại',
    category_code: 'phone',
    price: 28990000,
    stock: 8,
    rating: null,
    review_count: null,
    image_url: 'https://img.test/v2-1.jpg',
    variants: [
      {
        id: 201,
        sku: 'PV-200001',
        variant_name: 'iPhone 16 Pro 256GB Titan',
        ram_gb: 8,
        storage_gb: 256,
        selling_price_vnd: 28990000,
        stock: 8,
        specifications: { color: 'Titan' },
        short_description: 'Mô tả ngắn gọn tại Phong Vũ.',
        source_description_text: null,
      },
    ],
    images: [
      { variant_id: 201, image_url: 'https://img.test/v2-1.jpg', display_order: 1 },
      { variant_id: 201, image_url: 'https://img.test/v2-2.jpg', display_order: 2 },
    ],
  },
];

const jsonRes = (body) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

try {
  const { buildDescriptionBlocks, sanitizeDescriptionText } = await vite.ssrLoadModule(
    '/src/utils/productDescription.ts'
  );
  const { default: App } = await vite.ssrLoadModule('/src/App.tsx');

  // 1. Unit check: sanitize + ordered description images + zero Phong Vu mentions
  const sanitized = sanitizeDescriptionText(SAMPLE_RAW_DESC);
  assert(!/phong\s*v[uũ]|phongvu/i.test(sanitized), 'Không còn chữ Phong Vũ sau khi chuẩn hóa mô tả');
  assert(sanitized.includes('TechStore'), 'Đã chuyển thương hiệu sang TechStore');
  assert(sanitized.includes('laptop văn phòng, đáp ứng'), 'Ghép mượt dấu phẩy bị ngắt dòng');
  assert(sanitized.includes('cửa hàng TechStore trên toàn quốc'), 'Ghép mượt tên thương hiệu trong câu');

  const blocks = buildDescriptionBlocks(
    SAMPLE_RAW_DESC,
    ['https://img.test/v1-1.jpg', 'https://img.test/v1-2.jpg', 'https://img.test/v1-3.jpg'],
    'Asus Vivobook 14'
  );
  const imageBlocks = blocks.filter((b) => b.type === 'image');
  assert.equal(imageBlocks.length, 2, 'Chèn đúng 2 ảnh ứng với 2 chú thích theo thứ tự');
  assert.deepEqual(
    imageBlocks.map((b) => [b.order, b.src]),
    [
      [1, 'https://img.test/v1-1.jpg'],
      [2, 'https://img.test/v1-2.jpg'],
    ]
  );
  assert(imageBlocks[0].caption.includes('Hiệu năng mạnh mẽ'));
  assert(imageBlocks[1].caption.includes('Thiết kế mỏng nhẹ'));

  const shortBlocks = buildDescriptionBlocks(
    'Mô tả ngắn tại Phong Vũ.',
    ['https://img.test/v2-1.jpg', 'https://img.test/v2-2.jpg'],
    'iPhone 16 Pro'
  );
  assert.deepEqual(
    shortBlocks.filter((b) => b.type === 'image').map((b) => b.src),
    ['https://img.test/v2-1.jpg', 'https://img.test/v2-2.jpg']
  );
  console.log('PASS unit: description sanitization (no Phong Vu), broken-line merge, and ordered inline/gallery images.');

  // 2. Full App DOM checks (UC15 + Task A1 + Task A2)
  const searchCalls = [];
  const cartWrites = [];
  globalThis.fetch = async (url, options) => {
    const u = new URL(String(url));
    const path = u.pathname;
    if (path.endsWith('/health')) return jsonRes({ dataSource: 'postgresql' });
    if (path.endsWith('/categories')) {
      return jsonRes({
        success: true,
        data: [
          { code: 'laptop', name: 'Laptop' },
          { code: 'phone', name: 'Điện thoại' },
        ],
      });
    }
    if (path.endsWith('/price-range')) return jsonRes({ success: true, data: { min: 0, max: 50000000 } });
    if (path.endsWith('/brands')) return jsonRes({ success: true, data: ['ASUS', 'Apple'] });
    if (path.endsWith('/filters')) return jsonRes({ success: true, data: [] });
    if (path.endsWith('/cart')) return jsonRes({ success: true, data: { itemCount: 0, items: [] } });
    if (path.endsWith('/cart/items') && options?.method === 'POST') {
      cartWrites.push(JSON.parse(options.body));
      return jsonRes({ success: true, data: { itemCount: 1, items: [] } });
    }
    if (path.endsWith('/promotions')) return jsonRes({ success: true, data: [{ code: 'HOME10', title: 'Home offer', description: '',
      startsAt: '2026-12-01T00:00:00Z', endsAt: '2027-01-01T00:00:00Z', minimumSubtotal: 1000000,
      discountType: 'percent', discountValue: 10, maxDiscount: 200000, remainingUses: null, perUserLimit: null }] });
    if (path.endsWith('/products/suggestions')) {
      const q = (u.searchParams.get('q') || '').toLowerCase();
      const matched = sampleProducts.filter((p) => p.name.toLowerCase().includes(q));
      return jsonRes({ success: true, data: matched });
    }
    if (path.endsWith('/products/search')) {
      const q = (u.searchParams.get('q') || '').toLowerCase();
      const category = u.searchParams.get('category') || '';
      const page = Number(u.searchParams.get('page') || 1);
      searchCalls.push({ q, category, page, ids: u.searchParams.get('ids') });
      const matched = sampleProducts.filter(
        (p) =>
          (!q || p.name.toLowerCase().includes(q)) &&
          (!category || p.category_code === category || p.category === category)
      );
      return jsonRes({
        success: true,
        data: matched,
        pagination: { page, pageSize: 6, total: 12, totalPages: 2 },
      });
    }
    const detailMatch = path.match(/\/products\/(\d+)$/);
    if (detailMatch) {
      const found = sampleProducts.find((p) => String(p.id) === detailMatch[1]);
      return jsonRes({ success: true, data: found });
    }
    return jsonRes({ success: true, data: [] });
  };

  await act(async () => root.render(React.createElement(App)));
  await until(() => document.querySelector('.home-page .product') && document.querySelector('.home-offer code')?.textContent === 'HOME10', 'Homepage loads products and active promotions');
  assert(document.querySelector('.home-hero img').getAttribute('src').includes('campaign-blue.webp'));
  await act(async () => document.querySelector('button[aria-label="Banner tiếp theo"]').click());
  assert(document.querySelector('.home-hero img').getAttribute('src').includes('campaign-mobile.webp'));
  await act(async () => document.querySelector('button[aria-label="Banner trước"]').click());
  await act(async () => document.querySelector('.home-add-cart').click());
  await until(() => cartWrites.length === 1 && document.querySelector('.cart-nav-button b').textContent === '1');
  assert.deepEqual(cartWrites[0], { sku: 'PV-100001', quantity: 1 });
  const homePhone = [...document.querySelectorAll('.home-categories > button')].find(button => button.textContent.trim() === 'Điện thoại');
  await act(async () => homePhone.click());
  await until(() => document.querySelector('.product-results') && searchCalls.at(-1).category === 'phone');
  assert.equal(window.location.hash, '#/tim-kiem');
  await act(async () => document.querySelector('.logo').click());
  await until(() => document.querySelector('.home-page'));
  searchCalls.length = 0;
  await act(async () => document.querySelector('.home-hero button').click());
  await until(() => document.querySelectorAll('.product').length === 2, 'Initial UC15 list should load all products');
  assert.equal(searchCalls[0].q, '', 'UC15 mặc định mở danh sách đầy đủ, không tự lọc từ khóa laptop');
  assert(!/phong\s*v[uũ]/i.test(document.body.textContent || ''), 'Header/danh sách không chứa chữ Phong Vũ');
  console.log('PASS homepage: product shelves, active promotion, add SKU to cart, category navigation and browse catalog.');

  // Pagination check (UC15)
  const page2Btn = document.querySelector('button[aria-label="Trang 2"]');
  assert(page2Btn, 'Hiển thị nút phân trang Trang 2');
  await act(async () => page2Btn.click());
  await until(() => searchCalls.some((c) => c.page === 2), 'Chuyển sang trang 2 gửi page=2');

  // Open detail page (UC16) and verify description images in display_order & no Phong Vu
  await act(async () => document.querySelector('.product h3 button').click());
  await until(() => document.querySelector('.pdp .pdp-desc-figure'), 'Trang chi tiết hiển thị ảnh trong mô tả');
  const figures = [...document.querySelectorAll('.pdp-desc-figure')];
  assert.deepEqual(
    figures.map((f) => [f.getAttribute('data-image-order'), f.querySelector('img')?.getAttribute('src')]),
    [
      ['1', 'https://img.test/v1-1.jpg'],
      ['2', 'https://img.test/v1-2.jpg'],
    ],
    'Ảnh trong mô tả phải đúng thứ tự display_order (1 -> 2)'
  );
  assert(!/phong\s*v[uũ]|phongvu/i.test(document.body.textContent || ''), 'Trang chi tiết không còn chữ Phong Vũ');
  console.log('PASS UC16 detail page: ordered images in description and zero Phong Vu text.');

  // Task A2: Search directly from detail page -> exits detail page and displays results
  await typeQuery('iPhone');
  await act(async () =>
    document.querySelector('form[role=search]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  );
  await until(() => !document.querySelector('.pdp') && document.querySelector('.product-results'), 'Tìm kiếm từ trang chi tiết phải thoát trang chi tiết và hiện kết quả');
  assert.equal(searchCalls.at(-1).q, 'iphone');
  assert.equal(window.location.hash, '#/tim-kiem', 'Tìm kiếm điều hướng đến trang danh sách sản phẩm');

  // Open detail page again -> pick a suggestion from autocomplete -> navigates straight to suggested product detail
  await act(async () => document.querySelector('.product h3 button').click());
  await until(() => document.querySelector('.pdp'));
  await typeQuery('Asus');
  await wait(320);
  const suggestion = document.querySelector('[role=option]');
  assert(suggestion, 'Gợi ý tìm kiếm hiển thị khi đang ở trang chi tiết');
  await act(async () => suggestion.click());
  await until(() => window.location.hash.includes('#/san-pham/1'), 'Chọn gợi ý khi ở trang chi tiết điều hướng sang sản phẩm được chọn');
  console.log('PASS Task A2: searching and picking autocomplete suggestions from detail page.');

  // UC15 Navigation from detail page: Category nav & Saved button exit detail cleanly
  const phoneNav = [...document.querySelectorAll('nav.category-nav button')].find(
    (b) => b.textContent.trim() === 'Điện thoại'
  );
  await act(async () => phoneNav.click());
  await until(() => !document.querySelector('.pdp') && searchCalls.at(-1).category === 'phone', 'Bấm danh mục khi đang ở trang chi tiết phải quay về danh sách theo danh mục');

  // Open detail then click "Đã lưu"
  await act(async () => document.querySelector('.product h3 button').click());
  await until(() => document.querySelector('.pdp'));
  await act(async () => document.querySelector('.saved-button').click());
  await until(() => !document.querySelector('.pdp') && document.querySelector('#results-title')?.textContent.includes('Sản phẩm đã lưu'), 'Bấm Đã lưu từ trang chi tiết phải chuyển sang danh sách đã lưu');
  console.log('PASS UC15 navigation: initial catalog, pagination, category nav and saved view from detail page.');
} finally {
  await act(async () => root.unmount());
  globalThis.fetch = originalFetch;
  await vite.close();
  dom.window.close();
}
