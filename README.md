# CoffeeManage — Cafe ERP Nội Bộ

[![CI](https://github.com/nguyenvanhoang09092005/CoffeeManage/actions/workflows/ci.yml/badge.svg)](https://github.com/nguyenvanhoang09092005/CoffeeManage/actions/workflows/ci.yml)
[![Security Scans](https://github.com/nguyenvanhoang09092005/CoffeeManage/actions/workflows/security.yml/badge.svg)](https://github.com/nguyenvanhoang09092005/CoffeeManage/actions/workflows/security.yml)

Hệ thống quản trị nội bộ cho quán cà phê (**React + Vite + TypeScript + Fastify + Supabase/PostgreSQL**). Đăng ký công khai **luôn tắt**; mọi tài khoản được tạo nội bộ theo phân quyền 3 vai trò (`admin`, `manager`, `staff`), bắt buộc MFA TOTP (AAL2) cho thao tác nhạy cảm và áp dụng Row Level Security (RLS) trên toàn bộ bảng public.

## Tính năng chính

- **Vận hành POS / KDS / Thu ngân (Realtime):** Order từ điện thoại, đồng bộ màn hình pha chế (KDS) theo thời gian thực qua Supabase Realtime, hàng đợi offline tự đồng bộ khi có mạng, thanh toán tiền mặt / VietQR, quản lý ca két, in hóa đơn 58/80mm, adapter hóa đơn điện tử.
- **Sơ đồ bàn theo chi nhánh:** Admin/Quản lý tạo khu vực và bàn, thêm nhanh theo dải tên, xếp hình dạng/vị trí trên canvas, khóa bàn và lưu bố cục theo phiên bản; Order và Thu ngân dùng cùng sơ đồ hoặc danh sách, trạng thái bàn nhận delta realtime.
- **Chấm công & Xếp lịch:** Chấm công theo vị trí GPS & thiết bị đăng ký, xếp lịch tuần chống trùng ca (`btree_gist`), xin nghỉ phép & đổi ca 2 chiều.
- **Quản lý kho (FEFO & BQGQ):** Nhập/xuất theo hạn sử dụng (FEFO), giá vốn bình quân gia quyền, phiếu mua hàng (PO), kiểm kê chênh lệch và cảnh báo thiếu kho (`stock_shortages`).
- **Tính lương tất định & Phiếu lương PDF:** Tính lương từ dữ liệu chấm công và bảng tham số pháp lý `legal_params`, quy trình duyệt `draft → reviewed → approved (admin + AAL2) → locked`, xuất phiếu lương PDF.
- **Báo cáo & Dashboard quản trị:** 9 Materialized Views, cache API 15s + request coalescing, xuất CSV/XLSX có ghi nhận audit.
- **Bảo mật & Tuân thủ:** RLS 52 bảng, mã hóa CCCD AES-256-GCM, nhật ký audit bất biến, quản lý đồng ý dữ liệu cá nhân, PWA cài đặt trên thiết bị di động.

## Công nghệ sử dụng

| Thành phần | Công nghệ |
| --- | --- |
| Frontend (`apps/web`) | React 19, Vite 6, TypeScript 5.8, Tailwind CSS v4, React Router 7, TanStack Query 5, Zod v4, Vite PWA |
| Backend API (`apps/api`) | Fastify 5, TypeScript, `@fastify/helmet`, `@fastify/cors`, `@fastify/rate-limit`, Zod v4 |
| Cơ sở dữ liệu & Auth | Supabase (PostgreSQL 15, Auth + MFA TOTP, Realtime, Private Storage, RLS) |
| Lưu trữ ảnh menu | Cloudinary (signed upload qua API) |
| Kiểm thử & Chất lượng | Vitest, Testing Library, ESLint 9 (flat config), Playwright, k6, Lighthouse CI, Gitleaks, Semgrep, Trivy, OWASP ZAP |

## Cấu trúc thư mục

```text
CoffeeManage/
├── apps/
│   ├── web/                  # Frontend React + Vite + PWA (@cafe-erp/web)
│   │   ├── public/           # Favicon & PWA icons
│   │   └── src/
│   │       ├── auth/         # AuthContext, MFA, phân quyền
│   │       ├── components/   # UI primitives & component dùng chung
│   │       ├── config/       # Env & security headers (CSP)
│   │       ├── features/     # Nghiệp vụ: operations, floorplan, attendance, scheduling, inventory, payroll, reports, privacy, admin-users
│   │       ├── hooks/        # Custom hooks (debounce, ...)
│   │       ├── layouts/      # AppShell & AuthenticatedShell
│   │       ├── lib/          # Guarded actions & tiện ích
│   │       ├── pages/        # Trang theo route (lazy-loaded)
│   │       ├── realtime/     # RealtimeManager & fallback polling
│   │       └── router/       # RoleGuard, route loaders & prefetch
│   └── api/                  # Fastify API mỏng (@cafe-erp/api)
│       └── src/
│           ├── config/       # Parse & validate biến môi trường
│           ├── routes/       # admin-users, admin-branches, admin-settings, media, payroll, reports
│           └── services/     # Auth cache, CCCD crypto, Cloudinary, email, payroll, reports
├── supabase/
│   ├── migrations/           # Migration SQL theo thứ tự (0001..0024)
│   ├── tests/                # Test SQL cho RLS & logic DB
│   └── config.toml           # Cấu hình Supabase local
├── scripts/                  # CI runner, secret scan, bundle budget, DB/RLS/backup tests, seed
├── tests/
│   ├── e2e-live/             # Kiểm thử E2E live & realtime
│   ├── golden/               # Golden fixtures (payroll)
│   └── perf/                 # Kịch bản load test k6 & stepped load / thundering herd
├── deploy/                   # Docker prod, Caddyfile, Dockerfile.api, backup (pg_dump+age+rclone), monitoring
├── docs/                     # Kiến trúc, báo cáo audit/realtime/load test, UAT, hướng dẫn sử dụng
└── .github/                  # Workflows (CI, Security, Deploy), Dependabot, CODEOWNERS, templates
```

## Yêu cầu môi trường

- **Node.js** `>= 20` (CI chạy Node 22)
- **npm** `>= 10`
- **Docker Desktop** (nếu chạy PostgreSQL cục bộ / test backup-restore)
- **PostgreSQL client (`psql` / `pg_dump`)** nếu chạy `test:db` hoặc `test:backup-restore` cục bộ

## Cài đặt và chạy cục bộ

### 1. Cài đặt dependency và tạo `.env`

```powershell
npm ci
Copy-Item .env.example .env
```

Điền các biến cần thiết trong `.env` (tham khảo đầy đủ tại [`.env.example`](.env.example), **không bao giờ commit `.env`**):

| Nhóm biến | Biến chính | Ghi chú |
| --- | --- | --- |
| Supabase | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` | Kết nối Auth, DB & migrations |
| API | `APP_ENV`, `API_HOST`, `API_PORT`, `ALLOWED_ORIGINS`, `WEB_BASE_URL`, `DEFAULT_NEW_USER_PASSWORD` | Chỉ dùng phía server (`apps/api`) |
| Cloudinary & SMTP | `CLOUDINARY_*`, `SMTP_*` | Upload ảnh menu ký số & email mời (trống ở dev sẽ dùng mock) |
| Web (`VITE_*`) | `VITE_APP_ENV`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`, `VITE_ATTENDANCE_SELFIE_ENABLED` | **Chỉ** chứa giá trị công khai |

### 2. Khởi chạy PostgreSQL cục bộ (tùy chọn)

```powershell
docker compose -f docker-compose.dev.yml up -d --wait
```

### 3. Chạy Web & API ở chế độ phát triển

Mở **2 terminal** tại thư mục gốc:

```powershell
# Terminal 1 — Web (http://localhost:5173)
npm run dev:web

# Terminal 2 — API (http://127.0.0.1:3001, health: /healthz)
npm run dev:api
```

### 4. Tạo tài khoản ban đầu

Nạp biến môi trường từ `.env` trước khi chạy:

```powershell
# PowerShell (Windows)
Get-Content .env | Where-Object { $_ -match '^\s*[^#].*=' } | ForEach-Object {
  $name, $value = $_ -split '=', 2
  [Environment]::SetEnvironmentVariable($name.Trim(), $value.Trim(), 'Process')
}
```

```bash
# Bash / macOS / Linux
set -a; source .env; set +a
```

- Tạo Admin đầu tiên (chạy 1 lần, bật MFA TOTP ngay sau lần đăng nhập đầu):
  ```bash
  npm run create:admin
  ```
- Tạo nhanh Manager + Staff cho môi trường dev cục bộ:
  ```bash
  npm run seed:dev
  ```

## Lệnh kiểm thử, build và CI

| Lệnh | Mô tả |
| --- | --- |
| `npm run lint` | Kiểm tra ESLint toàn monorepo |
| `npm run typecheck` | Kiểm tra TypeScript cho `apps/web` và `apps/api` |
| `npm run test` | Chạy toàn bộ unit/integration tests (`web`, `api`, `scripts`) |
| `npm run build` | Build production cho `apps/web` (Vite + PWA) và `apps/api` (`tsc`) |
| `npm run check:bundle` | Kiểm tra ngân sách bundle gzip (initial ≤ 200 KB, route ≤ 260 KB, total ≤ 345 KB) |
| `npm run check:secrets` | Quét lộ secret bằng Gitleaks & kiểm tra biến môi trường phía web |
| `npm run test:db` | Chạy migrations & toàn bộ test SQL/RLS trên PostgreSQL |
| `npm run check:rls` | Kiểm toán bật RLS trên 100% bảng public |
| `npm run test:backup-restore` | Kiểm thử sao lưu & khôi phục dữ liệu trên DB tạm |
| `npm run ci` | Chạy đầy đủ pipeline kiểm tra chất lượng (như GitHub Actions CI) |

## Triển khai Production & Sao lưu

Xem hướng dẫn chi tiết tại:
- Hạ tầng VPS, Cloudflare, Caddy, Docker Compose production: [`deploy/SERVER_SETUP.md`](deploy/SERVER_SETUP.md)
- Sao lưu mã hóa (`pg_dump` + WAL + `age` + `rclone`, RPO ≤ 15 phút / RTO ≤ 30 phút): [`deploy/backup/README.md`](deploy/backup/README.md)
- Hướng dẫn sử dụng theo vai trò: [`docs/HUONG_DAN_admin.md`](docs/HUONG_DAN_admin.md), [`docs/HUONG_DAN_manager.md`](docs/HUONG_DAN_manager.md), [`docs/HUONG_DAN_staff.md`](docs/HUONG_DAN_staff.md)


### Khu vực theo vai trò

Một tài khoản có một vai trò: `/staff/*` cho nhân viên, `/manager/*` cho quản lý, `/admin/*` cho quản trị. Truy cập khu vực khác trả trang 403; không kế thừa quyền mở màn hình của vai trò khác. Màn hình chung về bảo mật được mở qua `/{role}/account`; URL cũ `/account` và `/privacy` chuyển sang khu vực đang đăng nhập.

[Bảng kiểm kê và báo cáo role separation](docs/ROLE_SEPARATION.md) mô tả đủ 54 route. Registry `apps/web/src/router/role-routes.ts` sinh menu/guard/test. API dùng policy tập trung và kiểm tra scope tại service; Supabase dùng RLS/RPC. Staff chỉ mở KDS ở vị trí `barista`, quầy thu ngân ở vị trí `cashier`.

Áp dụng migrations `0025_role_workspaces.sql` và `0026_role_operations.sql` trước khi triển khai web/API. Auth đăng ký phiên bằng `session_id` từ JWT; số thiết bị mặc định lấy từ `app_settings.max_login_devices`. Mỗi người xem/thu hồi phiên của mình, Admin+AAL2 quản lý toàn bộ và cấu hình kiosk. Phiên bị thu hồi mất quyền tại DB và API ngay; UI kiểm tra lại khi focus/online và mỗi 45 giây.

Local QA: đặt `ROLE_WORKSPACE_SEED=1` rồi `npm run seed:dev` trên Supabase localhost để tạo tài khoản giả đủ ba vai trò và vị trí phục vụ/pha chế/thu ngân. Mật khẩu sinh ngẫu nhiên, không commit tài khoản hay thông tin xác thực. `npm run test:role-ui` chạy Playwright với dữ liệu giả, chụp vào `tmp/role-ui/`; bài này không thay thế test Supabase Realtime live.
