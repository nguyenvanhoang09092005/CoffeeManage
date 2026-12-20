# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: **REALTIME-FIX hoàn tất** (`0017_realtime_sync.sql` đã áp dụng lên Supabase dev — 21/21 bảng trong `supabase_realtime`, 49/49 RLS; sửa 3 lỗi gốc Realtime multiplexing/system error, offline→online resync, multi-tab call stack recursion; `test:realtime` 2-browser Playwright **7/7 PASS**, 0 console errors, `phx_join=3/phx_leave=3`, `e2e_*=0`)
- **Task kế tiếp (đúng 1 việc):** Điền SMTP (`SMTP_*`), `DEFAULT_NEW_USER_PASSWORD`, `WEB_BASE_URL`, bật Docker chạy `npm run test:db`/`check:rls`, rồi triển khai G6.2/G6.4/G6.5/G6.6 hoặc Go-Live VPS thật (P9/P10)
- Cập nhật lần cuối: 2026-12-20
- Dở dang (nếu có): Các mục phụ thuộc VPS/domain thật (điền placeholder trong `deploy/env.prod.example`, chạy Cloudflare WAF/UFW, `securityheaders.com ≥ A`, Trivy image khi push GHCR, k6 50 thiết bị trên staging/prod, ký duyệt UAT)

## Checklist phase
- [x] P0 Khởi tạo, CI, env mẫu, gitleaks
- [x] P1 Schema + RLS + Auth + MFA + audit + sửa lỗi rà soát P1 (`p1-fix-done`)
- [x] P2 Design system + khung app + PWA (`p2-done`)
- [x] P3 Menu + order + màn pha chế realtime + thanh toán (`p3-done`)
- [x] P4 Chấm công (`p4-done`)
- [x] P5 Xếp lịch / nghỉ phép (`p5-done`)
- [x] P6 Kho (`p6-done`)
- [x] P7 Lương (`p7-done`)
- [x] P8 Báo cáo + hóa đơn điện tử adapter (`p8-done`)
- [ ] P9 Hardening + pháp lý (4/9 cục bộ xanh; 5/9 chờ VPS/domain thật ở Go-Live)
- [x] P10 Deploy + backup + giám sát + hiệu năng + UAT (`p10-done`)
- [x] FIX-LOGIN + E2E-LIVE: sửa lỗi 422 MFA enroll + CSP env dir, `diagnose:live` 14/14 PASS, `test:live` 17 PASS / 0 FAIL / 1 SKIP, `docs/LIVE_TEST_REPORT.md` (`fixlogin-done`)
- [x] FIX-CLEANUP: sửa `scripts/cleanup-e2e.mjs` theo schema thật (`item_id`), `SAVEPOINT` + `try/catch` từng bước, xác minh 9/9 trigger bật lại, dọn sạch `e2e_*` = 0, `test:live` **18 PASS / 0 FAIL / 0 SKIP** (`fixcleanup-done`)
- [x] AUDIT-P0 (AUD-001/002/003 + 0014): áp dụng `0011`–`0014` lên dev, `pay_and_complete_order`, thu hồi `record_payment`, UI "Chưa mở ca két", `save_payroll_calculation` + chặn duyệt stale payslip + banner `legal_params_unverified`, `stock_shortages` + `resolve_stock_shortage` + cảnh báo dashboard Food cost (AUD-005 dừng chờ TOTP admin)
- [x] ADMIN-COMPLETE (`admin-done`): `0015`+`0016` (ma trận quyền G1 tập trung, `app_settings` + mật khẩu mặc định AES-256-GCM từ `DEFAULT_NEW_USER_PASSWORD`, `user_invites` + `EmailProvider`/mock `tmp/emails/`, `/admin/settings`, `/admin/users` đủ vòng đời + duyệt tài khoản Manager tạo + CSV import/export + mẫu quyền `cashier`/`barista`/`shift_lead`, `/admin/branches`, `/admin/audit`, `/install`, `/auth/confirm`, `/admin/payroll` tạo kỳ), `test:live` **20 PASS / 0 FAIL / 0 SKIP**

## Quyết định đã chốt (không hỏi lại)
- Stack: React+Vite+TS / Supabase (Postgres, Auth, Realtime, RLS) / Fastify mỏng / Cloudinary (menu) + Supabase Storage private (nhân sự).
- Tiền: int VND. Giờ: UTC lưu, hiển thị Asia/Ho_Chi_Minh. Tham số luật ở `legal_params` (`needs_verification = true` nếu chưa xác minh).
- Monorepo: npm workspaces (`apps/web`, `apps/api`), Vitest, ESLint flat config, Zod v4 (`^4.6.7`, `zod/v4-mini` ở web), GitHub Actions ghim SHA.
- Auth: tắt signup công khai, mật khẩu ≥12 + HIBP (`supabase/config.toml`), JWT 900s, MFA TOTP. Ma trận quyền G1: Admin không giới hạn vai trò/chi nhánh/CSV 2.000 dòng/gửi lại mời (vẫn giữ AAL2, audit, ≥1 admin, không tự khóa); Manager chỉ tạo `staff` chi nhánh mình (chờ Admin duyệt, 10/ngày, 30/tháng, CSV ≤20, mời ≤5/ngày, không CCCD/lương). Mật khẩu mặc định lưu mã hóa AES-256-GCM trong `app_settings` (khởi tạo từ `DEFAULT_NEW_USER_PASSWORD`).
- CI fail-closed cho `test:db`, `check:rls`, `gitleaks`; `.github/workflows/ci.yml` chạy thêm `test:backup-restore`; `.github/workflows/security.yml` chạy Semgrep, Trivy, OWASP ZAP baseline (ghim SHA).
- UI/PWA (P2–P8): `design-system/MASTER.md`, Tailwind v4 + shadcn/ui, lazy routes (`initial JS 181.8 KB`, `total 249.4 KB` gzip), Lighthouse CI mobile ≥ 90, PWA `prompt`, CSP chặt (`frame-ancestors 'none'`), cấm `dangerouslySetInnerHTML`.
- P3–P9: `0004`–`0010` (Order/KDS/VietQR/MockInvoiceProvider, Chấm công GPS/device, Xếp lịch `btree_gist`, Kho FEFO/BQGQ, Lương tất định + PDF + AAL2, Báo cáo 9 MV + CSV/XLSX, Hardening 44/44 bảng RLS + `offboard_employee` + `docs/INCIDENT.md`).
- P10 Deploy/Backup/Monitoring/UAT: `deploy/docker-compose.prod.yml` (Caddy + API + Supabase self-host + backup, `internal_net`, non-root, CPU/RAM limits, healthcheck), `deploy/Caddyfile`, `deploy/Dockerfile.api`, `deploy/SERVER_SETUP.md`, `deploy/backup/` (`pg_dump` + WAL + `age` + offsite `rclone` ≥ 30 ngày, **RPO ≤ 15 phút / RTO ≤ 30 phút**), `scripts/test-backup-restore.mjs` (PASS 44 bảng RLS + sentinel), `/health` + `/healthz` + `deploy/monitoring/` (Uptime Kuma, Netdata, Grafana, cảnh báo Telegram/email), `.github/workflows/deploy.yml` (ghim SHA, migration chỉ thêm chạy trước + auto-rollback), `tests/perf/order-load.js` (k6 50 VUs, `p95 < 500ms`), `docs/UAT.md` + `docs/HUONG_DAN_{admin,manager,staff}.md`.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high; dùng `zod ^4.6.7`, `zod/v4-mini` ở web.
- Trong `SECURITY DEFINER`, kiểm `current_setting('role', true)` kết hợp `auth.uid() is null` thay vì `current_user`.
- `scripts/check-secrets.mjs` gắn cờ chuỗi kết nối Postgres có mật khẩu kể cả dùng `${VAR}` trong `docker-compose.prod.yml` → tách thành `AUTH_DATABASE_URL` / `REST_DATABASE_URL` / `STORAGE_DATABASE_URL`.
- Script k6 (`tests/perf/order-load.js`) cần khai báo `/* global __ENV, __VU, __ITER */` để qua ESLint `no-undef`.
- Vitest (`apps/web`): `testTimeout: 15000`; `npm run check:lhci` cần chạy ngoài sandbox trên Windows để headless Chrome nối `127.0.0.1:4173`.
- **FIX-CLEANUP:** Toàn bộ bảng kho (`0007_inventory.sql`) dùng cột `item_id` (không phải `inventory_item_id`); khi chạy nhiều `DELETE` trong 1 transaction `SET LOCAL session_replication_role = 'replica'`, phải bọc từng bước bằng `SAVEPOINT` để lỗi 1 bước không làm abort cả transaction (`25P02`).

## Lệnh hay dùng
- `npm run ci` · `npm run create:admin` · `npm run seed:dev` · `npm run test:db` · `npm run test:backup-restore` · `npm run check:rls` · `npm run check:lhci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `python -m graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- [P8+] Cấu hình tài khoản ngân hàng VietQR thật theo chi nhánh và tích hợp adapter HĐĐT thật (VNPT/Viettel/MISA) vào `InvoiceProvider` sau khi chủ quán chốt.
- [G6+] Các mục nâng cao còn mở: G6.2 (xem từng phiên + IP/lịch sử đăng nhập), G6.4 (Storage bucket private tài liệu đính kèm + nhắc sinh nhật), G6.5 (offboarding checklist nhiều bước), G6.6 (thông báo nội bộ Realtime + chuông).

## Vấn đề mở cần người dùng quyết
- Cung cấp thông tin hạ tầng thay cho placeholder: `DOMAIN`, `SERVER_IP`, `DEPLOY_USER`, `SSH_PORT`, `ORG_PLACEHOLDER` (GHCR), `BACKUP_AGE_RECIPIENT`, `OFFSITE_REMOTE` (R2/B2/S3), `ALERT_TELEGRAM_BOT_TOKEN`/`CHAT_ID`, `SMTP_*`, Cloudinary prod.
- Kế toán/luật sư xác nhận toàn bộ `needs_verification = true` trong `legal_params` và mẫu thông báo vi phạm NĐ 356/2025/NĐ-CP trước Go-Live.
- Chốt nhà cung cấp HĐĐT (VNPT/Viettel/MISA), tài khoản VietQR thật theo chi nhánh, ngưỡng duyệt kiểm kê 500.000đ, và thực hiện ký duyệt `docs/UAT.md` + 5/9 mục hạ tầng P9 trên VPS thật.
