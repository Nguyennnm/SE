-- PA5 | UC01–UC08, UC44–UC45 | Tài khoản, phiên đăng nhập, RBAC và hồ sơ khách hàng.
-- Migration chỉ THÊM bảng/cột, không TRUNCATE, không xóa dữ liệu cũ. Chạy lại nhiều lần an toàn.
-- Chạy SAU 009_orders_best_selling.sql. Không phụ thuộc migration 010–015 của nhóm D/F.
BEGIN;

-- 1. Vai trò và quyền (UC07)
CREATE TABLE IF NOT EXISTS roles (
    code VARCHAR(40) PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{1,39}$'),
    name VARCHAR(80) NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,   -- vai trò hệ thống không được xóa
    is_staff BOOLEAN NOT NULL DEFAULT TRUE,     -- FALSE cho vai trò khách hàng
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_roles_name ON roles (lower(name));

CREATE TABLE IF NOT EXISTS permissions (
    code VARCHAR(60) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    group_name VARCHAR(60) NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_code VARCHAR(40) NOT NULL REFERENCES roles(code) ON UPDATE CASCADE ON DELETE CASCADE,
    permission_code VARCHAR(60) NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
    PRIMARY KEY (role_code, permission_code)
);

INSERT INTO roles (code, name, description, is_system, is_staff) VALUES
  ('customer',        'Khách hàng',          'Tài khoản tự đăng ký để mua sắm',            TRUE, FALSE),
  ('sales_staff',     'Nhân viên bán hàng',  'Bán hàng, tra cứu và cập nhật hồ sơ khách',  TRUE, TRUE),
  ('warehouse_staff', 'Nhân viên kho',       'Xem tồn, cảnh báo và đề xuất điều chỉnh kho', TRUE, TRUE),
  ('store_manager',   'Quản lý cửa hàng',    'Duyệt nghiệp vụ, xem báo cáo kinh doanh',    TRUE, TRUE),
  ('admin',           'Quản trị viên',       'Toàn quyền, quản lý tài khoản và phân quyền', TRUE, TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, name, group_name) VALUES
  ('customers:read',            'Tra cứu hồ sơ khách hàng',          'Khách hàng'),
  ('customers:write',           'Tạo/cập nhật hồ sơ khách hàng',     'Khách hàng'),
  ('reports:view',              'Xem dashboard và báo cáo',          'Báo cáo'),
  ('orders:manage',             'Xử lý đơn hàng',                    'Đơn hàng'),
  ('catalog:manage',            'Quản lý danh mục, thương hiệu, sản phẩm', 'Sản phẩm'),
  ('inventory:read',            'Xem tồn kho',                       'Kho'),
  ('inventory:history',         'Xem lịch sử biến động kho',         'Kho'),
  ('inventory:alerts:read',     'Xem cảnh báo sắp hết hàng',         'Kho'),
  ('inventory:alerts:manage',   'Cấu hình cảnh báo sắp hết hàng',    'Kho'),
  ('inventory:adjust:request',  'Đề xuất điều chỉnh tồn',            'Kho'),
  ('inventory:adjust:approve',  'Duyệt điều chỉnh tồn',              'Kho'),
  ('inventory:adjust:apply',    'Ghi sổ điều chỉnh tồn',             'Kho'),
  ('users:manage',              'Quản lý tài khoản nhân viên',       'Quản trị'),
  ('roles:manage',              'Quản lý vai trò và quyền',          'Quản trị')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_code, permission_code)
SELECT r, p FROM (VALUES
  ('sales_staff', 'customers:read'), ('sales_staff', 'customers:write'), ('sales_staff', 'orders:manage'),
  ('sales_staff', 'inventory:read'),
  ('warehouse_staff', 'inventory:read'), ('warehouse_staff', 'inventory:history'),
  ('warehouse_staff', 'inventory:alerts:read'), ('warehouse_staff', 'inventory:alerts:manage'),
  ('warehouse_staff', 'inventory:adjust:request'), ('warehouse_staff', 'inventory:adjust:apply'),
  ('store_manager', 'customers:read'), ('store_manager', 'customers:write'), ('store_manager', 'reports:view'),
  ('store_manager', 'orders:manage'), ('store_manager', 'catalog:manage'),
  ('store_manager', 'inventory:read'), ('store_manager', 'inventory:history'),
  ('store_manager', 'inventory:alerts:read'), ('store_manager', 'inventory:alerts:manage'),
  ('store_manager', 'inventory:adjust:approve')
) AS v(r, p)
ON CONFLICT DO NOTHING;
-- Quản trị viên có mọi quyền hiện có.
INSERT INTO role_permissions (role_code, permission_code)
SELECT 'admin', code FROM permissions ON CONFLICT DO NOTHING;

-- 2. Mở rộng bảng users có sẵn từ migration 002
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone VARCHAR(20),
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS role_code VARCHAR(40) NOT NULL DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_users_role' AND conrelid = 'users'::regclass) THEN
    ALTER TABLE users ADD CONSTRAINT fk_users_role
      FOREIGN KEY (role_code) REFERENCES roles(code) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END $$;

UPDATE users SET email = lower(btrim(email)) WHERE email <> lower(btrim(email));
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email_lower ON users (lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_phone ON users (phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_users_role ON users (role_code);

-- 3. Phiên đăng nhập: JWT mang mã phiên (sid); đăng xuất/khóa tài khoản sẽ thu hồi phiên (UC03, UC08)
CREATE TABLE IF NOT EXISTS auth_sessions (
    id UUID PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    user_agent VARCHAR(255)
);
CREATE INDEX IF NOT EXISTS ix_auth_sessions_user ON auth_sessions (user_id) WHERE revoked_at IS NULL;

-- 4. Mã đặt lại mật khẩu (UC05). Chỉ lưu hash của mã, không lưu mã gốc.
CREATE TABLE IF NOT EXISTS password_reset_codes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash CHAR(64) NOT NULL,
    purpose VARCHAR(20) NOT NULL DEFAULT 'reset' CHECK (purpose IN ('reset', 'staff_setup')),
    expires_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ix_password_reset_codes_user ON password_reset_codes (user_id, created_at DESC);

-- 5. Nhật ký thao tác quản trị (UC07, UC08: "ghi nhận thao tác")
CREATE TABLE IF NOT EXISTS account_audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    target_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(60) NOT NULL,
    detail JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Hồ sơ khách hàng (UC44, UC45). Khách đăng ký online có user_id; khách tại quầy có thể không có.
CREATE TABLE IF NOT EXISTS customers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_code VARCHAR(20) UNIQUE,
    user_id BIGINT UNIQUE REFERENCES users(id) ON DELETE SET NULL,
    full_name VARCHAR(150) NOT NULL CHECK (btrim(full_name) <> ''),
    email VARCHAR(255),
    phone VARCHAR(20),
    address TEXT,
    notes TEXT,
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_customers_email ON customers (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_customers_phone ON customers (phone) WHERE phone IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_customers_name ON customers (lower(full_name));

-- Mã khách hàng KH000001 tự sinh theo id.
CREATE OR REPLACE FUNCTION customers_set_code() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.customer_code IS NULL THEN
    NEW.customer_code := 'KH' || lpad(NEW.id::text, 6, '0');
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS customers_set_code ON customers;
CREATE TRIGGER customers_set_code BEFORE INSERT ON customers
  FOR EACH ROW EXECUTE FUNCTION customers_set_code();

-- Tài khoản khách hàng có sẵn (nếu có) được tạo hồ sơ tương ứng.
INSERT INTO customers (user_id, full_name, email, phone, address)
SELECT u.id, u.full_name, u.email, u.phone, u.address
FROM users u
WHERE u.role_code = 'customer'
  AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM customers c WHERE lower(c.email) = lower(u.email))
ON CONFLICT DO NOTHING;

-- Dữ liệu nội bộ chỉ đi qua backend (Supabase không mở cho truy cập ẩn danh).
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

COMMIT;
