-- PA5 | DEMO/KIỂM THỬ | Tài khoản mẫu cho từng vai trò. Chạy SAU migration 016.
-- Mật khẩu chung của mọi tài khoản demo: Demo@1234  (chỉ dùng để demo/kiểm thử, KHÔNG dùng cho hệ thống thật)
-- Chạy lại an toàn: tài khoản đã tồn tại thì giữ nguyên (không ghi đè mật khẩu đã đổi).
BEGIN;

INSERT INTO users (email, full_name, phone, password_hash, role_code, is_active, password_changed_at) VALUES
  ('admin@techstore.vn',     'Quản Trị Viên Demo',  '0900000001', 'scrypt$16384$8$1$8PgwXw1GfvTLe61GJ9fNGQ==$YdU/7Do5bNHT8WCTqwbs4xbsIiijcOU0bH7XsWOjGG+PkwMMZxHRL2sMCdcrcx0YH/Z3WjqnoxOQf2LhtvXRrg==', 'admin',           TRUE, NOW()),
  ('quanly@techstore.vn',    'Quản Lý Cửa Hàng',    '0900000002', 'scrypt$16384$8$1$8PgwXw1GfvTLe61GJ9fNGQ==$YdU/7Do5bNHT8WCTqwbs4xbsIiijcOU0bH7XsWOjGG+PkwMMZxHRL2sMCdcrcx0YH/Z3WjqnoxOQf2LhtvXRrg==', 'store_manager',   TRUE, NOW()),
  ('banhang@techstore.vn',   'Nhân Viên Bán Hàng',  '0900000003', 'scrypt$16384$8$1$8PgwXw1GfvTLe61GJ9fNGQ==$YdU/7Do5bNHT8WCTqwbs4xbsIiijcOU0bH7XsWOjGG+PkwMMZxHRL2sMCdcrcx0YH/Z3WjqnoxOQf2LhtvXRrg==', 'sales_staff',     TRUE, NOW()),
  ('kho@techstore.vn',       'Nhân Viên Kho',       '0900000004', 'scrypt$16384$8$1$8PgwXw1GfvTLe61GJ9fNGQ==$YdU/7Do5bNHT8WCTqwbs4xbsIiijcOU0bH7XsWOjGG+PkwMMZxHRL2sMCdcrcx0YH/Z3WjqnoxOQf2LhtvXRrg==', 'warehouse_staff', TRUE, NOW()),
  ('khachhang@techstore.vn', 'Nguyễn Văn Khách',    '0900000005', 'scrypt$16384$8$1$8PgwXw1GfvTLe61GJ9fNGQ==$YdU/7Do5bNHT8WCTqwbs4xbsIiijcOU0bH7XsWOjGG+PkwMMZxHRL2sMCdcrcx0YH/Z3WjqnoxOQf2LhtvXRrg==', 'customer',        TRUE, NOW()),
  ('khachbikhoa@techstore.vn','Trần Thị Bị Khóa',   '0900000006', 'scrypt$16384$8$1$8PgwXw1GfvTLe61GJ9fNGQ==$YdU/7Do5bNHT8WCTqwbs4xbsIiijcOU0bH7XsWOjGG+PkwMMZxHRL2sMCdcrcx0YH/Z3WjqnoxOQf2LhtvXRrg==', 'customer',        FALSE, NOW())
ON CONFLICT (email) DO NOTHING;

INSERT INTO customers (user_id, full_name, email, phone, address)
SELECT u.id, u.full_name, u.email, u.phone, '227 Nguyễn Văn Cừ, Quận 5, TP.HCM'
FROM users u
WHERE u.email IN ('khachhang@techstore.vn', 'khachbikhoa@techstore.vn')
  AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.user_id = u.id)
ON CONFLICT DO NOTHING;

-- Hồ sơ khách mua tại quầy (không có tài khoản online) — dùng cho UC44/UC45
INSERT INTO customers (full_name, email, phone, address, notes) VALUES
  ('Lê Minh Tuấn',   'tuan.le@example.com',  '0911111111', 'Thủ Đức, TP.HCM', 'Khách mua tại quầy'),
  ('Phạm Thu Hà',    NULL,                    '0922222222', 'Quận 1, TP.HCM',  'Ưa chuộng laptop văn phòng'),
  ('Võ Quốc Bảo',    'bao.vo@example.com',    NULL,         NULL,              NULL)
ON CONFLICT DO NOTHING;

COMMIT;

SELECT u.email, u.role_code, u.is_active FROM users u WHERE u.email LIKE '%@techstore.vn' ORDER BY u.id;
