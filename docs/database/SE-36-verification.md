# SE-36 — Kết quả backup và bàn giao Database chung

**Ngày thực hiện:** 02/12/2026, múi giờ Asia/Bangkok (UTC+7).

## Phạm vi hoàn thành

- Tạo backup mới từ schema ứng dụng `public` trên Supabase, dùng PostgreSQL client 17.
- Kiểm chứng restore vào một container PostgreSQL riêng, không ghi vào database nguồn.
- Bổ sung hướng dẫn kết nối cho thành viên, xử lý lỗi, backup và khôi phục.
- Cập nhật README và lệnh npm để người phụ trách chạy lại được quy trình.

## Gói backup đã tạo

| Thuộc tính | Kết quả |
| --- | --- |
| Database nguồn | `smart-electronics-store`, database `postgres` trên Supabase |
| PostgreSQL nguồn | `17.12` |
| Thời điểm snapshot | **02/12/2026 17:21:49 UTC+7** (`2026-12-02T10:21:49.336Z`) |
| Hoàn tất dump | **17:22:48 UTC+7** |
| Hoàn tất kiểm chứng restore | **17:22:52 UTC+7** |
| Định dạng | PostgreSQL custom archive, schema `public`, bỏ owner/grants |
| File dump | `public.dump`, **2.300.470 byte** |
| Extension | `unaccent` `1.1` trong schema `public`, có file cài riêng |
| Client/restore image | `postgres:17-alpine` |
| Môi trường công cụ | Node.js `v26.13.1`, npm `11.20.0`, Docker Engine `29.8.1` |

Thư mục trên máy người phụ trách, **ngoài repo/Git**:

```text
C:\Users\Admin\SE-backups\se36-public-20261202T102149336Z-6becb09f\
```

SHA-256 của `public.dump`:

```text
068ade681dbfb4a16b10ad11c319dc22e9023e196e135572d04b5828fe211155
```

Image digest đã dùng:

```text
postgres@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73
```

Thông tin đầy đủ nằm trong `manifest.json` và
`restore-check-20261202T102252083Z.json` cạnh file dump. Tài liệu Git chỉ lưu
thông tin kiểm chứng; không chứa archive, mật khẩu hoặc bản ghi người dùng.

## Đối chiếu nguồn và bản khôi phục

Các số dưới đây thuộc **cùng snapshot với file dump**, không phải số đếm trực tiếp
của DB chung ở mọi thời điểm. Dữ liệu giỏ có thể thay đổi khi các thành viên thao tác.

| Bảng | Số dòng nguồn | Số dòng sau restore | Digest nội dung |
| --- | ---: | ---: | --- |
| `brands` | 16 | 16 | Khớp |
| `categories` | 3 | 3 | Khớp |
| `products` | 368 | 368 | Khớp |
| `product_variants` | 703 | 703 | Khớp |
| `product_images` | 4.775 | 4.775 | Khớp |
| `inventory_items` | 703 | 703 | Khớp |
| `phongvu_catalog_snapshot` | 703 | 703 | Khớp |
| `shopping_carts` | 4 | 4 | Khớp |
| `cart_items` | 2 | 2 | Khớp |
| `orders` | 6 | 6 | Khớp |
| `order_items` | 6 | 6 | Khớp |
| `users` | 0 | 0 | Khớp |

**Kết quả:** 12/12 bảng khớp số dòng và digest; **105 cột, 54 constraint,
37 index và view `product_sales_30d`** khớp mô tả schema.
`translate(unaccent(lower('Điện thoại')), 'đ', 'd')` trả `dien thoai`.
Lệnh backup/restore-check kết thúc với exit code **0**. Container thử restore đã
được xóa; kiểm tra Docker sau đó không còn container `se36-restore-*`.

Đã chạy lại lệnh `db:verify-backup` độc lập và đạt kết quả tương tự lúc
**17:28:09 UTC+7**, báo cáo `restore-check-20261202T102809434Z.json`.
Các kiểm tra bổ sung đã đạt:

- Manifest có SHA-256 sai bị từ chối trước khi tạo container restore.
- Đường dẫn backup bên trong repo bị từ chối trước khi kết nối nguồn/chạy Docker.
- TypeScript `tsc --noEmit` và kiểm tra cú pháp script thành công.
- 21 liên kết tài liệu nội bộ trỏ tới file có thật; các file bàn giao không chứa
  mật khẩu DB đang cấu hình; `git diff --check` không có lỗi khoảng trắng.

Các kiểm tra trên chứng minh archive khôi phục được dữ liệu và cấu trúc ứng dụng
đã ghi nhận. Không thay thế toàn bộ test nghiệp vụ Cart/Orders (SE-34), kiểm tra
máy từng thành viên (SE-35), hay backup toàn bộ Auth/Storage của nền tảng.

## Tài liệu và lệnh bàn giao

- [README của dự án](../../README.md): lối vào DB chung và cách chạy từ gốc repo.
- [Kết nối Database chung](SUPABASE_SHARED.md): cấu hình `.env`, Session pooler,
  SSL/CA, healthcheck, mở dữ liệu trên Dashboard và xử lý lỗi đã gặp.
- [Backup/khôi phục](BACKUP_RESTORE.md): phạm vi, lưu trữ, kiểm chứng và restore
  vào database đích mới/trống.
- [Script backup](../../backend/scripts/database-backup.mjs):
  `npm --prefix backend run db:backup` và
  `npm --prefix backend run db:verify-backup -- <manifest.json>`.
- [Mẫu môi trường](../../backend/.env.example) và [CA công khai](../../backend/certs/README.md).

Backup hiện lưu trên máy người phụ trách, chưa tự động upload tới dịch vụ khác.
Người nhận bàn giao cần nhận **cả thư mục backup** qua nơi lưu riêng do nhóm thống
nhất; mật khẩu kết nối được cấp riêng, không gửi cùng tài liệu Git/Jira.
