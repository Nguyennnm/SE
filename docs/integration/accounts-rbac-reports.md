# PA5 — Tài khoản, phân quyền, khách hàng, báo cáo (An)

UC01–UC08, UC19 (gộp giỏ), UC44–UC45, UC48–UC52.

## 1. Cập nhật database (làm 1 lần, theo thứ tự)

| File | Bắt buộc? | Nội dung |
| --- | --- | --- |
| `database/migrations/016_accounts_rbac_customers.sql` | Có | roles, permissions, role_permissions, auth_sessions, password_reset_codes, account_audit_logs, customers; thêm cột cho `users` |
| `database/seed/seed_demo_accounts.sql` | Nên chạy | 6 tài khoản demo + 3 hồ sơ khách tại quầy |
| `database/seed/seed_demo_report_orders.sql` | Tùy chọn | 72 đơn demo (`DEMO-RPT-xxx`) để dashboard/báo cáo có số liệu |

Chạy từ thư mục `backend` (dùng đúng kết nối trong `backend/.env`, kể cả Supabase):

```powershell
npm run db:apply -- ../database/migrations/016_accounts_rbac_customers.sql
npm run db:apply -- ../database/seed/seed_demo_accounts.sql
npm run db:apply -- ../database/seed/seed_demo_report_orders.sql
```

Các file chỉ THÊM dữ liệu, không TRUNCATE, chạy lại nhiều lần vẫn an toàn. Không phụ thuộc migration 010–015 (nhóm D/F).

Tài khoản demo (mật khẩu chung `Demo@1234`):

| Email | Vai trò |
| --- | --- |
| admin@techstore.vn | Quản trị viên (toàn quyền) |
| quanly@techstore.vn | Quản lý cửa hàng (báo cáo, khách hàng, duyệt kho, catalog) |
| banhang@techstore.vn | Nhân viên bán hàng (khách hàng, đơn hàng) |
| kho@techstore.vn | Nhân viên kho |
| khachhang@techstore.vn | Khách hàng |
| khachbikhoa@techstore.vn | Khách hàng **đã bị khóa** (để test UC02 A3) |

`.env` của backend nên thêm `JWT_SECRET=<chuỗi ngẫu nhiên dài>` (thiếu thì backend tự sinh khóa dev).

## 2. Dùng đăng nhập trong module của bạn

Frontend: `apiClient` **tự gắn** `Authorization: Bearer <token>` khi người dùng đã đăng nhập. Không cần sửa gì.

Backend:

```ts
import { requireAuth, optionalAuth } from '../../middleware/authMiddleware.js';
import { requirePermission } from '../../middleware/roleGuard.js';

router.use(requireAuth);                                   // bắt buộc đăng nhập → req.auth
router.post('/', requirePermission('orders:manage'), handler); // kiểm tra quyền (RBAC)
// req.auth = { id, email, fullName, phone, address, role, roleName, isStaff, permissions, sessionId }
```

- **Thuận (UC20–UC25):** dùng `requireAuth`, lấy `req.auth.id` làm `orders.user_id`. Giỏ của người đã đăng nhập: `cartService.getCart({ userId: req.auth.id })`.
  Báo cáo tự dùng các cột nếu bạn thêm vào `orders`: `discount_vnd`, `payment_status` (`paid`), `channel` (`online`/`pos`), `cancel_reason`.
- **Khánh — catalog (UC09–11):** `createApp({ authorizeCatalogAdmin: authorize('catalog:manage') })` (`authorize` trong `roleGuard.ts`).
- **Khánh — kho (UC33–39):** `createInventoryRouter(pool, resolveInventoryIdentity)` (import từ `authMiddleware.ts`).
  Các quyền `inventory:*` đã có sẵn trong bảng `permissions` và đã gán cho vai trò kho/quản lý/admin.

## 3. API

| Method | Đường dẫn | Quyền | UC |
| --- | --- | --- | --- |
| POST | /api/auth/register | — | UC01 |
| POST | /api/auth/login (header `X-Cart-Token` để gộp giỏ) | — | UC02, UC19 |
| POST | /api/auth/logout | đăng nhập | UC03 |
| GET / PATCH | /api/auth/me | đăng nhập | UC04 |
| POST | /api/auth/forgot-password, /api/auth/reset-password | — | UC05 (mô phỏng email) |
| POST | /api/auth/change-password | đăng nhập | UC06 |
| GET/POST/PUT/DELETE | /api/admin/roles, GET /api/admin/permissions | roles:manage | UC07 |
| GET/POST | /api/admin/users, PATCH /api/admin/users/:id/role, /status | users:manage | UC07, UC08 |
| POST | /api/cart/merge | đăng nhập | UC19 |
| GET / POST / PUT | /api/customers, /api/customers/:id | customers:read / customers:write | UC44, UC45 |
| GET | /api/reports/dashboard, sales, products, inventory, order-status | reports:view | UC48–UC52 |

## 4. Giao diện (hash route)

`#/dang-nhap`, `#/dang-ky`, `#/quen-mat-khau`, `#/ho-so`, `#/ho-so/doi-mat-khau`,
`#/admin/tong-quan | doanh-thu | san-pham | ton-kho | trang-thai-don | khach-hang | tai-khoan | vai-tro`.
Các ô nhập chính có `id` cố định (ví dụ `login-email`, `login-password`, `login-submit`) để viết kịch bản Katalon.

## 5. Kiểm thử

`cd backend && npm run test:accounts` — 28 ca tích hợp (cần database đã chạy migration 016 + seed tài khoản).

UC05 là **mô phỏng**: không gửi email thật; mã 6 số được in ở console backend và hiển thị trên màn hình khi chạy dev.
