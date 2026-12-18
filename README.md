# CoffeeManage — Cafe ERP Nội Bộ

Hệ thống quản lý nội bộ quán cà phê (React + Vite + Fastify + Supabase/PostgreSQL). Đăng ký công khai **luôn tắt**; mọi tài khoản được tạo nội bộ.

## Tạo tài khoản đăng nhập ban đầu

Trước khi chạy, nạp biến môi trường từ `.env` (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, không commit `.env`):

### PowerShell (Windows)
```powershell
Get-Content .env | Where-Object { $_ -match '^\s*[^#].*=' } | ForEach-Object {
  $name, $value = $_ -split '=', 2
  [Environment]::SetEnvironmentVariable($name.Trim(), $value.Trim(), 'Process')
}
```

### Bash / macOS / Linux
```bash
set -a; source .env; set +a
```

### 1. Tạo tài khoản Admin đầu tiên (chỉ chạy 1 lần khi chưa có admin)
```bash
npm run create:admin
```
- Nhập email, họ tên (mặc định `Quản trị viên`) và mật khẩu qua prompt ẩn ký tự (≥12 ký tự, đủ chữ thường, chữ hoa, số, ký tự đặc biệt). Không truyền mật khẩu qua tham số dòng lệnh.
- Tự tạo chi nhánh `"Chi nhánh 1"` nếu chưa có, ghi `audit_log`, và tự rollback nếu lỗi giữa chừng.
- Bật MFA TOTP ngay sau lần đăng nhập đầu tiên.

### 2. Tạo nhanh tài khoản Manager + Staff để thử cục bộ (chỉ môi trường dev)
```bash
npm run seed:dev
```
- Tạo `manager.dev@cafe.local` (`manager`) và `staff.dev@cafe.local` (`staff`) trong cùng chi nhánh, in mật khẩu ngẫu nhiên 20 ký tự **một lần** trong terminal.
- Tự động từ chối chạy nếu `APP_ENV=production` / `NODE_ENV=production` hoặc `SUPABASE_URL` không phải `localhost` / `127.0.0.1`.

## Kiểm tra chất lượng
```bash
npm run ci
```
