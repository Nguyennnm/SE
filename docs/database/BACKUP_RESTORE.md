# Backup và khôi phục database chung — SE-36

## 1. Phạm vi

Lệnh backup đọc database đang cấu hình trong `backend/.env`. Bản backup chứa **schema
ứng dụng `public`**: bảng/dữ liệu Product, SKU, ảnh (URL), tồn kho, users của ứng dụng,
Cart, Orders, view, index, constraint và giá trị sequence do `pg_dump` ghi lại.

Không bao gồm schema Supabase `auth`/`storage`, file trong Storage, nội dung ảnh bên
thứ ba, roles/grants, cài đặt dự án hay lịch sử Git. `public.users` được lưu;
`auth.users` không thuộc phạm vi. Đây là backup của ứng dụng đồ án, không phải bản
khôi phục toàn bộ nền tảng Supabase.

Do dump một schema không tự bảo đảm mọi dependency bên ngoài schema đã có ở đích,
gói backup lưu riêng extension trong `public` và `unaccent` đang cài. Với schema hiện
tại, dependency extension đã xác nhận là `unaccent` 1.1. Nếu thêm extension/đối tượng
phụ thuộc schema khác, cần cập nhật quy trình và kiểm tra restore lại.

## 2. Tạo backup mới

Yêu cầu: Docker Desktop đang chạy, backend đã `npm ci`, thông số DB và CA hợp lệ.
Script đọc phiên bản server và dùng image PostgreSQL cùng major; Supabase hiện là
17.12 nên dùng `postgres:17-alpine`, không dùng `pg_dump` 16 để dump server 17.
Docker có thể tải image chính thức ở lần chạy đầu.

Từ thư mục gốc repo:

```powershell
npm --prefix backend run db:backup
if ($LASTEXITCODE -ne 0) { throw 'Backup hoặc kiểm tra restore thất bại.' }
```

Mặc định lưu tại `$env:USERPROFILE\SE-backups\se36-public-<UTC>-<id>\`.
Có thể chọn thư mục khác **ngoài repo**:

```powershell
npm --prefix backend run db:backup -- 'D:\SE-backups'
```

Script không in mật khẩu hoặc đặt mật khẩu vào đối số dòng lệnh Docker. Mật khẩu
được truyền qua biến môi trường cho container client tạm. Kết nối nguồn bật SSL
dùng `verify-full` và CA, tương ứng với cấu hình backend. Người dùng có quyền điều
khiển Docker vẫn có thể xem môi trường container trong lúc chạy; dùng máy tin cậy.

Mỗi lần chạy tạo thư mục mới; không ghi đè backup cũ. Nếu dump bị lỗi, file có đuôi
`.partial` không phải backup hoàn tất. Nếu bước thử restore lỗi, giữ gói dump để
chẩn đoán nhưng không coi nó là backup đã được xác nhận khôi phục được.

## 3. Nội dung gói backup

| File | Ý nghĩa |
| --- | --- |
| `public.dump` | Archive PostgreSQL custom format, có schema và dữ liệu ứng dụng. |
| `public.dump.sha256` | SHA-256 để phát hiện file bị thay đổi/hỏng. |
| `manifest.json` | Thời điểm, server/image, phạm vi, extension, số dòng/digest từng bảng và mô tả schema; không lưu mật khẩu. |
| `extensions.sql` | Cài lại extension cần thiết ở đúng schema trước khi restore. |
| `backup.log` | Cảnh báo từ `pg_dump` nếu có. |
| `restore.log` | Kết quả bước `pg_restore` nếu đã chạy tới bước đó. |
| `restore-check-<UTC>.json` | Kết quả từng lần kiểm chứng, gồm trạng thái và việc xóa container tạm. |

Giữ **cả thư mục**, không chỉ file dump. Lưu ở nơi riêng của nhóm và giới hạn quyền
đọc vì dump chứa dữ liệu ứng dụng. Giữ bản trước khi migration/import và bản mới
nhất đã kiểm chứng; bảo quản thêm một bản ở nơi riêng được nhóm cho phép. Không
tự động upload hoặc xóa backup. `.gitignore` loại `.dump`, `.backup`, `.env` và
thư mục `backups/`; script cũng từ chối lưu backup bên trong repo.

## 4. Kiểm chứng restore tự động

`db:backup` tự chạy bước này sau khi tạo dump. Để kiểm tra lại một gói đã có,
không cần kết nối Supabase hay cung cấp mật khẩu nguồn:

```powershell
$bundle = 'C:\Users\Admin\SE-backups\THU_MUC_BACKUP_CAN_KIEM_TRA'
npm --prefix backend run db:verify-backup -- "$bundle\manifest.json"
if ($LASTEXITCODE -ne 0) { throw 'Backup chưa vượt qua kiểm tra restore.' }
```

Thay đường dẫn bằng thư mục thật mà lệnh backup in ra. Chỉ kiểm tra dump từ nguồn
được tin cậy: restore thực thi các định nghĩa SQL trong archive.

Quy trình thực hiện:

1. Đối chiếu SHA-256 của dump và file extension với manifest.
2. Tạo container PostgreSQL riêng tên `se36-restore-<UUID>`, không mở cổng, không có
   network, dữ liệu nằm trên tmpfs; không dùng volume/container local đang có.
3. Cài extension từ `extensions.sql`.
4. Đọc TOC và bỏ **riêng mục `SCHEMA - public`** vì database mới đã có schema này.
   Không bỏ các bảng hay toàn bộ schema khỏi danh sách restore.
5. Restore với `--single-transaction --exit-on-error --no-owner --no-privileges`.
6. So sánh số dòng và digest nội dung **tất cả bảng public**, cột, constraint,
   index và định nghĩa view; kiểm tra `Điện thoại` được chuẩn hóa thành `dien thoai`.
7. Xóa riêng container tạm và ghi báo cáo JSON. Thành công trả exit code `0`.

Số dòng và digest nguồn được lấy trong transaction read-only REPEATABLE READ;
`pg_dump --snapshot` dùng cùng snapshot xuất ra từ transaction này. Vì vậy thao tác
của thành viên khác trong lúc backup không làm lệch dữ liệu đối chiếu. MD5 từng
dòng được dùng để so sánh dữ liệu; SHA-256 dùng để kiểm tra tính toàn vẹn archive.
Giá trị sequence được pg_dump/pg_restore lưu và phục hồi, nhưng chưa được đối chiếu
riêng trong bộ kiểm chứng; sequence không có tính snapshot như dữ liệu bảng.

Bước này không ghi vào Supabase và không chứng minh quyền truy cập từ máy mọi
thành viên. Kết quả đó thuộc SE-35. Nếu terminal bị đóng đột ngột khiến còn container
`se36-restore-*`, kiểm tra tên bằng `docker ps -a` rồi chỉ xóa đúng container kiểm tra đó.

## 5. Khôi phục vào dự án Supabase mới/trống

Người phụ trách DB thực hiện sau khi xác nhận đúng **database đích**. Thử restore
tự động ở phần 4 trước. Không chạy lệnh này lên DB chung đang hoạt động chỉ để thử.

1. Tạo/chọn dự án đích, lấy host/user **Session pooler** của dự án đích.
2. Kiểm tra `public` không có bảng ứng dụng xung đột. Nếu đích đã có dữ liệu, backup
   đích và lập kế hoạch riêng; không tự thêm `--clean` hoặc `DROP SCHEMA ... CASCADE`.
3. Kiểm tra CA phù hợp với đích. Mở `extensions.sql` của gói backup và chạy nội dung
   đó trong SQL Editor của **dự án đích**. Không cần chạy lại schema/import/seed.
4. Tạo TOC đã bỏ mục tạo `public` từ gốc repo:

```powershell
$bundle = 'C:\Users\Admin\SE-backups\THU_MUC_BACKUP_CAN_KHOI_PHUC'
$toc = @(docker run --rm -v "${bundle}:/backup:ro" postgres:17-alpine pg_restore --list /backup/public.dump)
if ($LASTEXITCODE -ne 0) { throw 'Không đọc được TOC.' }
$restoreList = [string[]]@($toc | Where-Object {
  $_ -notmatch '^\d+;\s+\d+\s+\d+\s+SCHEMA\s+-\s+public(?:\s|$)'
})
[System.IO.File]::WriteAllLines(
  "$bundle\restore.list", $restoreList, [System.Text.UTF8Encoding]::new($false)
)
```

5. Restore, **thay host/user đích**; dùng image trong manifest nếu major khác 17:

```powershell
$caFile = (Resolve-Path '.\backend\certs\supabase-prod-ca-2021.crt').Path

docker run --rm -it `
  -e PGSSLMODE=verify-full `
  -e PGSSLROOTCERT=/certs/ca.crt `
  -v "${caFile}:/certs/ca.crt:ro" `
  -v "${bundle}:/backup:ro" `
  postgres:17-alpine `
  pg_restore `
    -h '<TARGET_SESSION_POOLER_HOST>' `
    -p 5432 `
    -U 'postgres.<TARGET_PROJECT_REF>' `
    -d postgres -W `
    --no-owner --no-privileges `
    --single-transaction --exit-on-error --verbose `
    --use-list=/backup/restore.list `
    /backup/public.dump

if ($LASTEXITCODE -ne 0) { throw 'Restore thất bại; xem lỗi trước khi tiếp tục.' }
```

Nhập mật khẩu **đích** khi được hỏi. Không cần encode `@` khi nhập qua prompt.
Sau restore, đối chiếu các bảng với `manifest.json`, thử `unaccent`, kiểm tra view
`product_sales_30d`, cấu hình backend trỏ tới đích và thử các API. Quyền truy cập
đích phải được cấu hình riêng vì archive bỏ owner/grants.

## Nguồn tham khảo

- [PostgreSQL: pg_dump và giới hạn backup theo schema](https://www.postgresql.org/docs/17/app-pgdump.html)
- [PostgreSQL: pg_restore, TOC và transaction](https://www.postgresql.org/docs/17/app-pgrestore.html)
- [Supabase: backup và restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
