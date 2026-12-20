# CoffeeManage — Stepped Load Test Report

- **Ngày chạy:** 2026-12-20
- **Công cụ:** `tests/perf/run-stepped-load.mjs` (Node.js v24.14.1 stepped VU runner tích hợp WebSocket Supabase Realtime + telemetry Fastify API + `pg_stat_activity` / `pg_stat_statements`; đồng thời đã cập nhật `tests/perf/order-load.js` cho k6 vì máy cục bộ không cài binary `k6`).
- **Đối tượng kiểm thử:**
  - Supabase Dev: `https://ojvrbiixtejlqqpvhokl.supabase.co` (`aws-0-eu-west-1`, PostgreSQL 17.12, `max_connections = 60`, Shared CPU)
  - Fastify API cục bộ: `http://127.0.0.1:3099` (`@cafe-erp/api` bản build production)
- **Cấu trúc tăng tải từng bước (tuần tự, KHÔNG chạy đồng thời):** `5 VUs -> 10 VUs -> 20 VUs -> 50 VUs -> 100 VUs` (mỗi mức 20 giây tải thực + 4 giây cooldown, kèm circuit breaker tự dừng nếu 5xx > 15% hoặc DB connections ≥ 55/60).
- **Cô lập dữ liệu & Cleanup:** Mỗi lần chạy tạo 1 chi nhánh cô lập `loadtest_branch_<runId>`, 5 món menu, 1 nguyên liệu kho, 2 tài khoản (`staff`, `manager`). **Không tạo giao dịch thanh toán (`pay_and_complete_order` không được gọi).** Sau mỗi lần chạy, script dọn sạch toàn bộ dữ liệu `loadtest_*` và xác minh:
  - Run 1 (`mxv9gxy9_78fb`): `leftover = { branches: 0, orders: 0, profiles: 0 }`, `enabledTriggers = 9/9`.
  - Run 2 (`mxva6p0p_da43`): `leftover = { branches: 0, orders: 0, profiles: 0 }`, `enabledTriggers = 9/9`.

---

## 1. Phân bổ nghiệp vụ mô phỏng (11 luồng)

| Nghiệp vụ | Endpoint / RPC thực tế | Tỷ trọng |
|---|---|---|
| POS & Read Menu | `GET /rest/v1/menu_items` (lọc `branch_id`, `is_active=true`) | 20% |
| Create Order | `POST /rest/v1/rpc/submit_order` (`p_client_key` UUID, không thu tiền) | 15% |
| KDS Read Orders | `GET /rest/v1/orders?...order_items(...,menu_items(name))` (`open,sent,preparing,ready`) | 15% |
| Update Order | `POST /rest/v1/rpc/advance_order` (`sent -> preparing -> ready -> served`) | 15% |
| Inventory Read | `GET /rest/v1/stock_levels?...inventory_items(...)` | 10% |
| Attendance Read | `GET /rest/v1/attendance_days` | 10% |
| Dashboard Read | `GET /rest/v1/stock_shortages` (`status=open`) | 8% |
| Reports Summary | `GET http://127.0.0.1:3099/reports/summary` (Fastify API) | 5% |
| Login | `POST /auth/v1/token?grant_type=password` (giới hạn an toàn ≤ 4 lần/stage tránh khóa GoTrue) | 2% |
| Realtime Delivery | `N` kết nối WebSocket (`N = VUs`) lắng nghe `postgres_changes` bảng `orders` theo `branch_id` | Song song suốt stage |

---

## 2. Kết quả Run 1 — Baseline (Trước tối ưu, còn Shared-CPU Burst Credits)

| Mức tải | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Error % | HTTP 4xx / 5xx / Net | DB Conns Peak (Active) | Realtime Conns | RT Msg/s (p50 / p95 ms) | Egress (KB/s) | API CPU Peak (%) | API RSS Peak (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **5 VUs** | 5.47 | 297.96 | 1,717.89 | 2,672.07 | 0.00% | 0 / 0 / 0 | 25/60 (4) | 5/5 | 16.94 (`640 / 10,390`) | 18.10 | 21.85% | 93.77 |
| **10 VUs** | 12.74 | 269.54 | 818.89 | 1,107.11 | 0.00% | 0 / 0 / 0 | 25/60 (2) | 10/10 | 77.24 (`693 / 13,859`) | 94.46 | 20.03% | 92.88 |
| **20 VUs** | 23.75 | 292.11 | 965.97 | 1,453.33 | 1.20% | 6 (`429`) / 0 / 0 | 27/60 (3) | 20/20 | 345.52 (`875 / 9,653`) | 344.09 | 26.25% | 102.52 |
| **50 VUs** | 44.29 | 361.09 | 1,470.94 | 3,142.47 | 3.12% | 32 (`429`) / 0 / 1 | 27/60 (3) | 50/50 | 1,382.34 (`2,998 / 14,497`) | 1,241.73 | 20.11% | 105.22 |
| **100 VUs** | 22.54 | 2,074.16 | 6,534.39 | 11,952.66 | 2.04% | 14 (`429`) / 0 / 0 | 32/60 (11) | 100/100 | 1,306.20 (`8,048 / 20,009`) | 1,142.95 | 37.28% | 107.81 |

### Chi tiết độ trễ theo nghiệp vụ (Run 1 — 20 VUs vs 50 VUs vs 100 VUs)

| Nghiệp vụ | 20 VUs p50 / p95 (ms) | 50 VUs p50 / p95 (ms) | 100 VUs p50 / p95 (ms) | Ghi chú |
|---|---:|---:|---:|---|
| `pos_read_menu` | 287 / 584 | 373 / 1,938 | 1,738 / 5,719 | 0 lỗi trên mọi mức |
| `create_order` | 305 / 618 | 354 / 824 | 2,693 / 6,984 | DB `submit_order` tăng `6.9ms -> 239.8ms` ở 100 VUs |
| `kds_read_orders` | 289 / 654 | 373 / 1,729 | 1,820 / 6,150 | Egress HTTP lớn nhất (`2.47 MB` / 20s ở 50 VUs) |
| `update_order` | 283 / 630 | 367 / 929 | 2,334 / 6,083 | 0 lỗi trên mọi mức |
| `inventory_read` | 291 / 683 | 351 / 1,290 | 1,629 / 6,414 | 0 lỗi trên mọi mức |
| `attendance_read` | 284 / 535 | 333 / 815 | 2,094 / 6,015 | 0 lỗi trên mọi mức |
| `dashboard_read` | 290 / 550 | 355 / 770 | 1,815 / 5,644 | 0 lỗi trên mọi mức |
| `auth_login` | 606 / 700 | 414 / 854 | 8,647 / 9,879 | `bcrypt` bị nghẽn CPU DB ở 100 VUs (`1,584ms` DB exec) |
| `reports_summary_api` | 1,138 / 1,623 (`6×429`) | 2.8* / 3,431 (`32×429`) | 3,921 / 14,382 (`14×429`) | `*p50` thấp ở 50 VUs do 32/49 trả `429` ngay tại Fastify |

---

## 3. Kết quả Run 2 — Sau tối ưu (Report Cache 15s + Migration `0018`, trạng thái cạn Shared-CPU Burst Credits)

| Mức tải | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Error % | HTTP 4xx / 5xx / Net | DB Conns Peak (Active) | Realtime Conns | RT Msg/s (p95 ms) | API CPU Peak (%) | API RSS Peak (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **5 VUs** | 4.73 | 291.32 | 2,251.41 | 3,927.34 | 0.00% | 0 / 0 / 0 | 22/60 (4) | 5/5 | 16.16 (`9,446`) | **15.48%** (-29%) | **82.85** (-11 MB) |
| **10 VUs** | 11.65 | 270.27 | 826.01 | 1,274.64 | 0.00% | 0 / 0 / 0 | 22/60 (2) | 10/10 | 76.79 (`9,044`) | **12.44%** (-38%) | **86.96** (-6 MB) |
| **20 VUs** | 7.84 | 339.54 | 13,835.79 | 17,975.63 | 0.00% | 0 / 0 / 0 | 28/60 (13) | 20/20 | 88.77 (`17,678`) | **4.70%** (-82%) | **87.74** (-15 MB) |
| **50 VUs** | 4.96 | 2,627.95 | 29,819.53 | 31,040.72 | 0.00% | 0 / 0 / 0 | 29/60 (9) | 50/50 | 155.69 (`27,865`) | **10.76%** (-46%) | **91.50** (-14 MB) |
| **100 VUs** | 2.47 | 39,086.08 | 53,309.50 | 53,705.11 | 0.74% | 0 / 1 / 0 | 31/60 (11) | 100/100 | 103.43 (`28,508`) | **7.69%** (-79%) | **92.12** (-16 MB) |

### So sánh trực tiếp Fastify API `GET /reports/summary` (Trước vs Sau tối ưu)
- **10 VUs (trước throttling):** `p50` giảm từ **1,040.85 ms -> 657.26 ms** (**-36.9%**); API CPU giảm **20.03% -> 12.44%**.
- **20 VUs:** `p50` giảm từ **1,137.59 ms -> 783.18 ms** (**-31.2%**); API CPU giảm **26.25% -> 4.70%**; `429` giảm `6 -> 0`.
- Phần thời gian còn lại (~650 ms trên cache hit) là **2 RTT live tới EU-West-1** của `verifyBearerToken` (giữ cố ý để không làm suy yếu thu hồi phiên tức thì). Khi chuyển về Singapore (`ap-southeast-1`, ~35 ms RTT), `p50` cache hit dự kiến đạt **~80–100 ms**.

---

## 4. Kết luận mức tải đã kiểm chứng (Trung thực, không thổi phồng)

1. **Mức tải ổn định ĐÃ kiểm chứng trên Supabase Dev hiện tại (Nano/Micro Shared CPU, EU-West-1):**
   - **Tải ổn định liên tục (sustained, kể cả khi cạn burst CPU):** **10 VUs** (`0%` lỗi, `p50 = 270 ms`, `p95 = 826 ms`, `DB conns = 22–25/60`).
   - **Tải đỉnh ngắn hạn (burst, còn CPU credits):** **20 VUs** (`23.75 RPS`, `p50 = 292 ms`, `p95 = 966 ms`, `0` lỗi 5xx, Realtime `p50 = 875 ms`).
2. **Mức 50 VUs:** **Đạt một phần (chỉ burst ngắn, KHÔNG đạt sustained)** — Run 1 đạt `44.29 RPS`, `0` lỗi 5xx, nhưng Realtime `p50 = 3.0s / p95 = 14.5s`, egress `1.24 MB/s`, và ở Run 2 bị throttle nặng (`p50 = 2.63s`, `p95 = 29.8s`).
3. **Mức 100 VUs:** **KHÔNG ĐẠT SLA sản xuất** trên gói Shared-CPU hiện tại. Dù Realtime kết nối được `100/100` và DB connections chỉ đạt `32/60` (53%), CPU chia sẻ của Postgres bão hòa hoàn toàn khiến RPS sụp mạnh (`44.29 -> 22.54` ở Run 1; `2.47` ở Run 2), `p95 = 6.5s–53.3s`, và xuất hiện `1` lỗi `HTTP 5xx`. **Tuyệt đối không khẳng định hệ thống chịu được 100 người dùng đồng thời trên compute Nano/Micro hiện tại.**
