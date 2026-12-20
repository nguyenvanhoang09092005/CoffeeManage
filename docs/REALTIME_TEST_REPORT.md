# BÁO CÁO KIỂM THỬ REALTIME END-TO-END — COFFEEMANAGE (SAU KHẮC PHỤC)

- **Ngày thực hiện kiểm thử lại:** 2026-12-20 (`02:43:20Z – 02:45:58Z` / `09:43 – 09:46 ICT`)
- **Công cụ kiểm thử:** Playwright (`playwright-core` + Google Chrome thật, headless) với **2 phiên trình duyệt độc lập** (`BrowserContext A` = Staff, `BrowserContext B` = Manager MFA TOTP) chạy song song
- **Script chạy thực tế:** [`tests/e2e-live/run-realtime-e2e.mjs`](../tests/e2e-live/run-realtime-e2e.mjs)
- **Thư mục ảnh bằng chứng:** [`docs/audit/evidence/realtime/`](audit/evidence/realtime/) (đủ 8/8 ảnh chụp thật sau khi sửa)
- **Kết quả tổng:** **7/7 PASS** (trước khi sửa: **0/7 PASS**) · **0 lỗi console** (trước: 22 lỗi `Maximum call stack size exceeded`) · **0 subscription leak** (`phx_join = 3`, `phx_leave = 3`)

---

## 1. Tổng quan môi trường & So sánh Trước / Sau

### 1.1 Kiểm tra hạ tầng trước & sau kiểm thử

| Thành phần | Trước khi sửa (2026-12-19) | Sau khi sửa (2026-12-20) | Trạng thái |
|---|---|---|---|
| **Web Server (`@cafe-erp/web`)** | HTTP 200 | HTTP **200** (`http://localhost:5173/login`) | PASS |
| **API Server (`@cafe-erp/api`)** | HTTP 200 | HTTP **200** (`http://127.0.0.1:3001/health`) | PASS |
| **Supabase Auth** | HTTP 200 | HTTP **200** (`/auth/v1/health`) | PASS |
| **Supabase Realtime Publication** | Chỉ có 4 bảng (`0017` chưa áp dụng) | **21/21 bảng vận hành** (đã áp dụng `0017_realtime_sync.sql` trên Supabase dev; 0 bảng nhạy cảm) | PASS |
| **Replica Identity** | 4 bảng ở mức `'d'` | 4/4 bảng (`orders`, `shifts`, `menu_items`, `menu_categories`) ở mức **`'f'` (FULL)** | PASS |
| **RLS bảng `public`** | 49/49 | **49/49 bảng bật RLS** (`0` bảng tắt RLS) | PASS |
| **Cleanup DB sau test** | `e2e_* = 0`, 9/9 triggers | Khớp 100% trước/sau (`branches=2, profiles=6, orders=4, payments=4, stock_levels=1, stock_shortages=2, attendance_punches=0, e2e_*=0`), `9/9` immutable triggers | PASS |

### 1.2 So sánh kết quả 7 kịch bản (Trước vs Sau)

| ID | Kịch bản | Trước | Sau | Thời gian Event (UTC) | Thời gian WS nhận (UTC) | Thời gian UI cập nhật (UTC) | Độ trễ UI | Console Errors |
|---|---|---|---|---|---|---|---|---|
| **T2** | POS → KDS | FAIL (`11,005 ms`) | **PASS** | `02:43:20.666Z` | `02:43:21.340Z` | `02:43:22.159Z` | **`1,493 ms`** | `0` |
| **T3** | KDS → POS | FAIL (`10,425 ms`) | **PASS** | `02:43:27.027Z` | `02:43:27.511Z` | `02:43:28.439Z` | **`1,412 ms`** | `0` |
| **T4** | Payment → Dashboard | FAIL (`9,496 ms`) | **PASS** | `02:43:36.563Z` | `02:43:37.190Z` | `02:43:39.893Z` | **`3,330 ms`** | `0` |
| **T5** | Inventory (2 phiên & thiếu hàng) | FAIL (`6,632 ms`) | **PASS** | `02:43:49.528Z` | `02:43:50.293Z` | `02:43:51.813Z` | **`2,285 ms`** | `0` |
| **T6** | Attendance & Phân quyền | FAIL (`8,424 ms`) | **PASS** | `02:44:03.311Z` | `02:44:02.076Z` | `02:44:06.399Z` | **`3,088 ms`** | `0` |
| **T7** | Network Drop & Reconnect | FAIL (`10,080 ms`) | **PASS** | `02:44:17.109Z` | N/A (catch-up) | `02:44:18.282Z` | **`1,173 ms`** | `0` |
| **T8** | Multi-tab & Memory | FAIL (22 call stack) | **PASS** | N/A | N/A | N/A (`phx_join=3, phx_leave=3`) | N/A | **`0`** |

---

## 2. 3 Nguyên nhân gốc đã xác minh & Cách khắc phục

1. **BUG 1 — Realtime Channel Multiplexing & False-Positive Status:**
   - **Nguyên nhân gốc:** `0017_realtime_sync.sql` chưa được áp dụng trên Supabase dev nên `stock_shortages` (và 16 bảng khác) chưa có trong `supabase_realtime`. Khi `rt:ops` đăng ký chung 8 bảng, Supabase trả `system` error làm hỏng toàn bộ `postgres_changes` trên kênh, trong khi `RealtimeManager` không lắng nghe `system` event và vẫn báo giả `connected`.
   - **Khắc phục:**
     - Áp dụng `supabase/migrations/0017_realtime_sync.sql` lên Supabase dev (21/21 bảng vận hành trong `supabase_realtime`, `REPLICA IDENTITY FULL` cho 4 bảng, giữ nguyên 49/49 bảng RLS, không thêm bảng nhạy cảm).
     - Bổ sung lắng nghe `ch.on('system', {}, ...)` trong `apps/web/src/realtime/realtime-manager.ts`: cô lập bảng lỗi (`unavailableTables`) và tự mở lại kênh với các bảng hợp lệ còn lại để 1 bảng lỗi không bao giờ làm chết `orders`; cập nhật `recomputeStatus()` chỉ báo `connected` khi **tất cả** kênh active đều ở trạng thái `subscribed`.
     - Bổ sung tự làm mới Fast MV (`reportsClient.refreshReports()`) có chống chồng chéo trên `ReportsDashboardPage.tsx` khi nhận sự kiện `payments`/`cash_shifts` ở chế độ `preset=today`.

2. **BUG 2 — Reconnect Không Resync:**
   - **Nguyên nhân gốc:** `onOffline()` chỉ đặt `this.offline = true` mà không đóng `entry.channel`. Khi `onOnline()` gọi `resumeChannels(true)`, điều kiện `!e.channel` luôn sai nên kênh không được mở lại và nhánh catch-up resync không bao giờ chạy.
   - **Khắc phục:**
     - Thiết kế lại `onOffline()` / `onOnline()` / `onVisibility()` trong `apps/web/src/realtime/realtime-manager.ts`: đóng và tháo `entry.channel` khi offline, đánh dấu `needsResync = true`, chống kích hoạt trùng `online`/`offline`, và khi `SUBSCRIBED` trở lại chỉ invalidate đúng query keys của các bảng thuộc domain đó (`refetchType: 'active'`) + gọi `domainListeners` (không invalidate toàn bộ cache).

3. **BUG 3 — Multi-tab `Maximum call stack size exceeded`:**
   - **Nguyên nhân gốc (xác minh từ stack trace thật):** Trong `@supabase/supabase-js`, `removeChannel(ch)` gọi `ch.unsubscribe()` → `Channel.leave()` và **gọi đồng bộ** callback `subscribe('CLOSED')`. Do `realtime-manager.ts` gọi `removeChannel(ch)` **trước** khi đặt `entry.channel = null` (ở `subscribe`, `teardown`, và `onVisibility`), điều kiện `entry.channel === ch` vẫn đúng bên trong callback `'CLOSED'` → gọi lại `removeChannel(ch)` đệ quy vô hạn → `RangeError: Maximum call stack size exceeded`.
   - **Khắc phục:**
     - Tạo helper `detachChannel(entry)` luôn đặt `entry.channel = null` **trước** khi gọi `removeChannel(ch)`, kết hợp cờ `callbackDetached` cục bộ cho mỗi channel instance.
     - Gắn `tabId` duy nhất cho từng tab trên `BroadcastChannel` (`r:<tabId>:<domain>`), bổ sung bản tin `H` (đồng bộ trạng thái ban đầu) và `D` (`disconnectAll` / `pagehide`) để nhiều tab follower không ghi đè hoặc rò rỉ consumer của nhau.

---

## 3. Chi tiết kết quả 7/7 kịch bản sau khắc phục

### Test 2: POS → KDS (`PASS`)
- **Thời gian:** Event `2026-12-20T02:43:20.666Z` → WS `orders` `2026-12-20T02:43:21.340Z` (`674 ms`) → UI KDS hiển thị `2026-12-20T02:43:22.159Z` (**`1,493 ms`**, không reload).
- **WS Events:** `3` event `postgres_changes` trên `orders`.
- **Console errors:** `0` · **Network errors:** `1` (`GET /reports/summary ... net::ERR_ABORTED` do Browser B rời trang `/manager/overview` sang `/staff/kds`).
- **Evidence:** `docs/audit/evidence/realtime/01_pos_create_order.png`, `docs/audit/evidence/realtime/02_kds_receive_order.png`.

### Test 3: KDS → POS (`PASS`)
- **Thời gian:** Event `Đã phục vụ` `2026-12-20T02:43:27.027Z` → WS `orders` `2026-12-20T02:43:27.511Z` (`484 ms`) → UI Thu ngân hiển thị `2026-12-20T02:43:28.439Z` (**`1,412 ms`**, không reload).
- **Chống trùng lặp:** Đúng `1` dòng đơn `Bàn 2`, đúng `3` WS event cho 3 bước chuyển trạng thái (`preparing`, `ready`, `served`).
- **Console errors:** `0` · **Network errors:** `0`.
- **Evidence:** `docs/audit/evidence/realtime/03_kds_update_status.png`, `docs/audit/evidence/realtime/04_pos_receive_status.png`.

### Test 4: Payment → Dashboard (`PASS`)
- **Thời gian:** Event thanh toán `2026-12-20T02:43:36.563Z` → WS `payments` `2026-12-20T02:43:37.190Z` (`627 ms`) → Dashboard cập nhật `45.000 đ` `2026-12-20T02:43:39.893Z` (**`3,330 ms`**, không reload).
- **Idempotency:** Replay `pay_and_complete_order` cùng `p_idempotency_key` → `paymentCount = 1`, `totalRevenue = 45.000 VND` (0 trùng).
- **Console errors:** `0` · **Network errors:** `0`.
- **Evidence:** `docs/audit/evidence/realtime/05_dashboard_update.png`.

### Test 5: Inventory (`PASS`)
- **Thời gian:** Event nhập/hao hụt `2026-12-20T02:43:49.528Z` → WS `stock_levels`/`stock_shortages` `2026-12-20T02:43:50.293Z` (`765 ms`, `6` event trên 2 phiên) → Cả Browser A và Browser B tự đồng bộ `700 ml` tại `2026-12-20T02:43:51.813Z` (**`2,285 ms`**, không reload), hiển thị cảnh báo thiếu hàng (`< 1000 ml`).
- **Console errors:** `0` · **Network errors:** `0`.
- **Evidence:** `docs/audit/evidence/realtime/06_inventory_update.png`.

### Test 6: Attendance & Phân quyền (`PASS`)
- **Thời gian:** Event chấm công `2026-12-20T02:44:03.311Z` → DB `attendance_punches = 1` → WS `attendance_punches`/`devices`/`alerts` (`2` event) → Manager UI tự cập nhật không reload tại `2026-12-20T02:44:06.399Z` (**`3,088 ms`**).
- **Bảo mật & RLS:** Staff bị chặn `/manager/attendance`, `/admin/payroll` (`403`) và bị RLS chặn truy vấn `employee_sensitive_profiles`, `audit_log`.
- **Console errors:** `0` · **Network errors:** `0`.

### Test 7: Reconnect & Resync (`PASS`)
- **Thời gian:** Offline badge `disconnected` (`2 ms`), Online tại `2026-12-20T02:44:17.109Z` → Reconnect badge `connected` (`157 ms`) → Đơn `Bàn 5` (tạo lúc Browser B offline) tự resync lên KDS không reload tại `2026-12-20T02:44:18.282Z` (**`1,173 ms`**).
- **Console errors:** `0` · **Network errors:** `0`.
- **Evidence:** `docs/audit/evidence/realtime/07_reconnect.png`, `docs/audit/evidence/realtime/08_connection_status.png`.

### Test 8: Multi-tab & Memory (`PASS`)
- **WebSocket & Subscription:** `Tab1 WS sockets = 8`, `Tab2 WS sockets = 1`, `Tab3 WS sockets = 0` (leader-tab lock hoạt động đúng). Trong 21 lượt chuyển trang SPA: **`phx_join = 3`, `phx_leave = 3`** (0 rò rỉ subscription), tổng `81` API requests.
- **Bộ nhớ:** JS Heap `20.92 MB → 22.93 MB` (`+2.01 MB`).
- **Console errors:** **`0`** (giảm từ `22` lỗi `Maximum call stack size exceeded`) · **Network errors:** `0`.

---

## 4. Danh mục ảnh bằng chứng (`docs/audit/evidence/realtime/`)

| STT | Tệp ảnh | Nội dung chứng minh |
|---|---|---|
| 1 | [`01_pos_create_order.png`](audit/evidence/realtime/01_pos_create_order.png) | POS (Browser A) tạo đơn `Bàn 2` (`45.000 đ`), badge `Trực tuyến` |
| 2 | [`02_kds_receive_order.png`](audit/evidence/realtime/02_kds_receive_order.png) | KDS (Browser B) tự nhận đơn `Bàn 2` sau `1,493 ms` không reload |
| 3 | [`03_kds_update_status.png`](audit/evidence/realtime/03_kds_update_status.png) | KDS (Browser B) chuyển trạng thái `Đang pha` → `Sẵn sàng` → `Đã phục vụ` |
| 4 | [`04_pos_receive_status.png`](audit/evidence/realtime/04_pos_receive_status.png) | POS Thu ngân (Browser A) tự nhận đúng 1 đơn `Bàn 2` sau `1,412 ms` không reload |
| 5 | [`05_dashboard_update.png`](audit/evidence/realtime/05_dashboard_update.png) | Dashboard Quản lý (Browser B, `Hôm nay`) tự cập nhật `45.000 đ` sau `3,330 ms` không reload |
| 6 | [`06_inventory_update.png`](audit/evidence/realtime/06_inventory_update.png) | Kho nguyên liệu tự đồng bộ `700 ml` trên cả 2 phiên sau `2,285 ms` và hiện cảnh báo dưới mức tối thiểu |
| 7 | [`07_reconnect.png`](audit/evidence/realtime/07_reconnect.png) | KDS (Browser B) tự reconnect (`157 ms`) và resync đơn `Bàn 5` sau `1,173 ms` không reload |
| 8 | [`08_connection_status.png`](audit/evidence/realtime/08_connection_status.png) | Badge trạng thái kết nối Realtime (`Trực tuyến`) trên header |

## Sau OPT-P2 — OPT-P3 Bước 0

Live dev `2026-12-20T09:46:59Z–09:53:00Z`: **10/10 PASS**, publication đúng `alerts,cash_shifts,orders,report_refresh_log,stock_shortages`. Runner `tests/e2e-live/run-realtime-e2e.mjs`, kết quả thô ở `tmp/realtime-e2e-results.json` (fixture tổng hợp). TLS cleanup xác minh bằng CA Supabase chính thức qua `NODE_EXTRA_CA_CERTS`; không tắt xác minh TLS.

| Test | Kết quả | Thời gian / bằng chứng |
|---|---|---|
| RT-SEC-08 | PASS | Đúng 5 bảng trước/sau |
| T2 POS→KDS | PASS | 2.570ms; orders WAL |
| T3 KDS→Cashier | PASS | 1.388ms, 1 dòng đơn |
| T4 Thanh toán→Dashboard | PASS | 4.691ms; replay vẫn 1 payment 45.000 VND |
| T5 Kho 2 phiên | PASS | 41.864ms; 700ml tự hiện, 0 WAL stock_levels; polling |
| T6 Chấm công | PASS | 39.102ms; 1 punch, Manager tự thấy, role/RLS chặn |
| T7 Reconnect | PASS | Resync 642ms |
| T8 Multi-tab | PASS | 85 requests/14 navigation; heap +1,2MB |
| MENU-POLL | PASS | 44.962ms, không cần reload |
| RT-SEC-06 | PASS | UI 45.349ms gồm mạng/render; API từ chối ngay sau khóa |

T5/T6/menu chấp nhận polling ≤45s + 10s dung sai, không đòi event từ bảng đã prune. Trong lần đo T5 hiện cả hai UI trước bước reload kiểm tra bổ sung; runner cuối đã bỏ reload bổ sung để tránh che dữ liệu cũ. T6 không yêu cầu staff có kênh Realtime khi domain chỉ polling. Sửa thiếu fallback kho staff bằng `Boolean(branchId)||isAdmin`. Thu hồi khi tab ẩn sẽ kiểm khi focus, không cam kết timer nền bị browser throttle.

Cleanup: 0 e2e branches/profiles/authUsers/menuItems/orders; 9/9 trigger phục hồi; số business rows về baseline trước test. Không chạy tải trong bước này.

CI PASS: 180 web, 98 API, 70 scripts, 556 SQL assertions + concurrency, RLS49. Budget theo duyệt: initial200KB/route250KB/total330KB. Admin users/payroll tách riêng; build initial185,2KB, route nặng nhất235,1KB, total297,9KB. Không suy ra độ trễ <1,5s ở 20 VUs từ các test chức năng này.

## Sau OPT-P3 — OPT-P4 Bước 1: hiệu chỉnh Realtime delivery

Runner cũ `tests/perf/run-stepped-load.mjs` đặt mốc gửi trước HTTP `submit_order` nhưng ghi **mọi** callback `orders` (INSERT và các UPDATE tiếp theo) vào cùng mẫu từ lúc tạo đơn. Vì vậy một UPDATE đến sau đó bị tính như độ trễ INSERT. Runner cũng không lưu `commit_timestamp` của Realtime và không đo clock skew DB/local.

Đã chạy đúng **một** phiên Realtime-only `mxvrqq6e_4610` (`2026-12-20T11:34:35Z–11:38:59Z`), gồm 5/10 VU ở nhịp gần 1 đơn/phút/VU và 5/10 VU ở nhịp test 1 đơn/giây/VU. Mỗi pha có 9 mẫu `SELECT clock_timestamp()` trước/sau; DB chậm hơn đồng hồ máy khoảng **2,755 giây**, ổn định trong các pha (p95 RTT truy vấn clock 0,23–0,32s). Độ trễ hiệu chỉnh = giờ nhận máy − `commit_timestamp` DB + offset DB-local; chỉ lấy **event INSERT đầu tiên của mỗi order**.

| Nhịp | VU | Đơn | Event đo / coverage | p50 đã hiệu chỉnh | p95 đã hiệu chỉnh |
|---|---:|---:|---:|---:|---:|
| ~1 đơn/phút/VU | 5 | 5 | 5/5 (100%) | 552,11ms | 1.283,11ms |
| ~1 đơn/phút/VU | 10 | 10 | 10/10 (100%) | 423,54ms | 653,04ms |
| Tốc độ test 1 đơn/s/VU | 5 | 126 | 126/126 (100%) | 408,10ms | 654,10ms |
| Tốc độ test 1 đơn/s/VU | 10 | 261 | 261/261 (100%) | 383,11ms | 657,11ms |

**Kết luận:** đây là lỗi đo, không phải Realtime delivery bị trễ 20 giây. Các giá trị 20–24 giây trong `LOAD_TEST_REPORT_V2` cũ bị phóng đại do tính cả UPDATE sau thời điểm tạo order; E2E hai trình duyệt 0,5–0,7s phù hợp với p50/p95 đã hiệu chỉnh. Đã sửa runner để ghép theo `id` hoặc `client_key`, chỉ tính INSERT đầu tiên và dùng `commit_timestamp`; không cần sửa hệ thống Realtime. Cleanup phiên này: `branches=0`, `orders=0`, `profiles=0`, `auth_users=0`. Raw: `tmp/OPT_P4_REALTIME_CALIBRATION.json`.

## Sau OPT-P4 Bước 2 — bỏ refresh thủ công

Đã grep toàn bộ UI: bỏ nút **Làm mới** ở Audit Log, Chi nhánh, Nhân sự, Cài đặt, Kho và nút **Làm mới số liệu** trên banner dashboard. Không có `F5`, `location.reload()` hay nút tải lại trong luồng nghiệp vụ; chữ “tải lại” còn lại chỉ là hướng dẫn lỗi MFA, không phải thao tác.

| Màn hình | Cơ chế tự cập nhật | Mốc hiển thị |
|---|---|---|
| Audit Log / Chi nhánh / Cài đặt | focus/online + polling visible 45s | `Tự cập nhật · hh:mm:ss` |
| Nhân sự | `admin` Realtime + fallback 45s/focus | `Tự cập nhật · hh:mm:ss` |
| Kho | `ops` Realtime + fallback 45s/focus | `Tự cập nhật qua Realtime/fallback · hh:mm:ss` |
| Báo cáo | `report_refresh_log`/`orders` Realtime + fallback | `Cập nhật hh:mm:ss` |

`useRefreshFallback` phát sự kiện trạng thái và `BackgroundSyncIndicator` hiển thị nhỏ “Đang đồng bộ…” khi refetch nền, không che nội dung. Nút `Thử lại` chỉ còn trong banner lỗi để khôi phục request thất bại, không phải refresh định kỳ. Fallback dừng khi tab ẩn và chạy lại khi focus/online.

## Sau OPT-P4 Bước 3 — chống stale refetch ghi đè order/KDS

Thêm `mergeOrdersByUpdatedAt` và `mergeOrderEvent`: merge theo `id`, chỉ nhận dòng có `updatedAt` mới hơn hoặc bằng cache hiện tại. KDS và danh sách order cashier dùng cùng utility cho kết quả refetch; callback Realtime và mutation advance cũng qua utility trước khi sort/render. Một response cũ không thể đưa trạng thái đơn từ `ready` về `preparing`.

Test web `order-merge.test.ts` gửi hai response đảo thứ tự và xác nhận UI giữ `ready`; bộ KDS E2E tiếp tục PASS 5/5.

## Sau OPT-P4 Bước 4 — rà dispatcher/guard

`docs/OPT_P4_WRITE_GUARD_AUDIT.md` liệt kê toàn bộ RPC và CRUD ghi. `run_data_retention_job` đã được thêm vào dispatcher qua migration `0022`; SQL test xác nhận replay cùng key một run và payload đổi bị từ chối. Mọi client feature vẫn được bọc `guardWriteClient`; CRUD trực tiếp được ghi rõ là client coalescing + RLS/API guard, không tự retry.
