# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: **ADMIN-COMPLETE hoàn tất** (`0015_admin_users_and_branches.sql` đã áp dụng lên Supabase thật + `rls_admin_users_branches.sql` PASS, 316/316 unit test + `check:bundle` 187.1 KB + `check:secrets` xanh, `test:live` **19 PASS / 0 FAIL / 0 SKIP**, `e2e_` = 0, tag `admin-done`)
- **Task kế tiếp (đúng 1 việc):** Cấu hình SMTP Supabase cho mail đặt lại mật khẩu, bật Docker chạy `npm run test:db` toàn bộ migration, hoàn tất AUD-005 & chuẩn bị Go-Live VPS thật (P9/P10)
- Cập nhật lần cuối: 2026-12-19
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
- [x] ADMIN-COMPLETE (`admin-done`): `docs/ADMIN_AUDIT.md`, `0015_admin_users_and_branches.sql` (CCCD tách bảng `employee_sensitive_profiles` + trigger chống mất admin cuối + chống xóa chi nhánh có dữ liệu), `/admin/users` đủ vòng đời + buộc đổi MK lần đầu + tab audit + manager read-only `/manager/users`, `/admin/branches` CRUD, `/admin/payroll` tạo kỳ lương, xóa `ModulePlaceholderPage.tsx`, `test:live` 19 PASS / 0 FAIL / 0 SKIP

## Quyết định đã chốt (không hỏi lại)
- Stack: React+Vite+TS / Supabase (Postgres, Auth, Realtime, RLS) / Fastify mỏng / Cloudinary (menu) + Supabase Storage private (nhân sự).
- Tiền: int VND. Giờ: UTC lưu, hiển thị Asia/Ho_Chi_Minh. Tham số luật ở `legal_params` (`needs_verification = true` nếu chưa xác minh).
- Monorepo: npm workspaces (`apps/web`, `apps/api`), Vitest, ESLint flat config, Zod v4 (`^4.6.7`, `zod/v4-mini` ở web), GitHub Actions ghim SHA.
- Auth: tắt signup công khai, mật khẩu ≥12 + HIBP (`supabase/config.toml`), JWT 900s, MFA TOTP. Admin API (`/admin/users`) buộc `admin`+`aal2`+`amr.password` ≤5p + khóa tạm sau 5 lần sai (`429 ACCOUNT_TEMP_LOCKED`).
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
- [AUD-002+] Hoàn tiền mặt cho đơn thuộc ca két đã đóng làm thay đổi số liệu ca đã đóng; nên ghi khoản hoàn vào ca két đang mở.

## Vấn đề mở cần người dùng quyết
- Cung cấp thông tin hạ tầng thay cho placeholder: `DOMAIN`, `SERVER_IP`, `DEPLOY_USER`, `SSH_PORT`, `ORG_PLACEHOLDER` (GHCR), `BACKUP_AGE_RECIPIENT`, `OFFSITE_REMOTE` (R2/B2/S3), `ALERT_TELEGRAM_BOT_TOKEN`/`CHAT_ID`, `SMTP_*`, Cloudinary prod.
- Kế toán/luật sư xác nhận toàn bộ `needs_verification = true` trong `legal_params` và mẫu thông báo vi phạm NĐ 356/2025/NĐ-CP trước Go-Live.
- Chốt nhà cung cấp HĐĐT (VNPT/Viettel/MISA), tài khoản VietQR thật theo chi nhánh, ngưỡng duyệt kiểm kê 500.000đ, và thực hiện ký duyệt `docs/UAT.md` + 5/9 mục hạ tầng P9 trên VPS thật.
