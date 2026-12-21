# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)
## Trạng thái
- Phase hiện tại: **ROLE-SEPARATION trên `feat/role-separation`: 54 route riêng, guard/menu theo vai trò, session/RLS/private topic `0025` + workflow quản lý `0026`; kiểm thử và báo cáo tại `docs/ROLE_SEPARATION.md`**
- **Task kế tiếp (đúng 1 việc):** Kiểm chứng Supabase live hai thiết bị (realtime/presence/version/thu hồi phiên), tải đồng thời và cấu hình thiết bị theo khu vực; hoàn thiện refinements trong `ROLE_SEPARATION.md`.
- Cập nhật lần cuối: 2026-12-21 · Backup `backup/before-role-separation-20261221`; PostgreSQL 18 tạm riêng cổng 55439, chưa áp migration lên hosted DB; Playwright dùng dữ liệu giả; không đánh dấu live PASS. CI cục bộ PASS (370web/122API/74script/651SQL/RLS54/concurrency22), backup54+sentinel PASS; UI giả lập 208 route-device PASS, initial JS188.8KB; xem báo cáo trước deploy.
## Checklist phase
- [ ] ROLE-SEPARATION: triển khai cục bộ + CI/RLS/UI xong; còn acceptance Supabase live và refinements trong báo cáo.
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
- [x] PERF-LOADTEST: `0018_performance_indexes.sql` + cache `/reports/summary` (15s TTL + coalescing + refresh invalidation, `96/96` API tests), `tests/perf/run-stepped-load.mjs` + `order-load.js` (`submit_order`), kiểm chứng ổn định **10 VUs sustained / 20 VUs burst** trên Nano/Micro EU-West-1 (chưa đạt 100 VUs do Shared-CPU & Realtime `postgres_changes` fan-out), `docs/{PERFORMANCE_AUDIT,LOAD_TEST_REPORT,SUPABASE_CAPACITY_PLAN}.md`
- [x] PHASE1-REAUTH-DELETE: bỏ gate mật khẩu 5 phút khỏi admin/manager writes và payroll approve/lock (vẫn giữ role + AAL2 + RLS/audit), thêm `ConfirmDeleteDialog` cho mọi nút xóa dữ liệu ở nhân sự, chi nhánh và lịch; `96/96` API + `176/176` web tests, typecheck/build/lint xanh (`phase1-reauth-delete-done`)
- [x] OPT-P0: `DB_AUDIT_BEFORE_CLEANUP.md`; live READ ONLY 49 bảng/9 MV/169 index/96 function/93 trigger/68 policy/21 Realtime; refs+nút+route AAL2+2 test web mới; `npm run ci` PASS (176 web/96 API/69 scripts/553 SQL/RLS49); chưa DROP
- [x] OPT-P2: `0019` dev 21→5 publication (orders/cash_shifts/stock_shortages/alerts/report_refresh_log), fallback 30–45s+focus, 6 đơn fixture dọn sạch; export audit+manager stale test; `REALTIME_PRUNING.md`; CI 180web/98API/69scripts/556SQL/RLS49 PASS
- [x] OPT-P3: B0 regression/polling45s + bundle330/admin split; B1 update/refresh; B2 guarded writes; B3 API RTT/limits; B4 1 lần tải5/10/20 (20 VU p95 584,73ms, 0 5xx, DB25/60, herd PASS, cleanup 0/9)
- [x] OPT-P4: B1 calibration + B2 auto-refresh + B3 stale-merge + B4 write guard audit/0022 retention dispatcher
- [x] OPT-P5: Chuyển trang tức thì + navigation performance (prefetch khi hover/focus/touch; 188/188 web tests, initial 187.3KB gzip, route nặng nhất 237.6KB)
- [x] HOTFIX-ADMIN-USERS + OPTIMIZE-PROJECT: CORS preflight PATCH/DELETE; dọn `ci.log`/`.lighthouseci`, `.dockerignore`/`.gitattributes`, debounce search + memo `AdminUsersPage`/`InventoryPage`, graceful shutdown API, `.github/` templates & `README.md` (189 web/110 API/74 scripts PASS)
- [ ] FLOORPLAN: `0024` thêm khu vực/bàn/trang trí, backfill đơn cũ, RLS + RPC lưu nguyên tử; `/manager/floorplan`, Order/Thu ngân dùng cùng canvas và lựa chọn dạng danh sách; load runner đo delta bàn/layout và dọn fixture; SQL/RLS0024 22/22 PASS trong role-separation; còn đo tải live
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
- [P8+] VietQR/HĐĐT thật chờ chủ quán; retention `audit_log` chờ kế toán/luật sư, KHÔNG tự chọn thời hạn. Bundle còn ~5KB tổng; probe tách admin tạo dư địa route ~18,8KB, chưa đạt 15KB dư địa tổng.
- [Tạm hoãn, làm sau chuỗi tối ưu] SMTP/Docker hạ tầng/`DEFAULT_NEW_USER_PASSWORD`/`WEB_BASE_URL`, G6.2/G6.4/G6.5/G6.6 và Go-Live VPS thật (P9/P10); DB test tạm đã chạy cho CI.
## Vấn đề mở cần người dùng quyết
- Cung cấp sau chuỗi tối ưu: `DOMAIN`, `SERVER_IP`, `DEPLOY_USER`, `SSH_PORT`, `ORG_PLACEHOLDER` (GHCR), `BACKUP_AGE_RECIPIENT`, `OFFSITE_REMOTE` (R2/B2/S3), `ALERT_TELEGRAM_BOT_TOKEN`/`CHAT_ID`, `SMTP_*`, Cloudinary prod.
- Kế toán/luật sư xác nhận toàn bộ `needs_verification = true` trong `legal_params` và mẫu thông báo vi phạm NĐ 356/2025/NĐ-CP trước Go-Live.
- Chốt nhà cung cấp HĐĐT (VNPT/Viettel/MISA), tài khoản VietQR thật theo chi nhánh, ngưỡng duyệt kiểm kê 500.000đ, và thực hiện ký duyệt `docs/UAT.md` + 5/9 mục hạ tầng P9 trên VPS thật.
