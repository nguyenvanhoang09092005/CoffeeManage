# SYSTEM BASELINE AUDIT — CoffeeManage

- **Ngày kiểm toán:** 2026-12-19
- **Phạm vi:** Toàn bộ monorepo CoffeeManage trước giai đoạn triển khai Real-time Synchronization.
- **Trạng thái Git tại thời điểm audit:** Branch `main...origin/main [ahead 8]`, commit HEAD `bcba587` (`test(e2e): add G1-G6 live matrix/approval test, cleanup new tables, update docs`). Tồn tại thay đổi chưa commit ở working tree (`README.md`, `apps/api/src/server.ts`, `apps/api/src/services/reports.ts`, `apps/web/src/components/PwaRegistration.tsx`, `apps/web/src/layouts/AppShell.tsx`, `apps/web/src/main.tsx`, `apps/web/src/pages/StaffPayslipsPage.tsx`, `graphify-out/*`, và các file untracked `apps/api/src/config/load-env.*`, `docs/audit-2026-12-19.md`, `docs/audit/*`). **Không chỉnh sửa hoặc làm mất bất kỳ thay đổi nào trong giai đoạn audit.**

---

## 1. Cấu trúc Repository & Monorepo

| Thành phần | Chi tiết |
|---|---|
| **Workspace manager** | `npm workspaces` (`package.json` root, Node `>=20.0.0`, npm `>=10.0.0`), lockfile `package-lock.json` (529.7 KB). |
| **Workspaces** | `apps/web` (`@cafe-erp/web` — React 19.1 + Vite 6.3 + Tailwind v4 + TypeScript 5.8 + PWA), `apps/api` (`@cafe-erp/api` — Fastify 5.3 + TypeScript 5.8). **Không có `packages/` dùng chung** (types/schemas giữa web và api đang tách rời). |
| **Database & Migrations** | `supabase/config.toml` + `supabase/migrations/` gồm **16 file SQL** (`0001_foundation.sql` → `0016_admin_complete_g1_g6.sql`), 49 bảng `public.*`, 9 materialized views `reporting.*`, 1 private storage bucket (`attendance-selfies`). |
| **Deploy & Infra** | `deploy/docker-compose.prod.yml` (Caddy 2.9 + Fastify API + Supabase self-host stack: Postgres 15.8, GoTrue 2.170, PostgREST 12.2.8, Realtime 2.34.43, Storage 1.19.3, Kong 2.8.1 + Backup container), `deploy/Caddyfile`, `deploy/monitoring/`, `.github/workflows/{ci,security,deploy}.yml`. |
| **Tài liệu & Rules** | `AGENTS.md`, `.agents/rules/graphify.md`, `.agent/skills/cafe-erp-builder/SKILL.md`, `docs/PROGRESS.md`, `docs/LIVE_TEST_REPORT.md`, `docs/SECURITY_REPORT.md`, `docs/UAT.md`, `graphify-out/GRAPH_REPORT.md` (247 files, 2,722 nodes, 6,007 edges, 0 import cycles). |

### Package Scripts (root `package.json`)
- Dev: `dev:web`, `dev:api`, `create:admin`, `seed:dev`
- Quality/CI: `lint`, `typecheck`, `test`, `test:scripts`, `test:db`, `check:rls`, `check:secrets`, `check:bundle`, `check:lhci`, `audit:prod`, `build`, `ci`
- Live/Ops: `diagnose:live`, `test:live`, `cleanup:e2e`, `test:backup-restore`

---

## 2. Kết quả kiểm chứng Baseline thực tế (Evidence)

| Hạng mục | Lệnh chạy | Kết quả thực tế | Ghi chú |
|---|---|---|---|
| **TypeScript Typecheck** | `npm run typecheck` | **PASS** (exit 0) | 0 lỗi ở `@cafe-erp/web` và `@cafe-erp/api`. |
| **Secrets Scan** | `npm run check:secrets` | **PASS** (exit 0) | Quét 45 commits (~17.38 MB), 0 leaks, 0 forbidden web patterns. |
| **Bundle Budget** | `npm run check:bundle` | **PASS** (exit 0) | Initial JS **188.3 KB** (≤200 KB), heaviest route `feature-operations` **242.8 KB** (≤250 KB), total **295.3 KB** (≤300 KB). **Dư địa toàn app chỉ còn 4.7 KB gzip.** |
| **Unit Tests — API** | `npm run test` (`@cafe-erp/api`) | **PASS** (94/94, 18 files, 16.99s) | Toàn bộ unit/route/security tests API xanh. |
| **Unit Tests — Scripts** | `npm run test:scripts` | **PASS** (66/66, 12 files, 9.59s) | Toàn bộ script/config/security-lint tests xanh. |
| **Unit Tests — Web** | `npm run test` (`@cafe-erp/web`) | **FAIL / FLAKY** (162/164 PASS, 2 FAIL, 56.39s) | Timeout 5000ms trong `apps/web/src/pages/reports-dashboard.test.tsx:166` (`findByText('Bạc xỉu')`) khi chạy song song 25 file jsdom. |
| **Prod Dependency Audit** | `npm run audit:prod` | **BLOCKED (Offline)** | Không thể gọi `registry.npmjs.org` trong môi trường sandbox không có mạng (`ENOTFOUND`). Không tuyên bố PASS. |
| **DB / RLS Tests** | `npm run test:db`, `check:rls` | **NOT RUN (No Docker)** | Cần Docker PostgreSQL local; chỉ kiểm toán tĩnh toàn bộ 16 migrations SQL. |

---

## 3. Kiến trúc hệ thống hiện tại

### Luồng dữ liệu hai nhánh (Hybrid Architecture)
1. **Nhánh Direct Supabase (Web → PostgREST / RPC / Realtime / Storage):**
   - `OrderPage`, `KdsPage`, `CashierPage`, `MenuManagePage` (`supabase-operations-client.ts`)
   - `StaffAttendancePage`, `ManagerAttendancePage` (`supabase-attendance-client.ts`)
   - `StaffShiftsPage`, `ManagerSchedulePage` (`supabase-scheduling-client.ts`)
   - `InventoryPage` (`supabase-inventory-client.ts`)
   - `PrivacyPage`, `AdminPrivacyPage` (`supabase-privacy-client.ts`)
2. **Nhánh Fastify API mỏng (Web → `apps/api` → Supabase Service Role / User-scoped RPC):**
   - `/admin/users*` (CRUD, lifecycle, approve/reject, bulk CSV import/export, action-requests)
   - `/admin/branches*` (CRUD chi nhánh)
   - `/admin/settings*`, `/admin/audit`, `/auth/check-new-password`
   - `/payroll/*` (hợp đồng, kỳ lương, giờ công, ứng/khấu trừ, tính/duyệt/khóa lương, PDF phiếu lương)
   - `/reports/{summary,refresh,export}` (9 MV báo cáo + CSV/XLSX)
   - `/media/cloudinary-signature` (ký upload ảnh menu)

---

## 4. Danh sách lỗi tổng hợp (Phân loại P0 / P1 / P2 / P3)

### P0 — Critical

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SYS-P0-01** | `deploy/docker-compose.prod.yml:137` | Postgres chạy với `wal_level=replica`. Supabase Realtime `postgres_changes` bắt buộc `wal_level=logical` để tạo logical replication slot. | Đổi thành `-c wal_level=logical` và bổ sung `max_replication_slots=10`, `max_wal_senders=10` trước khi go-live self-host. |
| **SYS-P0-02** | `deploy/docker-compose.prod.yml:87-91` vs `apps/api/src/config/env.ts:47-73, 145` | Container `api` đặt sai biến môi trường: dùng `HOST`/`PORT` thay vì `API_HOST`/`API_PORT` (API sẽ bind `127.0.0.1:3001` thay vì `0.0.0.0:4000` → fail healthcheck); đặt `TRUST_PROXY: "true"` bị `parseTrustProxy()` throw crash; đặt `SUPABASE_URL: http://kong:8000` bị guard `https://` trong `APP_ENV=production` throw crash. | Đồng bộ tên biến `API_HOST=0.0.0.0`, `API_PORT=4000`, `TRUST_PROXY=uniquelocal,loopback`, cho phép internal `http://kong:8000` hoặc `SUPABASE_INTERNAL_URL`, và bổ sung `SUPABASE_ANON_KEY`, `CCCD_ENCRYPTION_KEY`, `WEB_BASE_URL`, `SMTP_*`. |
| **SYS-P0-03** | `apps/api/src/services/payroll.ts:758-763, 924-945` | Truy vấn `attendance_days`, `employment_contracts`, `advances`, `deductions` không phân trang. PostgREST giới hạn `max_rows` (100 ở `supabase/config.toml:12`, 1000 ở Cloud/Prod `docker-compose.prod.yml:233`). Chi nhánh >35 nhân viên × 31 ngày (>1,085 dòng) sẽ bị **cắt cụt dữ liệu chấm công âm thầm khi tính lương**. | Dùng phân trang `.range()` lặp theo lô (chunk 500–1000 dòng) hoặc chuyển tổng hợp `attendance_days` sang RPC SQL phía PostgreSQL. |

### P1 — High

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SYS-P1-01** | `apps/web/src/App.tsx:116, 130, 142` & `apps/web/src/layouts/AuthenticatedShell.tsx:5-17` | `AuthenticatedShell` tạo `new QueryClient()` bên trong và được mount tách biệt ở 3 nhóm route (`staff`, `manager`, `admin`). Chuyển tab giữa `/staff/*` ↔ `/manager/*` ↔ `/admin/*` làm unmount `AuthenticatedShell` và **xóa sạch toàn bộ TanStack Query cache**. | Đưa `QueryClientProvider` lên cấp cao hơn (trong `App.tsx` bên ngoài `<Routes>` hoặc giữ 1 `AuthenticatedShell` duy nhất). |
| **SYS-P1-02** | `apps/api/src/app.ts:99` & `apps/api/src/routes/admin-users.ts:598-634` & `apps/api/src/services/admin-users-extended.ts:594-606` | `bodyLimit` toàn cục là `102_400` bytes (100 KB), trong khi `POST /admin/users/import` cho phép tới 2,000 dòng (~300+ KB JSON → HTTP 413). Đồng thời `bulkImportUsers` tạo từng user tuần tự (N+1) dễ vượt `requestTimeout: 15_000` ms. | Nâng `bodyLimit` riêng cho route `/admin/users/import` (ví dụ 1 MB), giới hạn batch đồng bộ hoặc chuyển sang background job / xử lý theo lô có concurrency control. |
| **SYS-P1-03** | `apps/api/src/services/admin-users.ts:890-903` & `apps/api/src/routes/admin-users.ts:504` | `listUsers()` tải toàn bộ `profiles`, `employment_contracts`, `employee_sensitive_profiles`, `auth.admin.listUsers({ page: 1, perPage: 500 })` vào RAM rồi mới filter/paginate bằng JS; `GET /admin/users/export` hardcode `{ page: 1, page_size: 100 }` làm cắt cụt file xuất nếu >100 nhân sự và **không ghi `audit_log`** dù comment yêu cầu. | Phân trang/filter tại PostgreSQL (SQL RPC/view), phân trang `auth.admin.listUsers` theo vòng lặp, và ghi `audit_log` cho `GET /admin/users/export`. |
| **SYS-P1-04** | `apps/web/vite.config.ts:59` vs `apps/web/src/App.tsx:113` | `workbox.navigateFallbackDenylist` chặn `/^\/auth\//`, trùng với route SPA `/auth/confirm` (link kích hoạt từ email mời). Khi PWA Service Worker đã cài, mở trực tiếp `/auth/confirm` sẽ không fallback về `/index.html`. | Thu hẹp denylist thành `/^\/supabase\//` hoặc loại trừ `/auth/confirm` khỏi denylist. |
| **SYS-P1-05** | `apps/api/src/server.ts:8` & `apps/api/src/app.ts:219-259` | `server.ts` gọi `buildApp(config)` không truyền `options.healthCheck`, nên `/health` và `/healthz` luôn trả `200 ok` ngay cả khi Supabase/DB chết. | Truyền hàm `healthCheck` kiểm tra kết nối Supabase (với timeout ngắn 2–3s) trong `server.ts`. |
| **SYS-P1-06** | `tests/perf/order-load.js:74` | Script k6 load test gọi RPC `/rest/v1/rpc/create_order_with_items` không tồn tại (RPC thật là `submit_order` với `p_client_key`, `p_table_label`, `p_items`). | Cập nhật script k6 dùng đúng RPC `submit_order` và payload thật. |

### P2 — Medium

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SYS-P2-01** | `apps/api/package.json:17` vs `apps/web/package.json:14` | Lệch phiên bản `@supabase/supabase-js`: API dùng `^2.49.4`, Web dùng `^2.120.1`. | Đồng bộ phiên bản `@supabase/supabase-js` giữa hai workspace để tránh khác biệt hành vi Auth/Realtime/PostgREST. |
| **SYS-P2-02** | `apps/web/src/pages/OrderPage.tsx:196` | `useEffect` đăng ký listener `online`/`offline` đặt cả object `menuQuery` vào dependency array, khiến listener bị gỡ và gắn lại sau mỗi lần render. | Thay `menuQuery` bằng `menuQuery.refetch` ổn định hoặc lưu qua `useRef`. |
| **SYS-P2-03** | `apps/web/src/pages/reports-dashboard.test.tsx:166` | Test bị timeout 5000ms khi chạy song song toàn suite (`npm run test` exit 1). | Tối ưu render/mock hoặc tăng timeout cụ thể cho test tích hợp lazy widget để CI ổn định 100%. |
| **SYS-P2-04** | `apps/api/src/app.ts:278-323` | Khởi tạo 6 instance `createClient(supabaseUrl, serviceRoleKey)` riêng lẻ trong 1 process API. | Dùng chung 1 singleton `serviceClient` truyền xuống các service. |

### P3 — Low

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **SYS-P3-01** | `apps/web/src/pages/CashierPage.tsx:40-41` | Hardcode `DEFAULT_VIETQR_BANK_BIN = '970415'` và `DEFAULT_VIETQR_ACCOUNT = '113366668888'`. | Chuyển sang cấu hình theo chi nhánh trong bảng `branches` hoặc `app_settings`. |
| **SYS-P3-02** | `package.json` (root) | Không có workspace `packages/shared` cho DTO/Zod schema/Realtime event types dùng chung giữa `apps/web` và `apps/api`. | Cân nhắc thêm `packages/shared` ở giai đoạn Realtime chuẩn hóa contract event & types. |
