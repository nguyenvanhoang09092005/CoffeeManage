# SUPABASE BASELINE AUDIT — CoffeeManage

- **Ngày kiểm toán:** 2026-12-19
- **Phương pháp:** Kiểm toán tĩnh toàn bộ `supabase/config.toml`, 16 file migrations (`0001` → `0016`), `deploy/docker-compose.prod.yml`, `deploy/Caddyfile`, và đối chiếu hạn mức chính thức mới nhất từ `supabase.com`. **Không đọc/in secret, không tắt RLS, không thay đổi DB production.**

---

## 1. Tổng quan Schema & Đối tượng Database

| Đối tượng | Số lượng | Chi tiết |
|---|---:|---|
| **Migrations** | **16** | `0001_foundation.sql` → `0016_admin_complete_g1_g6.sql` |
| **Bảng `public.*`** | **49** | 100% (49/49) đã bật `ENABLE ROW LEVEL SECURITY` |
| **RLS Policies** | **76** | Phân tách 3 vai trò `admin`, `manager`, `staff` + cô lập `branch_id` |
| **Triggers** | **93** | Immutability (`audit_log`, `payroll_periods` locked, `stock_movements`), `updated_at`, rate-limit punch, guard last admin, guard branch delete |
| **Functions / RPC** | **104 `SECURITY DEFINER`** | Nằm trong schema `app.*` (nội bộ, không expose qua PostgREST) và `public.*` (RPC gọi từ client/API) |
| **Materialized Views** | **9** | Schema `reporting.*` (`0009_reports.sql`): `mv_revenue_daily`, `mv_revenue_hourly`, `mv_revenue_by_category`, `mv_top_items`, `mv_cogs_margin_daily`, `mv_labor_cost_monthly`, `mv_inventory_variance_daily`, `mv_attendance_summary_daily`, `mv_invoice_reconciliation_daily` |
| **Realtime Publication** | **4 / 49 bảng** | Chỉ có `orders`, `shifts`, `leave_requests`, `shift_swaps` trong `supabase_realtime` |
| **Replica Identity** | **0 / 49 bảng FULL** | Toàn bộ dùng `DEFAULT` (chỉ gửi PK khi `DELETE`, không gửi `old` row đầy đủ khi `UPDATE`) |
| **Storage Buckets** | **1 private bucket** | `attendance-selfies` (5 MB, JPEG/PNG/WebP), 2 policies trên `storage.objects` (`attendance_selfies_upload_own`, `attendance_selfies_read`) |

---

## 2. Cấu hình Supabase Local vs Self-Host Production

| Tham số | Local (`supabase/config.toml`) | Self-Host Prod (`deploy/docker-compose.prod.yml`) | Đánh giá |
|---|---|---|---|
| Postgres version | 15 | `supabase/postgres:15.8.1.060` | Khớp major 15 |
| `wal_level` | mặc định Supabase | **`replica` (SAI — P0)** | Phải là `logical` để Realtime `postgres_changes` hoạt động |
| `statement_timeout` | mặc định | `15000` ms (15s) | Tốt, khớp Fastify timeout |
| `PGRST_DB_MAX_ROWS` | `100` | `1000` | Lệch giữa local (100) và prod (1000); nguy cơ cắt dữ liệu nếu thiếu phân trang |
| `PGRST_DB_POOL` | mặc định | `20` (acquisition timeout `10s`) | Hẹp nếu dashboard bắn 10 RPC/request |
| `JWT_EXP` | `900` s (15 phút) | `900` s (15 phút) | Tốt |
| `DISABLE_SIGNUP` | `true` | `true` | Lưu ý: trên Supabase Cloud dev từng ghi nhận đang là `false` (`docs/LIVE_TEST_REPORT.md:23`) |
| `HIBP_ENABLED` | `true` | `true` | Tốt |
| `MFA TOTP` | enabled (`max_enrolled_factors = 3`) | enabled | Tốt |
| Realtime image | — | `supabase/realtime:v2.34.43` (0.75 CPU, 512M RAM, `RLIMIT_NOFILE=10000`) | Thiếu `DB_ENC_KEY`, `SEED_SELF_HOST`, `RUN_JANITOR` |

---

## 3. Hạn mức chính thức Supabase Cloud (Nguồn `supabase.com`, tra cứu 2026-12-19)

> Không mặc định số liệu cũ — toàn bộ số liệu dưới đây đối chiếu trực tiếp từ tài liệu chính thức của Supabase.

### 3.1 Hạn mức Supabase Realtime theo gói

| Thông số Realtime | Free Plan (\$0/tháng) | Pro Plan (từ \$25/tháng) | Team Plan (từ \$599/tháng) | Enterprise |
|---|---:|---:|---:|---|
| **Concurrent Connections (Peak)** | 200 | 10,000 | 10,000 | 10,000+ (Custom) |
| **Messages / second** | 100 | 2,500 | 2,500 | 2,500+ (Custom) |
| **Channel Joins / second** | 100 | 2,500 | 2,500 | 2,500+ (Custom) |
| **Channels / Connection** | 100 | 100 | 100 | 100+ (Custom) |
| **Presence Messages / second** | 20 | 1,000 | 1,000 | 1,000+ (Custom) |
| **Broadcast Payload Size** | 256 KB | 3,000 KB | 3,000 KB | 3,000+ KB |
| **Postgres Changes Payload Size** | 1,024 KB | 1,024 KB | 1,024 KB | 1,024+ KB |
| **Monthly Included Messages** | 2,000,000 | 5,000,000 (\$2.50 / 1M vượt mức) | 5,000,000 (\$2.50 / 1M vượt mức) | Custom |

### 3.2 Hạn mức Hạ tầng Supabase Cloud (Database, Connections, Egress, Storage, Auth)

| Thông số | Free Plan | Pro Plan (Default Micro — 1 GB RAM) | Team Plan |
|---|---|---|---|
| **Database Size** | 500 MB (pause sau 7 ngày không hoạt động) | 8 GB included (\$0.125/GB thêm) | 8 GB included |
| **Direct DB Connections** | Shared | 60 (Micro) | 60+ (theo compute add-on) |
| **Pooled Connections (Supavisor)** | Shared | 200 (Micro) | 200+ |
| **Egress (Bandwidth)** | 5 GB / org | 250 GB / org (\$0.09/GB; cached \$0.03/GB) | 250 GB / org |
| **File Storage** | 1 GB / org | 100 GB / org (\$0.0213/GB thêm) | 100 GB / org |
| **Auth MAU** | 50,000 | 100,000 (\$0.00325/MAU thêm) | 100,000 |

### 3.3 Đánh giá mức độ phù hợp cho CoffeeManage
- **Nếu dùng Supabase Cloud Free (dev/staging):** 200 concurrent connections và 2M messages/tháng đủ cho 1–3 quán thử nghiệm, **nhưng không dùng cho production** (pause sau 7 ngày, không có PITR/backup, chỉ 100 msg/s dễ đứt kết nối khi broadcast nhiều bảng).
- **Nếu dùng Supabase Cloud Pro hoặc Self-host VPS:** 10,000 concurrent connections và 5M messages/tháng dư sức cho 50–200 thiết bị POS/KDS/Manager, **miễn là** gom kênh (1–2 channel/client thay vì 10 channel/page) và lọc chặt theo `branch_id` để tránh fan-out toàn hệ thống.

---

## 4. Lỗi phát hiện tại tầng Supabase / Database

### P0 — Critical

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **DB-P0-01** | `deploy/docker-compose.prod.yml:137` | `wal_level=replica` chặn hoàn toàn `supabase_realtime` logical replication trên self-host production. | Đổi sang `wal_level=logical` + `max_replication_slots=10`, `max_wal_senders=10`. |
| **DB-P0-02** | `deploy/docker-compose.prod.yml:262-274` | Service `realtime` (`supabase/realtime:v2.34.43`) thiếu biến bắt buộc `DB_ENC_KEY` (16-byte key mã hóa cấu hình tenant) và cấu hình `SEED_SELF_HOST` / `TENANT_ID`. Container có nguy cơ không khởi tạo được tenant `realtime-dev` dẫn đến fail healthcheck `/api/tenants/realtime-dev/health`. | Bổ sung `DB_ENC_KEY`, `APP_NAME: realtime`, `SEED_SELF_HOST: "true"`, `RUN_JANITOR: "true"` và kiểm thử thực tế với `docker compose up`. |

### P1 — High

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **DB-P1-01** | `supabase/migrations/0001..0016` (`supabase_realtime`) | Chỉ **4/49 bảng** (`orders`, `shifts`, `leave_requests`, `shift_swaps`) nằm trong publication `supabase_realtime`. Toàn bộ các bảng vận hành quan trọng (`payments`, `cash_shifts`, `invoices`, `menu_items`, `menu_categories`, `stock_levels`, `stock_shortages`, `purchase_orders`, `stocktakes`, `attendance_punches`, `attendance_corrections`, `alerts`, `devices`, `payroll_periods`, `payslips`, `profiles`, `manager_action_requests`, `report_refresh_log`) **không phát sự kiện Realtime**. | Tạo migration bổ sung các bảng ưu tiên vào `supabase_realtime` theo lộ trình 5 giai đoạn (xem `REALTIME_GAP_ANALYSIS.md`). |
| **DB-P1-02** | `supabase/migrations/0001..0016` (`REPLICA IDENTITY`) | Không bảng nào đặt `REPLICA IDENTITY FULL`. Với `postgres_changes` có filter `branch_id=eq.<id>`, sự kiện `DELETE` không mang cột `branch_id` trong `old` record nên **không khớp filter** và bị Realtime bỏ qua âm thầm. | Đặt `REPLICA IDENTITY FULL` cho các bảng có khả năng `DELETE` và được subscribe theo `branch_id` (ví dụ `shifts`, `menu_items`, `menu_categories`, `orders`), hoặc chuyển sang soft-delete/status update. |
| **DB-P1-03** | `supabase/migrations/0009_reports.sql:380-435` | 9 Materialized Views chỉ được refresh khi `close_cash_shift` hoặc gọi thủ công `POST /reports/refresh`. Không có lịch refresh định kỳ (`pg_cron` / cron container), khiến dashboard doanh thu trong ca bị cũ cho đến khi đóng ca két. | Bổ sung cơ chế refresh định kỳ (ví dụ mỗi 2–5 phút trong giờ mở cửa hoặc debounce refresh sau thanh toán) + phát Realtime từ `report_refresh_log`. |

### P2 — Medium

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **DB-P2-01** | `supabase/config.toml:12` vs `deploy/docker-compose.prod.yml:233` | `max_rows = 100` ở local config khác với `1000` ở prod, dễ che giấu hoặc gây lỗi bất ngờ giữa dev và prod. | Thống nhất `max_rows = 1000` và bắt buộc mọi query tập lớn phải có pagination/RPC aggregation. |
| **DB-P2-02** | `supabase/migrations/0001_foundation.sql:54-83` (`audit_log`) | Kiểm tra index trên `audit_log`: các truy vấn lọc `GET /admin/audit` lọc theo `(actor, entity, action, at DESC)` và `getUserDetail` lọc theo `(entity, entity_id, at DESC)`. Nếu `audit_log` lớn dần mà thiếu composite index `(entity, entity_id, at DESC)` và `(actor, at DESC)`, truy vấn sẽ chuyển sang Seq Scan. | Xác minh và bổ sung composite index cho `audit_log (entity, entity_id, at desc)` và `audit_log (at desc)`. |
| **DB-P2-03** | `supabase/migrations/0001_foundation.sql:25-52` (`profiles`) | `listUsers` lọc `deleted_at IS NULL` + `branch_id` + `role` + `ORDER BY created_at DESC`. Thiếu partial index `(branch_id, created_at desc) WHERE deleted_at IS NULL` khi mở rộng nhiều chi nhánh. | Bổ sung partial index khi nâng cấp pagination cho `profiles`. |
