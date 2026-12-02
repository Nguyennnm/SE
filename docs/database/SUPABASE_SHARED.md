# Kết nối PostgreSQL dùng chung — Smart Electronics Store

Tài liệu bàn giao SE-36 cho thành viên chạy backend/frontend trên máy cá nhân.
Database đã có schema, catalog, Cart, Orders demo và extension `unaccent`.

## 1. Thông số kết nối

| Thông số | Giá trị của dự án nhóm |
| --- | --- |
| Dự án | `smart-electronics-store` |
| Method | Session pooler |
| Host | `aws-0-ap-northeast-1.pooler.supabase.com` |
| Port | `5432` |
| Database | `postgres` |
| User hiện tại | `postgres.uxxdsxzvbxrkbqzvtvyx` |
| SSL | Bật, có xác thực CA và hostname |
| CA | `backend/certs/supabase-prod-ca-2021.crt` |

Kiểm tra lại host/user trong Supabase **Connect → Connection String → Session pooler**
khi dự án đổi thông số. Host chỉ là tên miền, không thêm `:5432/postgres`.
URL `https://PROJECT_REF.supabase.co` là URL API, không phải host PostgreSQL.

Người phụ trách DB cấp mật khẩu qua kênh riêng. Không đưa mật khẩu, `.env` hoặc
file dump vào Git/Jira. Quyền đăng nhập Dashboard Supabase và quyền kết nối PostgreSQL
là hai loại quyền riêng; tài liệu này không tự cấp quyền cho tài khoản thành viên.

## 2. Tạo cấu hình backend

Yêu cầu Git, Node.js và npm. Dùng cùng nhánh/commit đã được nhóm thống nhất.
Docker chỉ cần cho database local hoặc lệnh backup/kiểm tra restore.

Từ thư mục gốc repo, tạo **`backend/.env`** với nội dung sau và thay mật khẩu:

```dotenv
PORT=5000
NODE_ENV=development
ALLOW_MOCK_DATA=false
CLIENT_URL=http://localhost:5173

DB_HOST=aws-0-ap-northeast-1.pooler.supabase.com
DB_PORT=5432
DB_USER=postgres.uxxdsxzvbxrkbqzvtvyx
DB_PASSWORD="DIEN_MAT_KHAU_DUOC_CAP_RIENG"
DB_NAME=postgres
DB_SSL=true
DB_SSL_CA_FILE=certs/supabase-prod-ca-2021.crt
```

**Cách điền mật khẩu:**

1. Nhận **mật khẩu database hiện tại** từ người phụ trách DB qua kênh riêng.
2. Thay chính chuỗi `DIEN_MAT_KHAU_DUOC_CAP_RIENG` trong dòng `DB_PASSWORD`
   bằng mật khẩu nhận được, giữ dấu nháy bao quanh giá trị.
3. Lưu file tại `backend/.env`. Đây là file cấu hình riêng của từng máy;
   không điền mật khẩu thật vào `.env.example` hoặc tài liệu Markdown.
4. Nếu backend đang chạy, nhấn **Ctrl+C**, rồi chạy lại
   `npm --prefix backend run dev` từ thư mục gốc repo để nạp giá trị mới.

Mật khẩu cần điền là mật khẩu **PostgreSQL của dự án**, khác mật khẩu đăng nhập
tài khoản Supabase. Khi người phụ trách đổi mật khẩu database, từng thành viên
cần cập nhật `DB_PASSWORD` trên máy mình rồi khởi động lại backend.

Không ghi đè file `.env` đang có mà chưa đối chiếu cấu hình riêng của máy.
Mật khẩu trong `.env` được dùng nguyên dạng, không percent-encode ký tự `@`.
Dùng dấu nháy nếu mật khẩu chứa `#` để dotenv không xem phần sau là comment.

Backend nạp biến môi trường theo thứ tự: biến đã có của tiến trình → `backend/.env`
→ `.env` ở thư mục gốc. Với từng thông số DB, `DB_*` ưu tiên hơn `POSTGRES_*`;
port dự phòng lần lượt là `HOST_POSTGRES_PORT`, `POSTGRES_PORT`, rồi `5434`.
`DB_SSL` chỉ bật khi có giá trị chính xác `true`. Đường dẫn CA tương đối được tính
từ thư mục `backend`, dùng được cả khi chạy `src` và bản build `dist`.

File `.env` ở thư mục gốc vẫn phục vụ Docker local; không cần sửa file đó để dùng Supabase.
Mật khẩu DB chỉ nằm ở backend. `frontend/.env`, nếu dùng, chỉ cần:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

## 3. Khởi động và kiểm tra

Mở hai terminal ở thư mục gốc repo:

```powershell
# Terminal 1
npm --prefix backend ci
npm --prefix backend run dev
```

```powershell
# Terminal 2
npm --prefix frontend ci
npm --prefix frontend run dev
```

Lần khởi động sau chỉ cần `run dev`; chạy lại `ci` khi cần đồng bộ dependencies theo lockfile.
Nếu chạy lệnh bên trong `backend`, bỏ phần `--prefix backend`.
Không sao chép các dòng `PS ...>`, `>>` hay log đầu ra vào terminal.

Log cần có:

```text
[DB] Connected to PostgreSQL at aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres
[Server] Backend đang chạy tại http://localhost:5000
```

Kiểm tra bằng terminal thứ ba:

```powershell
Invoke-RestMethod 'http://localhost:5000/api/health'
Invoke-RestMethod 'http://localhost:5000/api/products/search?groupBy=variant&sort=best_selling&limit=12'
Invoke-RestMethod 'http://localhost:5000/api/brands?category=phone'
```

Healthcheck phải có `database=connected` và `dataSource=postgresql`.
API sản phẩm phải có `success=true`, có dữ liệu và thông tin phân trang.
Mở **http://localhost:5173**, thử tìm kiếm không dấu/có dấu, đổi danh mục/thương hiệu,
xem chi tiết và thêm/sửa/xóa SKU trong giỏ. Các thao tác giỏ ghi vào DB chung,
nên chỉ dùng giỏ demo của chính người kiểm thử.

Kiểm thử tự động từ gốc repo:

```powershell
npm --prefix backend run build
npm --prefix backend run test:integration
npm --prefix backend run test:cart-integration
npm --prefix backend run test:best-selling
```

Chạy từng lệnh và xem kết quả trước khi chạy tiếp. Test Cart tạo dữ liệu giỏ test;
kiểm tra bán chạy chỉ đọc dữ liệu. Kết quả trên máy người phụ trách không thay thế
việc xác nhận kết nối từ máy từng thành viên (SE-35).

## 4. Xem database trong Dashboard

- **Table Editor → schema `public`**: xem `products`, `product_variants`, Cart và Orders.
- **SQL Editor**: chạy các câu đọc dữ liệu sau:

```sql
SELECT COUNT(*) AS products FROM public.products;
SELECT COUNT(*) AS sku FROM public.product_variants;
SELECT status, is_demo, COUNT(*) FROM public.orders GROUP BY status, is_demo;
SELECT * FROM public.product_sales_30d ORDER BY sold_30d DESC LIMIT 10;
SELECT translate(unaccent(lower('Điện thoại')), 'đ', 'd') AS normalized;
```

Database chung đã được khởi tạo; thành viên không cần chạy lại `schema.sql`,
`00_install_clean_psql.sql`, `setup_windows.ps1`, import catalog hay seed.
Người phụ trách DB chỉ áp dụng migration cần thiết sau khi review và backup;
`git pull` không tự cập nhật schema của DB chung.

## 5. Xử lý lỗi thường gặp

| Triệu chứng | Kiểm tra/cách xử lý |
| --- | --- |
| `ENOENT ... SE/package.json` | Chạy từ gốc với `npm --prefix backend ...`, hoặc `cd backend` trước. |
| Log trỏ tới `127.0.0.1:5434` | Thiếu/sai `backend/.env`, chưa đặt `DB_*`, hoặc có biến môi trường cũ của tiến trình. Sửa rồi khởi động lại backend. |
| `Name does not resolve` | Sao chép đúng host Session pooler; không kèm port/path. Kiểm tra mạng/DNS nếu host pooler vẫn không phân giải được. |
| Direct connection không kết nối được | Direct mặc định dùng IPv6; lấy thông số Session pooler cho mạng IPv4. |
| Sai mật khẩu | Dùng mật khẩu database hiện tại, khác mật khẩu tài khoản Supabase. Kiểm tra đúng user có project ref. |
| `SELF_SIGNED_CERT_IN_CHAIN` | Kiểm tra `DB_SSL=true`, `DB_SSL_CA_FILE` và file CA; giữ xác thực chứng chỉ. Nếu CA thay đổi, lấy bản mới từ Database Settings → SSL Configuration. |
| `function unaccent(text) does not exist` | Người phụ trách kiểm tra extension và search path; áp dụng `database/migrations/005_enable_unaccent.sql` nếu extension chưa cài. |
| `relation product_sales_30d does not exist` | Người phụ trách kiểm tra migration `009_orders_best_selling.sql`; không chạy import/reset catalog để chữa lỗi này. |
| `schema public already exists` khi restore | Dùng quy trình bỏ riêng TOC tạo schema `public` trong [hướng dẫn khôi phục](BACKUP_RESTORE.md). |

## Nguồn tham khảo

- [Supabase: kết nối PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase: SSL và CA](https://supabase.com/docs/guides/platform/ssl-enforcement)
- [CA được dùng trong repo](../../backend/certs/README.md)
