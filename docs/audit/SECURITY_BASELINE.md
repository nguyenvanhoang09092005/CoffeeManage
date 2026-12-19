# SECURITY BASELINE AUDIT — CoffeeManage

- **Ngày kiểm toán:** 2026-12-19
- **Phạm vi:** Authentication, MFA (AAL2), Re-auth, RBAC (Admin/Manager/Staff), RLS (49 bảng), Storage policies, Cryptography (CCCD & Default Password), HTTP Security Headers / CSP, Logging / Redaction, Rate Limiting, Input Validation, Supply Chain.
- **Nguyên tắc:** Không đọc/in giá trị secret, không tắt RLS, không thay đổi DB production.

---

## 1. Điểm mạnh bảo mật đã kiểm chứng

1. **RLS phủ 100% bảng public:** Tất cả **49/49** bảng trong `public` đều bật `ENABLE ROW LEVEL SECURITY` với **76 policies**, cô lập theo `branch_id` và 3 vai trò (`admin`, `manager`, `staff`). Schema nội bộ `app` không expose qua PostgREST (`schemas = ["public"]`).
2. **Bảo vệ dữ liệu nhạy cảm & bất biến:**
   - `audit_log`, `payroll_periods` (khi `locked`), `stock_movements` có trigger chặn sửa/xóa.
   - `employee_sensitive_profiles` tách riêng CCCD (mã hóa AES-256-GCM), Manager bị chặn hoàn toàn khỏi CCCD và lương (`payslips`, `employment_contracts`).
   - `LOG_REDACT_PATHS` (`apps/api/src/app.ts:39-72`) che 32 đường dẫn chứa token, mật khẩu, CCCD, SĐT, email, lương trong log Pino (có unit test xác minh).
   - `npm run check:secrets` PASS (0 secret trong 45 commits, 0 forbidden web patterns).
3. **Auth & MFA chặt chẽ:** JWT 900s, refresh token rotation + reuse detection, mật khẩu ≥12 ký tự đủ 4 nhóm + HIBP, TOTP MFA (`aal2`) bắt buộc cho Admin và Manager trên các tác vụ quản trị, recent password re-auth (≤5 phút) cho thao tác duyệt/khóa lương và quản trị user nhạy cảm.
4. **Input Validation & CSV Injection Protection:** Toàn bộ API route dùng Zod v4 `.strict()`, xuất CSV có escape công thức (`^[=+\-@\t\r]` → thêm `'`).
5. **Container Hardening:** `deploy/docker-compose.prod.yml` chạy non-root, `cap_drop: ALL`, `no-new-privileges:true`, `read_only: true`, mạng nội bộ `internal_net` cách ly hoàn toàn DB/API/Supabase khỏi Internet (chỉ Caddy mở 80/443).

---

## 2. Lỗi bảo mật phát hiện (Phân loại P0 / P1 / P2 / P3)

### P0 — Critical

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SEC-P0-01** | Supabase Cloud Dashboard (ghi nhận tại `docs/LIVE_TEST_REPORT.md:23`) vs `supabase/config.toml:28` | Trên dự án Supabase Cloud hiện hành, tùy chọn **Allow new users to sign up** từng ghi nhận là `enabled` (`disable_signup = false`), trái ngược với thiết kế nội bộ "tắt hoàn toàn signup công khai". Nếu chưa tắt trên Dashboard, bất kỳ ai có `SUPABASE_ANON_KEY` (công khai trong bundle web) đều có thể gọi `/auth/v1/signup` tạo tài khoản trong `auth.users`. | Xác minh và tắt ngay **Allow new users to sign up** trên Supabase Cloud Dashboard (`Authentication → Providers → Email`), và kiểm tra lại bằng test tự động từ chối `signUp()`. |

### P1 — High

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SEC-P1-01** | `apps/api/src/services/app-settings.ts:82`, `apps/api/src/services/admin-users.ts:751`, `apps/api/src/config/env.ts:70-90` | **Khóa mã hóa AES-256-GCM dùng fallback là `SUPABASE_SERVICE_ROLE_KEY`**: `const secretKey = process.env.CCCD_ENCRYPTION_KEY || serviceRoleKey;` và `CCCD_ENCRYPTION_KEY` **không được khai báo/validate trong `RawApiEnvSchema`**. Hậu quả: (1) vi phạm tách biệt khóa (key separation); (2) khi xoay `SUPABASE_SERVICE_ROLE_KEY` (ví dụ theo hướng dẫn xoay key sau audit), toàn bộ CCCD nhân viên và `default_new_user_password_enc` sẽ **không thể giải mã được**. | Bắt buộc `CCCD_ENCRYPTION_KEY` (≥32 bytes) trong `env.ts` khi `APP_ENV=production` và trong `deploy/docker-compose.prod.yml`, loại bỏ fallback sang `serviceRoleKey`, kèm cơ chế key versioning nếu cần xoay khóa. |
| **SEC-P1-02** | `apps/api/src/routes/admin-users.ts:491-544` | **Xuất dữ liệu nhân sự nhạy cảm (`GET /admin/users/export?include_sensitive=true`) thiếu Audit Log**: Endpoint trả về CSV chứa `email`, `phone`, `cccd_masked`, `base_rate_vnd` nhưng **không ghi `audit_log`** (mặc dù comment dòng 489 ghi `(admin + aal2 + audit)`). Thiếu dấu vết truy xuất dữ liệu cá nhân theo yêu cầu pháp lý bảo vệ dữ liệu cá nhân VN. | Ghi `audit_log` với action `ADMIN_EXPORT_USERS` (kèm `include_sensitive`, `row_count`) trước khi trả CSV. |
| **SEC-P1-03** | `apps/api/src/routes/admin-settings.ts:153-166` | **Thiếu recent password re-auth khi xem mật khẩu mặc định (`POST /admin/settings/reveal-default-password`)**: Endpoint chỉ yêu cầu `requireAdminAal2`, không yêu cầu xác thực lại mật khẩu trong 5 phút như các thao tác nhạy cảm khác trong `/admin/users` và `/payroll`. | Bổ sung `isRecentPasswordAuth` (re-auth ≤5 phút) cho `reveal-default-password` và `PATCH /admin/settings` khi thay đổi `default_new_user_password`. |
| **SEC-P1-04** | `apps/api/src/routes/reports.ts:164-166, 211-213` | **Thiếu kiểm tra MFA (`aal2`) cho Admin/Manager trên `GET /reports/summary` và `POST /reports/refresh`**: `verifyManagerOrAdmin(request, reply, false)` đặt `requireAal2 = false`. Admin/Manager chỉ mới ở mức `aal1` có thể đọc toàn bộ doanh thu, giá vốn, biên lợi nhuận, chi phí nhân công qua API trực tiếp dù UI đã chặn bằng `RoleGuard`. | Bật `requireAal2 = true` cho `GET /reports/summary` và `POST /reports/refresh` để đồng bộ với chính sách bắt buộc MFA cho Admin/Manager. |

### P2 — Medium

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SEC-P2-01** | `apps/api/src/routes/admin-users.ts:410-412` | **Bất đối xứng khi xóa bộ đếm lockout**: Sau khi xác thực thành công, code chỉ gọi `clearAuthFailures(actorKey)` khi `actor.role === 'admin'`, không xóa cho `manager`. Manager có 4 lần lỗi rải rác rồi sau đó thao tác hợp lệ vẫn có thể bị khóa 15 phút ở lần lỗi thứ 5. | Gọi `clearAuthFailures(actorKey)` cho cả `manager` khi xác thực hợp lệ. |
| **SEC-P2-02** | `deploy/Caddyfile:11` vs `apps/web/src/config/security-headers.ts:48` | **Lệch chính sách CSP `style-src`**: `Caddyfile` (production) vẫn để `style-src 'self' 'unsafe-inline'`, trong khi `security-headers.ts` (preview/prod test) đã siết chặt `style-src 'self'`. | Kiểm tra tương thích CSS rồi gỡ `'unsafe-inline'` khỏi `Caddyfile` để đạt điểm tối đa trên `securityheaders.com`. |
| **SEC-P2-03** | `npm run audit:prod` | **Chưa kiểm chứng lỗ hổng dependency trực tuyến trong phiên audit này**: Lệnh `npm audit --omit=dev --audit-level=high` bị chặn do sandbox không có kết nối tới `registry.npmjs.org`. | Chạy `npm run audit:prod` trên CI/môi trường có mạng trước khi hợp nhất hoặc triển khai. |
| **SEC-P2-04** | `apps/api/src/routes/admin-users.ts:243` & `apps/api/src/app.ts:131` | **Rate limit & Auth lockout lưu In-Memory**: Restart container API sẽ xóa toàn bộ danh sách IP/actor đang bị khóa tạm thời (15 phút). | Chấp nhận cho single-node VPS giai đoạn đầu; nếu có dấu hiệu brute-force cần dựa thêm vào Cloudflare WAF rate limiting ở tầng edge. |

### P3 — Low

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SEC-P3-01** | `apps/api/src/services/app-settings.ts:216-220` | `isPasswordSameAsDefault` so sánh chuỗi trực tiếp `candidate === pw` thay vì `crypto.timingSafeEqual`. | Chuyển sang `timingSafeEqual` trên hash SHA-256 của 2 chuỗi để tránh timing side-channel. |
| **SEC-P3-02** | `apps/web/src/pages/CashierPage.tsx:40-41` | Tài khoản ngân hàng VietQR mẫu hardcode trực tiếp trong mã nguồn FE (`970415` / `113366668888`). | Chuyển sang cấu hình động theo chi nhánh ở DB trước khi Go-Live để tránh khách chuyển nhầm vào tài khoản mẫu. |
