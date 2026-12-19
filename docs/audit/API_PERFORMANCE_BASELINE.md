# API & PERFORMANCE BASELINE — CoffeeManage

- **Ngày đo & kiểm toán:** 2026-12-19
- **Phạm vi:** Fastify API (`apps/api`), Direct Supabase PostgREST/RPC calls (`apps/web`), Bundle & Frontend loading, Database query patterns, và Hạn mức chính thức Supabase.

---

## 1. Kiểm kê API Endpoints (`apps/api`)

Tổng cộng **30 endpoints** trên 7 nhóm route:
- **Health (2):** `GET /health`, `GET /healthz`
- **Admin Users (16):** `GET /admin/users`, `GET /admin/users/export`, `GET /admin/users/action-requests`, `POST /admin/users/action-requests/:id/resolve`, `POST /admin/users/import`, `GET /admin/users/:id`, `POST /admin/users`, `PATCH /admin/users/:id`, `POST /admin/users/:id/{approve,reject,request-action,resend-invite,suspend,lock,unlock,reset-password,force-logout,reset-mfa,offboard}`, `DELETE /admin/users/:id`
- **Admin Branches (4):** `GET/POST /admin/branches`, `PATCH/DELETE /admin/branches/:id`
- **Admin Settings & Audit (5):** `GET/PATCH /admin/settings`, `POST /admin/settings/reveal-default-password`, `POST /auth/check-new-password`, `GET /admin/audit`
- **Payroll (14):** `GET/POST /payroll/contracts`, `GET/POST /payroll/periods`, `GET /payroll/periods/:id/{hours,payslips}`, `POST /payroll/periods/:id/{review,advances,deductions,calculate,approve,lock}`, `GET /payroll/payslips/{me,:id,:id/pdf}`
- **Reports (3):** `GET /reports/summary`, `POST /reports/refresh`, `GET /reports/export`
- **Media (1):** `POST /media/cloudinary-signature`

---

## 2. Số liệu Baseline hiệu năng đo được

### 2.1 Fastify API In-Process Baseline (`GET /healthz`, 200 requests tuần tự qua `app.inject`)
Đo trực tiếp trên `apps/api/dist/app.js` (Node.js Windows, không chạm DB production):

| Chỉ số | Giá trị đo | Ghi chú |
|---|---|---|
| Tổng requests | 200 | 0 lỗi (**Error rate: 0.00%**) |
| Throughput (single-client sequential) | **552.2 req/s** | Framework + helmet + rate-limit + cors overhead |
| **p50 latency** | **0.542 ms** | Rất nhẹ ở tầng Fastify |
| **p95 latency** | **4.681 ms** | — |
| **p99 latency** | **18.339 ms** | — |
| Max latency | 104.096 ms | Cold request đầu tiên (JIT/init) |
| Process RSS Memory | **103.8 MB** | Giới hạn container prod: 512 MB (20.3% usage) |
| V8 Heap Used | **34.5 MB** | Delta sau 200 req: +10.62 MB (trước GC) |

> **Lưu ý về Live Network Latency:** Do audit không tác động DB production và môi trường sandbox không có mạng ra ngoài, latency có Supabase round-trip được tham chiếu từ `docs/LIVE_TEST_REPORT.md` (chạy ngày 2026-12-19 trên Supabase Cloud thật): KDS Realtime end-to-end **721 ms** (<1s target). Chưa có số liệu k6 50 VUs thực tế do `tests/perf/order-load.js` đang gọi sai tên RPC (`create_order_with_items` thay vì `submit_order`).

### 2.2 Frontend Bundle Size Baseline (`npm run check:bundle`)

| Chunk | Raw Size | Gzip Size | Vai trò |
|---|---:|---:|---|
| `vendor-react` | 216.6 KB | **67.4 KB** | Initial JS |
| `vendor-supabase` | 223.9 KB | **59.1 KB** | Initial JS |
| `app-core` | 96.8 KB | **28.8 KB** | Initial JS |
| `vendor-router` | 38.8 KB | **14.0 KB** | Initial JS |
| `vendor-zod` | 27.0 KB | **8.4 KB** | Initial JS |
| `vendor-icons` | 17.9 KB | **6.1 KB** | Initial JS |
| `index.js` | 14.5 KB | **4.4 KB** | Initial JS |
| `index.css` | 35.8 KB | **7.4 KB** | Initial CSS |
| `vendor-query` | 34.9 KB | **10.3 KB** | Lazy (AuthenticatedShell) |
| `feature-admin` | 92.1 KB | **22.4 KB** | Lazy route |
| `feature-reports` + `widgets` | 84.6 KB | **23.8 KB** | Lazy route |
| `feature-operations` | 44.8 KB | **12.2 KB** | Lazy route |
| `feature-scheduling` | 35.8 KB | **9.4 KB** | Lazy route |
| `feature-attendance` | 26.9 KB | **7.1 KB** | Lazy route |
| `feature-inventory` | 19.9 KB | **5.8 KB** | Lazy route |

- **Initial JS:** `188.3 KB` / budget `200 KB` (dư địa **11.7 KB**)
- **Heaviest route (`feature-operations`):** `242.8 KB` / budget `250 KB` (dư địa **7.2 KB**)
- **Total app:** `295.3 KB` / budget `300 KB` (dư địa **4.7 KB**) — **Cảnh báo:** Triển khai Realtime Sync phải thiết kế gọn (<3–4 KB gzip) hoặc tối ưu tách chunk để không vỡ ngân sách 300 KB.

---

## 3. Lỗi hiệu năng, N+1, Pagination, Timeout & Race Conditions

### P0 — Critical

| ID | File & Vị trí | Vấn đề & Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **PERF-P0-01** | `apps/api/src/services/payroll.ts:758-763, 924-945` | **Thiếu pagination trên `attendance_days` & `employment_contracts`**: Truy vấn không dùng `.range()` sẽ bị PostgREST cắt ở `max_rows` (100 local / 1000 prod), gây sai lệch số công & lương khi chi nhánh >35 nhân viên. | Chuyển tổng hợp giờ công theo kỳ sang RPC SQL (`GROUP BY user_id`) hoặc phân trang `.range()`. |

### P1 — High

| ID | File & Vị trí | Vấn đề & Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **PERF-P1-01** | `apps/api/src/services/admin-users-extended.ts:594-606` | **N+1 tuần tự & Request Timeout trong `bulkImportUsers`**: Duyệt `for (const item of validRows)` gọi `await this.createUser(...)` tuần tự. Mỗi user tốn ~6–8 network round-trips (Auth create + profile insert + update + audit + magiclink + SMTP). Chỉ ~15–20 dòng đã vượt `requestTimeout: 15_000 ms` của Fastify (`apps/api/src/app.ts:100`), dù schema cho phép tới 2,000 dòng. | Xử lý theo batch nhỏ có giới hạn concurrency (ví dụ 5) hoặc chuyển sang job bất đồng bộ trả `202 Accepted` + trạng thái tiến độ. |
| **PERF-P1-02** | `apps/api/src/services/admin-users.ts:890-903, 1010-1014` | **In-memory pagination & Hard cap 500 user**: `listUsers()` tải toàn bộ bảng `profiles`, `branches`, `employee_sensitive_profiles`, `employment_contracts` và `auth.admin.listUsers({ page: 1, perPage: 500 })` mỗi lần gọi rồi mới `filter()` + `slice()` trên Node.js. | Chuyển tìm kiếm/lọc/phân trang sang PostgreSQL RPC; cache nhẹ `branches`; lặp trang `auth.admin.listUsers` hoặc đồng bộ `email`/`last_sign_in_at` an toàn. |
| **PERF-P1-03** | `apps/api/src/services/admin-users.ts:526-551` | **2 Network Round-Trips trên mọi API request**: `verifyBearerToken` gọi `supabase.auth.getUser(token)` (HTTP tới GoTrue) + `from('profiles').select(...)` (HTTP tới PostgREST) cho **mọi** request, cộng thêm 150–400ms latency nền khi dùng Supabase Cloud. | Xác thực chữ ký JWT cục bộ bằng JWKS/JWT secret (vẫn kiểm tra `profiles` với micro-cache TTL 5–15s hoặc invalidation qua Realtime khi khóa/đổi role). |
| **PERF-P1-04** | `apps/api/src/services/reports.ts:261-308` | **10 RPC/Query song song + khởi tạo client mới mỗi request**: `GET /reports/summary` tạo `createClient()` mới mỗi lần gọi và bắn 10 HTTP requests đồng thời vào PostgREST (`PGRST_DB_POOL: 20`). 3–4 quản lý mở Dashboard cùng lúc có thể chiếm cạn pool 20 kết nối PostgREST. | Gom 9 RPC báo cáo thành 1 RPC tổng hợp trả JSONB duy nhất (`report_dashboard_bundle`) và tái sử dụng client/header. |
| **PERF-P1-05** | `apps/web/src/features/operations/supabase-operations-client.ts:410-412` | **Extra REST round-trip trên mỗi sự kiện Realtime KDS**: Mỗi `INSERT`/`UPDATE` trên `orders` đều kích hoạt 1 query `loadOrderWithItems(id)` lên PostgREST. Khi 50 máy order giờ cao điểm, mọi màn KDS cùng bắn query đồng thời (thundering herd). | Debounce/batch fetch theo `order_id` hoặc gom payload cần thiết / cache `menu_items` cục bộ để giảm tải PostgREST. |

### P2 — Medium

| ID | File & Vị trí | Vấn đề & Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **PERF-P2-01** | `apps/api/src/services/admin-users-extended.ts:141-175` | **Race Condition (TOCTOU) trong `enforceManagerCreateQuota`**: Đếm `profiles` created_by trong Node.js trước khi insert, không có lock DB. Hai request đồng thời từ cùng Manager có thể vượt hạn mức ngày/tháng. | Đưa kiểm tra quota vào trigger/RPC PostgreSQL kèm `pg_advisory_xact_lock(hashtext(actor_id))`. |
| **PERF-P2-02** | `apps/api/src/app.ts:131-142` | **Rate Limit & Lockout lưu In-Memory**: `@fastify/rate-limit` và `failureTracker` (`routes/admin-users.ts:243`) lưu trong RAM process. Chấp nhận được cho 1 VPS đơn, nhưng mất trạng thái khi restart và không đồng bộ nếu scale >1 replica. | Ghi nhận giới hạn single-instance; nếu scale ngang thì chuyển sang Redis store. |
| **PERF-P2-03** | `apps/web/src/pages/ReportsDashboardPage.tsx:413` | **Polling cố định 60 giây**: Dashboard báo cáo dùng `setInterval(60_000)` gọi `GET /reports/summary` (10 RPC mỗi lần) kể cả khi dữ liệu MV chưa refresh. | Thay bằng Realtime subscribe bảng `report_refresh_log` (chỉ refetch khi MV thực sự vừa refresh). |
| **PERF-P2-04** | `apps/web/src/features/operations/supabase-operations-client.ts:356-373, 455-467, 534-544` | **Hard limit 100 không có pagination UI**: `listOrders`, `listPayments`, `listInvoices` đều `.limit(100)`. Quán đông >100 đơn/ngày sẽ không xem được đơn cũ hơn trong ngày trên Cashier. | Bổ sung lọc theo ngày/ca két hiện tại và cursor pagination. |

### P3 — Low

| ID | File & Vị trí | Vấn đề & Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **PERF-P3-01** | `apps/api/src/services/admin-branches.ts:204-211` & `admin-users.ts:1452-1458` | Kiểm tra dependency khi xóa bằng 5–6 query `COUNT(*)` riêng lẻ qua PostgREST. | Gộp thành 1 RPC PostgreSQL dùng `EXISTS(...)` (dừng ngay khi gặp dòng đầu tiên thay vì `COUNT(*)`). |
