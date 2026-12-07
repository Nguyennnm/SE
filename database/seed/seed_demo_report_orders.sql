-- PA5 | DEMO | Đơn hàng mẫu cho báo cáo UC48–UC52 (dashboard, doanh thu, sản phẩm, trạng thái đơn).
-- Chạy SAU migration 009, 016 và seed_demo_accounts.sql. Chạy lại an toàn (order_code cố định, ON CONFLICT).
-- Đây là dữ liệu DEMO (is_demo = TRUE), không phải doanh số thật của Phong Vũ.
-- Lưu ý: đơn Hoàn tất/Đã xác nhận trong 30 ngày cũng được tính vào sắp xếp "Bán chạy (30 ngày)".
BEGIN;

WITH plan AS (
  SELECT g AS n,
    CASE WHEN g % 7 = 0 THEN 'cancelled'
         WHEN g % 7 = 3 THEN 'pending'
         WHEN g % 7 = 5 THEN 'confirmed'
         ELSE 'completed' END AS status,
    -- trải đều trong 45 ngày gần nhất
    NOW() - make_interval(days => (g * 37) % 45, hours => (g * 5) % 20 + 1) AS created_at
  FROM generate_series(1, 72) g
)
INSERT INTO orders (order_code, user_id, status, created_at, confirmed_at, is_demo)
SELECT 'DEMO-RPT-' || lpad(plan.n::text, 3, '0'),
  CASE WHEN plan.n % 4 = 0 THEN (SELECT id FROM users WHERE email = 'khachhang@techstore.vn') END,
  plan.status, plan.created_at,
  CASE WHEN plan.status IN ('confirmed', 'completed') THEN LEAST(plan.created_at + make_interval(hours => 1 + plan.n % 6), NOW()) END,
  TRUE
FROM plan
ON CONFLICT (order_code) DO NOTHING;

WITH picked AS (
  SELECT v.id AS variant_id, v.selling_price_vnd, ROW_NUMBER() OVER (ORDER BY p.id, v.id) AS rn
  FROM product_variants v JOIN products p ON p.id = v.product_id
  WHERE p.is_active AND v.is_active AND v.selling_price_vnd IS NOT NULL AND v.selling_price_vnd > 0
  ORDER BY p.id, v.id
  LIMIT 24
), lines AS (
  SELECT o.id AS order_id, substring(o.order_code from 10)::int AS n, k
  FROM orders o CROSS JOIN generate_series(0, 2) k
  WHERE o.order_code LIKE 'DEMO-RPT-%'
)
INSERT INTO order_items (order_id, variant_id, quantity, unit_price_vnd)
SELECT l.order_id, p.variant_id, 1 + (l.n + l.k) % 3, p.selling_price_vnd
FROM lines l
JOIN picked p ON p.rn = 1 + ((l.n * 5 + l.k * 7) % 24)
WHERE l.k < 1 + l.n % 3
ON CONFLICT (order_id, variant_id) DO NOTHING;

COMMIT;

SELECT status, COUNT(*) FROM orders WHERE order_code LIKE 'DEMO-RPT-%' GROUP BY status ORDER BY status;
