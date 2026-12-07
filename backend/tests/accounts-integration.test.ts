// Kiểm thử tích hợp PA5: UC01–UC08 (tài khoản, RBAC), UC19 (gộp giỏ), UC44–UC45 (khách hàng), UC48–UC52 (báo cáo).
// Cần PostgreSQL đã chạy migration 016 + seed_demo_accounts.sql. Chạy: npm run test:accounts
// Dữ liệu tạo ra trong lúc test (email *@example.test) được xóa ở cuối.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import app from '../src/app.js';
import { checkDatabaseConnection, pool } from '../src/config/database.js';

interface Envelope<T = any> { success: boolean; data: T; message?: string; error?: { code: string; message: string; field?: string; details?: any } }

const server = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
const run = randomUUID().slice(0, 8);
const DEMO_PASSWORD = 'Demo@1234';
let passed = 0;

async function api<T = any>(path: string, options: { method?: string; body?: unknown; token?: string; cart?: string } = {}) {
  const response = await fetch(base + path, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.cart ? { 'X-Cart-Token': options.cart } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: response.status, body: await response.json() as Envelope<T> };
}

async function login(email: string, password = DEMO_PASSWORD, cart?: string) {
  const result = await api('/auth/login', { method: 'POST', body: { email, password }, cart });
  assert.equal(result.status, 200, `login ${email}: ${JSON.stringify(result.body)}`);
  return result.body.data as { token: string; user: any; cartMerge: any };
}

async function check(name: string, test: () => Promise<void>) {
  await test();
  passed++;
  console.log(`PASS ${name}`);
}

try {
  assert.equal(await checkDatabaseConnection(), true, 'Cần kết nối PostgreSQL.');
  const email = `an-${run}@example.test`;
  const phone = `09${String(Date.now()).slice(-8)}`;
  let customerToken = '';

  // ---------- UC01 ----------
  await check('UC01 đăng ký thành công, vai trò Khách hàng', async () => {
    const r = await api('/auth/register', { method: 'POST', body: { fullName: 'Nguyễn Kiểm Thử', email, phone, password: 'Matkhau123', confirmPassword: 'Matkhau123' } });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.role, 'customer');
    assert.equal(r.body.data.email, email);
  });
  await check('UC01 A1 thiếu họ tên / sai email → 400 kèm tên trường', async () => {
    let r = await api('/auth/register', { method: 'POST', body: { fullName: '', email: `x-${run}@example.test`, phone: '0911000000', password: 'Matkhau123', confirmPassword: 'Matkhau123' } });
    assert.equal(r.status, 400); assert.equal(r.body.error?.field, 'fullName');
    r = await api('/auth/register', { method: 'POST', body: { fullName: 'Abc Def', email: 'sai-dinh-dang', phone: '0911000000', password: 'Matkhau123', confirmPassword: 'Matkhau123' } });
    assert.equal(r.status, 400); assert.equal(r.body.error?.field, 'email');
  });
  await check('UC01 A2 email/SĐT đã đăng ký → 409', async () => {
    let r = await api('/auth/register', { method: 'POST', body: { fullName: 'Người Khác', email: email.toUpperCase(), phone: '0911000001', password: 'Matkhau123', confirmPassword: 'Matkhau123' } });
    assert.equal(r.status, 409); assert.equal(r.body.error?.code, 'EMAIL_TAKEN');
    r = await api('/auth/register', { method: 'POST', body: { fullName: 'Người Khác', email: `y-${run}@example.test`, phone, password: 'Matkhau123', confirmPassword: 'Matkhau123' } });
    assert.equal(r.status, 409); assert.equal(r.body.error?.code, 'PHONE_TAKEN');
  });
  await check('UC01 A3 mật khẩu yếu / không khớp → 400', async () => {
    let r = await api('/auth/register', { method: 'POST', body: { fullName: 'Người Khác', email: `z-${run}@example.test`, phone: '0911000002', password: 'abc', confirmPassword: 'abc' } });
    assert.equal(r.body.error?.code, 'WEAK_PASSWORD');
    r = await api('/auth/register', { method: 'POST', body: { fullName: 'Người Khác', email: `z-${run}@example.test`, phone: '0911000002', password: 'Matkhau123', confirmPassword: 'Matkhau124' } });
    assert.equal(r.body.error?.code, 'PASSWORD_MISMATCH');
  });

  // ---------- UC02 ----------
  await check('UC02 đăng nhập đúng → có token và quyền', async () => {
    const data = await login(email, 'Matkhau123');
    customerToken = data.token;
    assert.ok(data.token.split('.').length === 3);
    assert.deepEqual(data.user.permissions, []);
  });
  await check('UC02 A2 sai mật khẩu và email không tồn tại → cùng thông báo chung', async () => {
    const a = await api('/auth/login', { method: 'POST', body: { email, password: 'SaiMatKhau1' } });
    const b = await api('/auth/login', { method: 'POST', body: { email: `khong-co-${run}@example.test`, password: 'SaiMatKhau1' } });
    assert.equal(a.status, 401); assert.equal(b.status, 401);
    assert.equal(a.body.error?.message, b.body.error?.message);
  });
  await check('UC02 A1 thiếu mật khẩu → 400', async () => {
    const r = await api('/auth/login', { method: 'POST', body: { email } });
    assert.equal(r.status, 400); assert.equal(r.body.error?.field, 'password');
  });
  await check('UC02 A3 tài khoản bị khóa → 403', async () => {
    const r = await api('/auth/login', { method: 'POST', body: { email: 'khachbikhoa@techstore.vn', password: DEMO_PASSWORD } });
    assert.equal(r.status, 403); assert.equal(r.body.error?.code, 'AUTH_ACCOUNT_LOCKED');
  });

  // ---------- UC04 ----------
  await check('UC04 xem và cập nhật hồ sơ (đồng bộ hồ sơ khách hàng)', async () => {
    const me = await api('/auth/me', { token: customerToken });
    assert.equal(me.body.data.email, email);
    const r = await api('/auth/me', { method: 'PATCH', token: customerToken, body: { fullName: 'Nguyễn Đã Sửa', email, phone, address: '1 Lê Lợi, Q1' } });
    assert.equal(r.status, 200); assert.equal(r.body.data.fullName, 'Nguyễn Đã Sửa');
    const c = await pool.query('SELECT full_name, address FROM customers WHERE lower(email) = $1', [email]);
    assert.equal(c.rows[0].full_name, 'Nguyễn Đã Sửa');
  });
  await check('UC04 A1/A2 SĐT sai định dạng → 400, SĐT trùng tài khoản khác → 409', async () => {
    let r = await api('/auth/me', { method: 'PATCH', token: customerToken, body: { fullName: 'Nguyễn Đã Sửa', email, phone: '12345' } });
    assert.equal(r.status, 400);
    r = await api('/auth/me', { method: 'PATCH', token: customerToken, body: { fullName: 'Nguyễn Đã Sửa', email, phone: '0900000001' } });
    assert.equal(r.status, 409);
  });

  // ---------- UC06 ----------
  await check('UC06 đổi mật khẩu: sai mật khẩu hiện tại → 400; đúng → thành công, phiên khác bị đăng xuất', async () => {
    const other = await login(email, 'Matkhau123');
    let r = await api('/auth/change-password', { method: 'POST', token: customerToken, body: { currentPassword: 'Sai12345', newPassword: 'MatkhauMoi1', confirmPassword: 'MatkhauMoi1' } });
    assert.equal(r.body.error?.code, 'WRONG_CURRENT_PASSWORD');
    r = await api('/auth/change-password', { method: 'POST', token: customerToken, body: { currentPassword: 'Matkhau123', newPassword: 'MatkhauMoi1', confirmPassword: 'MatkhauMoi2' } });
    assert.equal(r.body.error?.code, 'PASSWORD_MISMATCH');
    r = await api('/auth/change-password', { method: 'POST', token: customerToken, body: { currentPassword: 'Matkhau123', newPassword: 'MatkhauMoi1', confirmPassword: 'MatkhauMoi1' } });
    assert.equal(r.status, 200);
    assert.equal((await api('/auth/me', { token: other.token })).status, 401);
    assert.equal((await api('/auth/me', { token: customerToken })).status, 200);
    assert.equal((await api('/auth/login', { method: 'POST', body: { email, password: 'Matkhau123' } })).status, 401);
  });

  // ---------- UC03 ----------
  await check('UC03 đăng xuất → token cũ không dùng được', async () => {
    const r = await api('/auth/logout', { method: 'POST', token: customerToken });
    assert.equal(r.status, 200);
    assert.equal((await api('/auth/me', { token: customerToken })).status, 401);
    assert.equal((await api('/auth/logout', { method: 'POST', token: customerToken })).status, 401);
  });

  // ---------- UC05 ----------
  await check('UC05 quên mật khẩu: thông báo trung tính, mã sai bị từ chối, mã đúng đặt lại được', async () => {
    const exists = await api('/auth/forgot-password', { method: 'POST', body: { email } });
    const missing = await api('/auth/forgot-password', { method: 'POST', body: { email: `khong-co-${run}@example.test` } });
    assert.equal(exists.body.message, missing.body.message);
    const code = exists.body.data.demoMail.code as string;
    assert.match(code, /^\d{6}$/);
    const wrong = code === '000000' ? '111111' : '000000';
    let r = await api('/auth/reset-password', { method: 'POST', body: { email, code: wrong, newPassword: 'DatLai2026', confirmPassword: 'DatLai2026' } });
    assert.equal(r.body.error?.code, 'RESET_CODE_INVALID');
    r = await api('/auth/reset-password', { method: 'POST', body: { email, code, newPassword: 'ngan', confirmPassword: 'ngan' } });
    assert.equal(r.body.error?.code, 'WEAK_PASSWORD');
    r = await api('/auth/reset-password', { method: 'POST', body: { email, code, newPassword: 'DatLai2026', confirmPassword: 'DatLai2026' } });
    assert.equal(r.status, 200);
    r = await api('/auth/reset-password', { method: 'POST', body: { email, code, newPassword: 'DatLai2027', confirmPassword: 'DatLai2027' } });
    assert.equal(r.body.error?.code, 'RESET_CODE_INVALID', 'mã đã dùng không còn hiệu lực');
    customerToken = (await login(email, 'DatLai2026')).token;
  });

  // ---------- UC19: gộp giỏ khách ----------
  await check('UC19 đăng nhập gộp giỏ khách vào giỏ tài khoản, không vượt tồn', async () => {
    const sku = (await pool.query<{ sku: string; available: number }>(
      `SELECT v.sku, i.quantity_on_hand - i.quantity_reserved AS available FROM product_variants v
       JOIN products p ON p.id = v.product_id JOIN inventory_items i ON i.variant_id = v.id
       WHERE p.is_active AND v.is_active AND v.selling_price_vnd > 0 AND i.quantity_on_hand - i.quantity_reserved BETWEEN 2 AND 20
       ORDER BY v.id LIMIT 1`)).rows[0];
    await api('/cart/items', { method: 'POST', token: customerToken, body: { sku: sku.sku, quantity: sku.available - 1 } });
    const guest = randomUUID();
    let r = await api('/cart/items', { method: 'POST', cart: guest, body: { sku: sku.sku, quantity: 2 } });
    assert.equal(r.status, 201);
    const data = await login(email, 'DatLai2026', guest);
    assert.deepEqual(data.cartMerge.adjustedSkus, [sku.sku]);
    r = await api('/cart', { token: data.token, cart: guest });
    assert.equal(r.body.data.items.find((i: any) => i.sku === sku.sku).quantity, Number(sku.available));
    r = await api('/cart', { cart: guest });
    assert.equal(r.body.data.itemCount, 0, 'giỏ khách đã được làm trống');
  });

  // ---------- UC07 / UC08 ----------
  const admin = await login('admin@techstore.vn');
  const manager = await login('quanly@techstore.vn');
  const sales = await login('banhang@techstore.vn');
  const warehouse = await login('kho@techstore.vn');
  let roleCode = '';
  let staffId = 0;
  const staffEmail = `nv-${run}@example.test`;

  await check('UC07 A5 khách hàng / quản lý không vào được trang phân quyền → 403', async () => {
    assert.equal((await api('/admin/roles', { token: customerToken })).status, 403);
    assert.equal((await api('/admin/roles', { method: 'POST', token: manager.token, body: { name: 'X', permissions: [] } })).status, 403);
    assert.equal((await api('/admin/roles')).status, 401);
  });
  await check('UC07 tạo vai trò, tên trùng → 409, quyền không hợp lệ → 400', async () => {
    let r = await api('/admin/roles', { method: 'POST', token: admin.token, body: { name: `Thu ngân ${run}`, description: 'Ca tối', permissions: ['customers:read'] } });
    assert.equal(r.status, 201); roleCode = r.body.data.code;
    r = await api('/admin/roles', { method: 'POST', token: admin.token, body: { name: `THU NGÂN ${run}`, permissions: [] } });
    assert.equal(r.status, 409);
    r = await api('/admin/roles', { method: 'POST', token: admin.token, body: { name: `Khác ${run}`, permissions: ['khong:ton_tai'] } });
    assert.equal(r.status, 400); assert.equal(r.body.error?.code, 'INVALID_PERMISSION');
    r = await api(`/admin/roles/${roleCode}`, { method: 'PUT', token: admin.token, body: { name: `Thu ngân ${run}`, permissions: ['customers:read', 'customers:write'] } });
    assert.deepEqual(r.body.data.permissions, ['customers:read', 'customers:write']);
  });
  await check('UC08 cấp tài khoản nhân viên → mã thiết lập mật khẩu (mô phỏng email), đăng nhập được', async () => {
    let r = await api('/admin/users', { method: 'POST', token: admin.token, body: { fullName: 'Nhân Viên Mới', email: staffEmail, roleCode } });
    assert.equal(r.status, 201); staffId = r.body.data.user.id;
    const code = r.body.data.demoMail.code;
    r = await api('/admin/users', { method: 'POST', token: admin.token, body: { fullName: 'Trùng Email', email: staffEmail, roleCode } });
    assert.equal(r.status, 409);
    r = await api('/admin/users', { method: 'POST', token: admin.token, body: { fullName: 'Sai Vai Trò', email: `k-${run}@example.test`, roleCode: 'customer' } });
    assert.equal(r.body.error?.code, 'ROLE_NOT_STAFF');
    r = await api('/auth/reset-password', { method: 'POST', body: { email: staffEmail, code, newPassword: 'NhanVien1', confirmPassword: 'NhanVien1' } });
    assert.equal(r.status, 200);
    const staff = await login(staffEmail, 'NhanVien1');
    assert.deepEqual(staff.user.permissions, ['customers:read', 'customers:write']);
  });
  await check('UC07 A4 xóa vai trò đang dùng / vai trò hệ thống → 409', async () => {
    assert.equal((await api(`/admin/roles/${roleCode}`, { method: 'DELETE', token: admin.token })).body.error?.code, 'ROLE_IN_USE');
    assert.equal((await api('/admin/roles/sales_staff', { method: 'DELETE', token: admin.token })).body.error?.code, 'ROLE_PROTECTED');
  });
  await check('UC07 gán vai trò cho tài khoản; vai trò không tồn tại → lỗi', async () => {
    let r = await api(`/admin/users/${staffId}/role`, { method: 'PATCH', token: admin.token, body: { roleCode: 'sales_staff' } });
    assert.equal(r.body.data.role, 'sales_staff');
    r = await api(`/admin/users/${staffId}/role`, { method: 'PATCH', token: admin.token, body: { roleCode: 'khong_ton_tai' } });
    assert.equal(r.body.error?.code, 'ROLE_NOT_FOUND');
    assert.equal((await api(`/admin/roles/${roleCode}`, { method: 'DELETE', token: admin.token })).status, 200);
  });
  await check('UC08 A1 khóa tài khoản → thu hồi phiên, không đăng nhập được; A3 khóa lần 2 → 409; mở khóa', async () => {
    const staff = await login(staffEmail, 'NhanVien1');
    let r = await api(`/admin/users/${staffId}/status`, { method: 'PATCH', token: admin.token, body: { isActive: false } });
    assert.equal(r.status, 200); assert.equal(r.body.data.isActive, false);
    assert.equal((await api('/auth/me', { token: staff.token })).status, 401);
    assert.equal((await api('/auth/login', { method: 'POST', body: { email: staffEmail, password: 'NhanVien1' } })).status, 403);
    r = await api(`/admin/users/${staffId}/status`, { method: 'PATCH', token: admin.token, body: { isActive: false } });
    assert.equal(r.body.error?.code, 'STATUS_UNCHANGED');
    r = await api(`/admin/users/${admin.user.id}/status`, { method: 'PATCH', token: admin.token, body: { isActive: false } });
    assert.equal(r.body.error?.code, 'SELF_LOCK');
    r = await api(`/admin/users/${staffId}/status`, { method: 'PATCH', token: admin.token, body: { isActive: true } });
    assert.equal(r.body.data.isActive, true);
    r = await api(`/admin/users?q=${encodeURIComponent(staffEmail)}`, { token: admin.token });
    assert.equal(r.body.data.length, 1);
  });

  // ---------- UC44 / UC45 ----------
  let customerId = 0;
  await check('UC44 nhân viên bán hàng tạo hồ sơ khách; trùng SĐT → 409 kèm hồ sơ trùng', async () => {
    let r = await api('/customers', { method: 'POST', token: sales.token, body: { fullName: 'Khách Tại Quầy', phone: `08${String(Date.now()).slice(-8)}`, notes: run } });
    assert.equal(r.status, 201); customerId = r.body.data.id;
    assert.match(r.body.data.code, /^KH\d{6}$/);
    r = await api('/customers', { method: 'POST', token: sales.token, body: { fullName: 'Khách Trùng', phone: '0911111111' } });
    assert.equal(r.status, 409); assert.ok(r.body.error?.details?.duplicates?.length >= 1);
    r = await api('/customers', { method: 'POST', token: sales.token, body: { fullName: 'Thiếu Liên Hệ' } });
    assert.equal(r.status, 400);
    r = await api(`/customers/${customerId}`, { method: 'PUT', token: sales.token, body: { fullName: 'Khách Đã Sửa', phone: `08${String(Date.now()).slice(-8)}`, address: 'Q5' } });
    assert.equal(r.body.data.fullName, 'Khách Đã Sửa');
  });
  await check('UC44 A3 / UC45 A3 nhân viên kho không có quyền → 403', async () => {
    assert.equal((await api('/customers', { token: warehouse.token })).status, 403);
    assert.equal((await api('/customers', { method: 'POST', token: warehouse.token, body: { fullName: 'A B', phone: '0933333333' } })).status, 403);
  });
  await check('UC45 tìm theo tên/SĐT/mã và xem chi tiết kèm lịch sử đơn', async () => {
    let r = await api('/customers?q=khachhang@techstore.vn', { token: sales.token });
    assert.equal(r.body.data.length, 1);
    const id = r.body.data[0].id;
    r = await api(`/customers/${id}`, { token: sales.token });
    assert.ok(Array.isArray(r.body.data.orders));
    r = await api('/customers?q=khong-ton-tai-xyz', { token: sales.token });
    assert.equal(r.body.data.length, 0);
    r = await api('/customers?q=%25%25%25', { token: sales.token });
    assert.equal(r.status, 400);
  });

  // ---------- UC48 – UC52 ----------
  await check('UC48 dashboard: quản lý xem được; nhân viên bán hàng/khách → 403', async () => {
    const r = await api('/reports/dashboard', { token: manager.token });
    assert.equal(r.status, 200);
    assert.ok(typeof r.body.data.revenue === 'number');
    assert.equal(r.body.data.revenueByDay.length, 30);
    assert.equal((await api('/reports/dashboard', { token: sales.token })).status, 403);
    assert.equal((await api('/reports/dashboard', { token: customerToken })).status, 403);
  });
  await check('UC49 báo cáo doanh thu: chỉ đơn Hoàn tất; kỳ sai → 400', async () => {
    const r = await api('/reports/sales?groupBy=week', { token: manager.token });
    assert.equal(r.status, 200);
    const completed = await pool.query(
      `SELECT COALESCE(SUM(oi.quantity * oi.unit_price_vnd), 0)::float AS revenue FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.status = 'completed' AND o.confirmed_at >= ($1::date)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
         AND o.confirmed_at < ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'`, [r.body.data.period.from, r.body.data.period.to]);
    assert.equal(r.body.data.totals.revenue, completed.rows[0].revenue);
    assert.equal((await api('/reports/sales?from=2026-12-10&to=2026-12-01', { token: manager.token })).status, 400);
    assert.equal((await api('/reports/sales?from=2026-02-30', { token: manager.token })).status, 400);
  });
  await check('UC50 báo cáo doanh số sản phẩm có xếp hạng', async () => {
    const r = await api('/reports/products?limit=5', { token: manager.token });
    assert.equal(r.status, 200);
    assert.ok(r.body.data.rows.every((row: any, i: number) => row.rank === i + 1));
  });
  await check('UC51 báo cáo tồn kho, lọc mặt hàng dưới ngưỡng', async () => {
    const r = await api('/reports/inventory?level=low&threshold=3', { token: manager.token });
    assert.equal(r.status, 200);
    assert.ok(r.body.data.rows.every((row: any) => row.available <= row.threshold));
    assert.equal((await api('/reports/inventory?threshold=-1', { token: manager.token })).status, 400);
  });
  await check('UC52 báo cáo trạng thái đơn + danh sách theo trạng thái', async () => {
    const r = await api('/reports/order-status?status=cancelled', { token: admin.token });
    assert.equal(r.status, 200);
    assert.ok(r.body.data.orders.every((o: any) => o.status === 'cancelled'));
  });

  console.log(`\n${passed} kiểm thử PASS`);
} finally {
  await pool.query(`DELETE FROM customers WHERE notes = $1 OR lower(email) LIKE '%@example.test'`, [run]);
  await pool.query(`DELETE FROM shopping_carts WHERE user_id IN (SELECT id FROM users WHERE lower(email) LIKE '%-${run}@example.test')`);
  await pool.query(`DELETE FROM users WHERE lower(email) LIKE '%-${run}@example.test'`);
  await pool.query(`DELETE FROM roles WHERE code LIKE 'thu_ngan_${run}%'`);
  server.close();
  await pool.end();
}
