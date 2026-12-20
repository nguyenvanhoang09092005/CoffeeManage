# CoffeeManage — Performance Audit Report

- **Ngày kiểm toán:** 2026-12-20
- **Môi trường kiểm toán:**
  - Supabase Dev Project: `https://ojvrbiixtejlqqpvhokl.supabase.co` (region `aws-0-eu-west-1`, pooler `aws-0-eu-west-1.pooler.supabase.com:5432`)
  - Database Engine: `PostgreSQL 17.12 on aarch64-unknown-linux-gnu`
  - Fastify API: `@cafe-erp/api` (Node.js v24.14.1, chạy cục bộ `127.0.0.1:3099` nối Supabase live)
  - Phạm vi: Kiểm toán toàn bộ cấu hình DB, chỉ mục, RLS, Realtime publication, Fastify API và kiểm chứng bằng load test tăng tải từng bước (`5 -> 10 -> 20 -> 50 -> 100 VUs`).
- **Nguyên tắc an toàn đã tuân thủ:** Không vô hiệu hóa RLS, không thay đổi semantics thanh toán/kho, không tạo giao dịch tiền thật, không thực hiện thao tác phá hủy, không tự nâng cấp gói tính phí.

---

## 1. Hiện trạng tài nguyên & cấu hình đo thực tế từ PostgreSQL

Các thông số sau được đọc trực tiếp từ `pg_settings`, `pg_stat_database`, `pg_stat_activity`, `pg_stat_statements`, `pg_matviews`, `pg_publication_tables` và `pg_indexes` trên project `ojvrbiixtejlqqpvhokl`:

| Thông số | Giá trị đo thực tế | Nguồn / Ghi chú |
|---|---|---|
| Phiên bản PostgreSQL | `17.12 (aarch64)` | `SELECT version()` |
| `max_connections` | **60** | `pg_settings` (dấu hiệu compute Nano/Micro) |
| `shared_buffers` | **224 MB** (`28672 × 8kB`) | `pg_settings` |
| `effective_cache_size` | **384 MB** (`49152 × 8kB`) | `pg_settings` |
| `work_mem` | **2,184 kB (~2.13 MB)** | `pg_settings` |
| `maintenance_work_mem` | **32 MB** | `pg_settings` |
| `max_worker_processes` / `max_parallel_workers` | **6 / 2** (`per_gather = 1`) | `pg_settings` (CPU chia sẻ) |
| `statement_timeout` | **120,000 ms (120s)** | `pg_settings` |
| Kích thước DB thực tế | **19.81 MB (`19 MB`)** | `pg_database_size('postgres')` |
| Buffer Cache Hit Ratio | **100.00%** (`76.91M` hits / `2,146` reads) | `pg_stat_database` |
| Kết nối nền (idle baseline) | **15 / 60 (25.0%)** | Realtime (7), Supavisor/pgbouncer (3), PostgREST (1), pg_net/pg_cron/exporter (4) |
| Temp files tích lũy | **2,690 files (`5.68 GB`)** | Spill do `work_mem = 2.13 MB` khi Realtime/PostgREST introspection chạy |
| Bảng trong `supabase_realtime` | **21 bảng** | `pg_publication_tables` |
| Materialized Views (`reporting`) | **9 MV (100% populated)** | `pg_matviews` (`refresh_report_views` TB `155 ms`, max `599 ms`) |
| Số index `public` (trước tối ưu) | **149 indexes** | `pg_indexes` |

> **Giới hạn đo lường minh bạch:** Máy cục bộ không cấu hình `SUPABASE_ACCESS_TOKEN` cho Supabase Management API, nên các hạn mức cấp gói (egress/tháng, realtime messages/tháng, giá gói) được đối chiếu với tài liệu chính thức Supabase (chi tiết ở `docs/SUPABASE_CAPACITY_PLAN.md`), tách biệt hoàn toàn với số đo thực tế từ PostgreSQL và load test.

---

## 2. Các điểm nghẽn có bằng chứng đo lường

### Điểm nghẽn 1 (Nghiêm trọng — P0): Bão hòa Shared CPU do Realtime `postgres_changes` Fan-Out
- **Bằng chứng (`pg_stat_statements` delta trong Run 1):**
  - Truy vấn giải mã WAL + kiểm tra RLS của Supabase Realtime (`SELECT wal->>$5 as type...`):
    - **5 VUs:** `17.31 ms` TB (`1.14 s` tổng / 20s) — Realtime `16.9 msgs/s`, `p50 = 640 ms`
    - **10 VUs:** `24.64 ms` TB (`1.92 s` tổng / 20s) — Realtime `77.2 msgs/s`, `p50 = 693 ms`
    - **20 VUs:** `52.72 ms` TB (`4.69 s` tổng / 20s) — Realtime `345.5 msgs/s`, `p50 = 875 ms`
    - **50 VUs:** `142.11 ms` TB (`13.22 s` tổng / 20s, ~66% 1 vCPU) — Realtime `1,382.3 msgs/s`, `p50 = 2,998 ms`, `p95 = 14,497 ms`
    - **100 VUs:** `474.61 ms` TB (`22.78 s` tổng / 20s, vượt 100% shared CPU) — `submit_order` tăng **35 lần** (`6.94 ms -> 239.78 ms`), RPS sụp từ `44.29 -> 22.54`, Realtime `p50 = 8,048 ms` / `p95 = 20,009 ms`.
- **Nguyên nhân gốc:** `postgres_changes` bắt buộc Postgres thực thi chính sách RLS **cho từng subscriber trên từng sự kiện ghi** (`100 subscribers × ~15 writes/s = ~1,500 RLS evals/s`) trên một CPU chia sẻ. Đồng thời 21 bảng nằm trong publication `supabase_realtime` làm tăng tải giải mã WAL.
- **Tác động thứ cấp (Egress):** Ở 50 VUs, riêng Realtime + KDS đọc đã tiêu thụ **29.6 MB trong 20 giây (`1.24 MB/s`)** — nếu duy trì 3.3 giờ sẽ vượt hạn mức `5 GB/tháng` của gói Free.

### Điểm nghẽn 2 (Nghiêm trọng — P0): Cạn kiệt Shared-CPU Burst Credits (Run 2)
- **Bằng chứng:** Khi chạy lượt kiểm thử thứ 2 ngay sau lượt 1 (`task-140`), các mức tải 20–100 VUs bị hạ xung CPU chia sẻ (AWS T-series / shared compute throttling trên Nano/Micro):
  - `20 VUs`: `p95` tăng từ `966 ms` (Run 1) lên `13,836 ms` (Run 2).
  - `50 VUs`: `p50` tăng từ `361 ms` lên `2,628 ms`, `p95` lên `29,820 ms`, RPS giảm từ `44.29 -> 4.96`.
  - `100 VUs`: `p50 = 39,086 ms`, `p95 = 53,310 ms`, RPS = `2.47`, xuất hiện `1 HTTP 5xx`.
- **Ý nghĩa:** Compute chia sẻ (Nano/Micro) chỉ chịu được đỉnh tải ngắn hạn (burst), **không thể gánh tải 20–50+ người dùng liên tục**.

### Điểm nghẽn 3 (Cao — P1): Fastify API `GET /reports/summary` gọi 10 RPC song song không cache & Rate-Limit theo IP
- **Bằng chứng (Run 1 trước tối ưu):**
  - Mỗi request `GET /reports/summary` bắn **10 lời gọi PostgREST song song** (9 RPC báo cáo + 1 truy vấn `report_refresh_log`) dù dữ liệu đọc từ 9 materialized views chỉ thay đổi khi chạy `refresh_report_views()`.
  - `p50 = 860 ms` (5 VUs), `1,041 ms` (10 VUs), `1,138 ms` (20 VUs), `3,921 ms / p95 14,382 ms` (100 VUs).
  - Rate limit `30 req/min` theo IP gây ra `6` lỗi `429` ở 20 VUs, `32` lỗi `429` ở 50 VUs, `14` lỗi `429` ở 100 VUs (trong thực tế quán cà phê, toàn bộ thiết bị dùng chung 1 IP NAT Wi-Fi).

### Điểm nghẽn 4 (Trung bình — P1): Độ trễ mạng Region `eu-west-1` & Pooler Session Mode
- **Bằng chứng:** Độ trễ HTTP nhỏ nhất đo được từ Việt Nam tới `ojvrbiixtejlqqpvhokl.supabase.co` (`aws-0-eu-west-1`, Ireland) là **~230–250 ms/RTT**. Mọi chuỗi tuần tự (như `verifyBearerToken`: `auth.getUser` + `profiles` = 2 RTT) tự động tốn tối thiểu `~480–550 ms` ngay cả khi DB xử lý `< 2 ms`.
- `LIVE_DATABASE_URL` đang dùng cổng `5432` (Supavisor Session mode) thay vì cổng `6543` (Transaction mode).

### Điểm nghẽn 5 (Trung bình — P2): Thiếu chỉ mục trên bảng log & trùng lặp chỉ mục kho
- **Bằng chứng (`pg_indexes` & `pg_stat_user_tables`):**
  - `audit_log` là bảng lớn nhất (`456 kB`, 484+ dòng, tăng liên tục theo mọi thao tác) nhưng **chỉ có `audit_log_pkey (id)`**, không có index trên `at DESC` hay `(entity, at DESC)`.
  - `report_refresh_log` không có index trên `refreshed_at DESC` dù truy vấn `ORDER BY refreshed_at DESC LIMIT 1` chạy trên mọi request báo cáo.
  - `stock_levels` có 2 index giống hệt nhau: `stock_levels_branch_id_item_id_key` (UNIQUE) và `stock_levels_branch_item_idx` (BTREE trùng lặp), gây tốn write I/O trên mỗi lần trừ kho.

---

## 3. Các tối ưu đã triển khai & kết quả kiểm chứng

| Hạng mục tối ưu | File / Migration | Bảo toàn RLS & Semantics | Hiệu quả đo được |
|---|---|---|---|
| **Cache báo cáo có TTL 15s + In-flight Coalescing + Invalidation khi Refresh** | `apps/api/src/services/reports.ts`, `apps/api/src/services/reports.test.ts` | Có — cache key tách theo `role\|branchId\|from\|to`; không cache auth (`verifyBearerToken` luôn kiểm tra live để thu hồi phiên tức thì); xóa sạch cache ngay khi `refreshReports()` thành công. | Tại 10–20 VUs (trước khi DB cạn burst credit): `reports_summary_api` `p50` giảm **31%–37%** (`1,041 -> 657 ms` ở 10 VUs; `1,138 -> 783 ms` ở 20 VUs); API CPU giảm **38%–82%** (`26.25% -> 4.70%` ở 20 VUs, `37.28% -> 7.69%` ở 100 VUs); API RSS giảm `10–15 MB`. `96/96` unit tests API PASS. |
| **Bổ sung index thiếu & xóa index trùng** | `supabase/migrations/0018_performance_indexes.sql` (đã áp dụng lên Supabase dev) | Có — chỉ thêm/xóa index phụ; không đổi constraint, RLS, trigger hay nghiệp vụ kho/thanh toán. | Tạo thành công `audit_log_at_idx`, `audit_log_entity_at_idx`, `report_refresh_log_refreshed_at_idx`; xóa index thừa `stock_levels_branch_item_idx`. |
| **Chuẩn hóa script tải k6 theo RPC thật** | `tests/perf/order-load.js`, `tests/perf/run-stepped-load.mjs` | Có — sửa `create_order_with_items` (không tồn tại) thành `submit_order` (`p_client_key` UUID), không tạo thanh toán thật, dọn sạch dữ liệu test. | Tái lập được kịch bản tăng tải 5→10→20→50→100 VUs cho CI/staging. |

---

## 4. Khuyến nghị tối ưu kiến trúc cho giai đoạn Go-Live (chưa can thiệp trong phiên này)

1. **Chuyển vùng Supabase sang `ap-southeast-1` (Singapore) hoặc tự vận hành VPS tại Việt Nam (`deploy/docker-compose.prod.yml`):** Giảm base RTT từ `~240 ms` xuống `~30–45 ms` (cải thiện ngay `5x–7x` độ trễ p50 của POS/KDS/Auth).
2. **Giảm fan-out Realtime `postgres_changes`:**
   - Chỉ giữ trong `supabase_realtime` các bảng thực sự cần đồng bộ tức thì (`orders`, `cash_shifts`, `stock_shortages`, `alerts`); gỡ các bảng quản trị ít thay đổi khỏi WAL realtime.
   - Ở quy mô > 20 thiết bị/chi nhánh: chuyển KDS/POS sang **Supabase Realtime Broadcast** (hoặc 1 kênh tổng hợp theo chi nhánh + debounce invalidation phía client) để loại bỏ `N × writes` đánh giá RLS trong Postgres.
3. **Chuyển `DATABASE_URL` của backend/worker sang Supavisor Transaction Mode (cổng `6543`)** khi mở rộng đa worker.
4. **Giới hạn payload KDS (`listOrders`):** Mặc định `limit(50)` thay vì `limit(100)` và chỉ chọn trường cần thiết cho màn hình pha chế để giảm ~50% egress KDS.
5. **Điều chỉnh Rate-Limit API theo User ID thay vì chỉ theo IP NAT** (khi triển khai sau Cloudflare/Caddy với `trustProxy = true`) để nhiều quản lý chung Wi-Fi quán không bị chặn `429` oan.
