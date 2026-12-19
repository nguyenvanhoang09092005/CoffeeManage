# AUDIT REPORT — CoffeeManage

- **Ngày kiểm toán:** 2026-12-19
- **Môi trường:** Windows (Node.js `v24.14.1`, npm `11.21.1`), Supabase Cloud DEV (`ojvrbiixtejlqqpvhokl`, PostgreSQL 17.12), Vite (`localhost:5173`), Fastify API (`127.0.0.1:3001`).
- **Trạng thái nghiệm thu:** Đã sửa toàn bộ lỗi P0/P1 có thể xử lý an toàn, xác minh thực tế trên trình duyệt Chromium (Playwright), 303/303 unit tests PASS, build + bundle + color/CVD + secret scan PASS.

## 1. Bản đồ kiến trúc thực tế

1. **Frontend (`apps/web`):** React 19 + Vite 6 + TypeScript 5.8 + React Router 7 + TanStack Query 5 + Tailwind CSS v4 + shadcn/ui + Zod v4 + `vite-plugin-pwa`.
2. **Backend (`apps/api`):** Fastify 5 + TypeScript (mỏng, xử lý tác vụ nhạy cảm: `/admin/users`, `/payroll/*`, `/reports/*`, `/media/cloudinary-signature`, `/health`, `/healthz`).
3. **Kết nối Supabase:** Hybrid đúng thiết kế — Frontend gọi trực tiếp Supabase (Auth, Realtime, RLS + RPC cho Order/KDS/Cashier/Attendance/Scheduling/Inventory/Privacy), còn các tác vụ nhạy cảm (Payroll, Reports + Export CSV/XLSX, Admin Users, Cloudinary signed upload) đi qua Fastify API (`http://127.0.0.1:3001`).
4. **Database:** PostgreSQL 17.12 (Supabase Cloud), 45 bảng `public` (100% bật RLS), 9 Materialized Views trong schema `reporting`, hàm nội bộ trong `app`, bucket private `attendance-selfies`.
5. **Authentication:** Supabase Auth (GoTrue), tắt đăng ký công khai (`disable_signup = true`), mật khẩu ≥ 12 ký tự, TOTP MFA (`aal2`) bắt buộc cho `admin` và `manager`.
6. **Phân quyền (Authorization):** 3 lớp — UX `RoleGuard` trên FE, JWT + `aal2` + role + branch check trên Fastify API, và RLS + `SECURITY DEFINER` RPC trên PostgreSQL.
7. **Điều tra môi trường & PID 20208:**
   - **PID 20208** là tiến trình `tsx src/server.ts` (`apps/api`) đang lắng nghe trên `127.0.0.1:3001`.
   - **PID 23432** là tiến trình `vite` (`apps/web`) đang lắng nghe trên `localhost:5173`.
   - Mã lỗi `4294967295` (`0xFFFFFFFF` / `-1`) xuất hiện khi tiến trình Vite trên Windows bị ngắt cưỡng bức hoặc xung đột cổng đã có tiến trình chạy sẵn.
   - **Nguyên nhân gốc lỗi Dashboard `/admin/overview` (`"Chưa tải được dữ liệu báo cáo. Vui lòng bấm Thử lại."`):** `apps/api/src/server.ts` không nạp file `.env` khi khởi chạy bằng `npm run dev:api`, khiến `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` bị `undefined` → `buildApp()` bỏ qua đăng ký toàn bộ route `/reports/*`, `/payroll/*`, `/admin/users/*`, `/media/*` → mọi request trả `404 NOT_FOUND`.

## 2. Tổng quan bằng chứng kiểm thử

Toàn bộ ảnh chụp màn hình thực tế từ trình duyệt lưu tại `docs/audit/evidence/`:
- `01_application_running.png` — Ứng dụng khởi chạy (`/login`).
- `02_login_test.png` — Kiểm thử đăng nhập + xác thực TOTP MFA (`/mfa`).
- `03_dashboard_before_fix.png` — Lỗi thực tế trước khi sửa (`404` trên `/reports/summary`).
- `04_dashboard_after_fix.png` — Dashboard sau khi sửa tải đầy đủ 4 tầng KPI, biểu đồ, đối chiếu và cảnh báo.
- `05_supabase_connection.png` — Dữ liệu thật từ Supabase (`/manager/menu`, 75 món, 10 danh mục).
- `06_crud_test.png` — Kiểm thử CRUD thật trên `/admin/users` (tạo tài khoản mới & tồn tại sau reload).
- `07_reports_test.png` — Kiểm thử bộ lọc kỳ (Hôm nay / 7 ngày / 30 ngày / Tháng này) và xuất báo cáo.
- `08_console_status.png` — Trạng thái trình duyệt sau sửa (0 console error, 0 failed network request).
- `09_responsive_test.png` — Kiểm thử responsive 375px với drawer menu di động (0px tràn ngang).
