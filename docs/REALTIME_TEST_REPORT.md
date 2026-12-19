# BÁO CÁO KIỂM THỬ REALTIME END-TO-END — COFFEEMANAGE

- **Ngày thực hiện:** 2026-12-19 (17:50 – 17:54 ICT / `10:50:00Z – 10:54:32Z`)
- **Công cụ kiểm thử:** Playwright (`playwright-core` + Google Chrome thật, headless) với **2 phiên trình duyệt độc lập** (`BrowserContext A` = Staff, `BrowserContext B` = Manager MFA TOTP) chạy song song
- **Script chạy thực tế:** [`tests/e2e-live/run-realtime-e2e.mjs`](../tests/e2e-live/run-realtime-e2e.mjs)
- **Thư mục ảnh bằng chứng:** [`docs/audit/evidence/realtime/`](audit/evidence/realtime/) (đủ 8/8 ảnh chụp thật)
- **Nguyên tắc báo cáo:** Ghi nhận trung thực 100% kết quả chạy thực tế. Không tự ghi PASS khi chưa đạt; không chỉnh sửa kết quả để làm đẹp báo cáo.

---

## 1. Tổng quan kết quả & Chuẩn bị môi trường

### 1.1 Kiểm tra hạ tầng trước khi test

| Thành phần | Kết quả kiểm tra thực tế | Trạng thái |
|---|---|---|
| **Web Server (`@cafe-erp/web`)** | `GET http://localhost:5173/login` → HTTP **200** | PASS |
| **API Server (`@cafe-erp/api`)** | `GET http://127.0.0.1:3001/health` → HTTP **200** (`{"status":"ok","env":"development","checks":{"api":"ok"}}`) | PASS |
| **Supabase Auth & PostgREST** | `npm run diagnose:live` **14/14 PASS**; `GET /auth/v1/health` → HTTP **200** | PASS |
| **Supabase Realtime Publication** | `pg_publication_tables (supabase_realtime)` trên DB live **chỉ có 4 bảng**: `leave_requests`, `orders`, `shift_swaps`, `shifts` (**chưa áp dụng `0017_realtime_sync.sql`**) | CẢNH BÁO / LỆCH CẤU HÌNH |
| **Replica Identity** | `orders`, `shifts`, `menu_items`, `menu_categories` đều ở mức `'d'` (default, chưa `'f'` full) | CẢNH BÁO / LỆCH CẤU HÌNH |
| **Tài khoản & Dữ liệu thử nghiệm** | Tạo cô lập bằng `provisionE2eFixtures()` (prefix `e2e_`): 2 chi nhánh test, 5 user (`admin`, `manager` MFA TOTP, `staff`, `staff2`, `inactive`), món `e2e_Latte_*`, nguyên liệu `e2e_SuaTuoi_*`, ca két test; **không giao dịch tiền thật** | PASS |
| **Trạng thái DB trước & sau test (Cleanup)** | Trước test: `branches=2, profiles=6, orders=4, payments=4, stock_levels=1, stock_shortages=2, attendance_punches=0, e2e_*=0`. Sau `cleanup:e2e`: khớp chính xác 100%, `e2e_*=0`, `9/9` immutable triggers hoạt động | PASS |

### 1.2 Tóm tắt kết quả 7 kịch bản kiểm thử

| ID | Kịch bản | Kết quả tổng | Thời gian cập nhật | Điểm đạt (Non-realtime / Nghiệp vụ) | Lỗi thực tế ghi nhận |
|---|---|---|---|---|---|
| **T2** | POS → KDS | **FAIL** | Timeout `11,005 ms` | POS tạo đơn 200 OK | KDS không tự nhận đơn không reload (`WS postgres_changes = 0`) |
| **T3** | KDS → POS | **FAIL** | Timeout `10,425 ms` | KDS đổi trạng thái 200 OK | POS Thu ngân không tự nhận đơn `served` không reload |
| **T4** | Payment → Dashboard | **FAIL** | Timeout `9,496 ms` | **Thanh toán 45.000đ & Idempotency PASS** (0 trùng, không cộng 2 lần) | Dashboard không tự cập nhật doanh thu không reload (`WS = 0`) |
| **T5** | Inventory (2 phiên & thiếu hàng) | **FAIL** | Timeout `6,632 ms` | **DB tồn kho 700ml & UI cảnh báo thiếu hàng (sau reload) PASS** | 2 phiên không tự đồng bộ tồn kho không reload (`WS = 0`) |
| **T6** | Attendance & Phân quyền | **FAIL** | Timeout `8,424 ms` | **RoleGuard 403 & RLS bảng nhạy cảm PASS** | Punch chưa ghi DB (`punches=0`) và Manager không nhận realtime (`WS = 0`) |
| **T7** | Network Drop & Reconnect | **FAIL** | Timeout `10,080 ms` | Badge chuyển `disconnected` (`3 ms`) → `connected` (`4 ms`) | Không resync đơn `Bàn 5` sau khi có mạng lại |
| **T8** | Multi-tab & Memory | **FAIL** | N/A | Request ổn định (`84` req / 21 lượt chuyển), Heap `+2.42 MB` | **22 lỗi console `Maximum call stack size exceeded`** khi mở 3 tab + chuyển trang SPA |

---

## 2. Phân tích nguyên nhân gốc (Root Cause Analysis — Đã xác minh trực tiếp)

Qua việc ghi trực tiếp khung WebSocket (`framesent` / `framereceived`) kết nối tới `wss://ojvrbiixtejlqqpvhokl.supabase.co/realtime/v1/websocket`, đã xác định được **3 nguyên nhân kỹ thuật gốc**:

1. **Multiplexing kênh chung làm hỏng cả bảng `orders` khi DB chưa chạy `0017_realtime_sync.sql` (Nguyên nhân T2, T3, T4, T5, T6):**
   - `RealtimeManager` gộp 8 bảng vào chung 1 kênh `rt:ops:<branchId>` (`orders`, `payments`, `cash_shifts`, `invoices`, `menu_items`, `menu_categories`, `stock_levels`, `stock_shortages`).
   - Do `0017_realtime_sync.sql` chưa được áp dụng lên Supabase live, 7/8 bảng chưa nằm trong publication `supabase_realtime`.
   - Khung thực tế nhận từ Supabase Realtime server:
     - `phx_reply` trả `{"status":"ok","response":{"postgres_changes":[...]}}` → `supabase-js` gọi callback `SUBSCRIBED` → UI hiển thị **"Trực tuyến"** (`connected`).
     - Ngay sau đó, server gửi khung `system` lỗi:
       `{"status":"error","extension":"postgres_changes","message":"Unable to subscribe to changes with given parameters. Please check Realtime is enabled for the given connect parameters: [event: *, schema: public, table: stock_shortages, ...]"}` (và tương tự cho `devices` trên kênh `rt:self`).
   - Hậu quả: Supabase Realtime **hủy toàn bộ extension `postgres_changes` của cả kênh `rt:ops`**, làm mất luôn realtime của `orders` (dù `orders` đã có trong `supabase_realtime`), trong khi badge trạng thái trên UI vẫn báo xanh **"Trực tuyến"** (false-positive).

2. **Lỗi logic `onOffline()` / `onOnline()` không thực hiện Resync Catch-up (Nguyên nhân T7):**
   - Trong `apps/web/src/realtime/realtime-manager.ts`: `onOffline()` chỉ đặt `this.offline = true` nhưng **không đóng/gỡ `entry.channel`**.
   - Khi mạng khôi phục, `onOnline()` gọi `resumeChannels(true)` với điều kiện `if (e.consumers.size > 0 && !e.channel && ...)`. Vì `entry.channel` vẫn khác `null`, kênh không bao giờ được mở lại, nhánh `wasReconnect` không chạy, và **không có catch-up `invalidateQueries`** cho các đơn tạo ra lúc offline.

3. **Lỗi `Maximum call stack size exceeded` khi chạy Multi-tab (Nguyên nhân T8):**
   - Khi mở 3 tab trong cùng `BrowserContext` (dùng chung `BroadcastChannel` `cm-rt:<uid>` và `navigator.locks`) và điều hướng SPA liên tục qua các link thật, trình duyệt phát sinh **22 lỗi runtime `Maximum call stack size exceeded`** trên console. Cần kiểm tra vòng lặp đệ quy trong đồng bộ trạng thái/listener giữa các tab hoặc React Router/RealtimeProvider khi chuyển route nhanh.

---

## 3. Chi tiết từng kịch bản kiểm thử

### Test 2: POS → KDS
- **Kịch bản:** Browser A (Staff trên `/staff/order`) chọn `Bàn 2`, thêm món `e2e_Latte_*` (45.000 đ) và bấm "Gửi đơn". Browser B (Manager trên `/staff/kds`) mở sẵn, không reload trang, chờ đơn tự xuất hiện.
- **Kết quả mong đợi:** Đơn xuất hiện tự động trên KDS không cần reload, trạng thái "Chờ pha", độ trễ < 2s, không lỗi console/network.
- **Kết quả thực tế:** **FAIL.** POS gửi đơn thành công (`Đã gửi đơn Bàn 2 (45.000 đ) tới quầy pha chế.`), nhưng trên KDS đơn **KHÔNG** xuất hiện sau `11,005 ms` (`WS postgres_changes` nhận được: `0`). Nguyên nhân gốc: kênh `rt:ops` bị Supabase Realtime từ chối `postgres_changes` do `stock_shortages` chưa bật trong publication.
- **Thời gian cập nhật:** Timeout `11,005 ms` (không cập nhật).
- **API Status:** `200 /rest/v1/rpc/submit_order`, `200 /rest/v1/orders?...`, `200 /rest/v1/menu_items?...`, `200 /rest/v1/menu_categories?...`.
- **Console errors:** `0` lỗi.
- **Network errors:** `1` request bị hủy khi chuyển trang trước đó (`GET http://127.0.0.1:3001/reports/summary?... net::ERR_ABORTED` do Browser B rời trang `/manager/overview` sang `/staff/kds`).
- **Evidence path:**
  - `docs/audit/evidence/realtime/01_pos_create_order.png`
  - `docs/audit/evidence/realtime/02_kds_receive_order.png`

### Test 3: KDS → POS
- **Kịch bản:** Reload KDS trên Browser B để thấy đơn `Bàn 2`, sau đó lần lượt bấm `Bắt đầu pha` → `Sẵn sàng` → `Đã phục vụ`. Quan sát Browser A đang mở POS Thu ngân (`/staff/cashier`) không reload trang; đếm số event WS và số dòng hiển thị để kiểm tra trùng lặp.
- **Kết quả mong đợi:** POS Thu ngân tự động hiển thị đúng 1 đơn `Bàn 2` ở mục "Đơn chờ thanh toán", không nhận event trùng.
- **Kết quả thực tế:** **FAIL.** KDS chuyển trạng thái thành công (`200 /rest/v1/rpc/advance_order`, ảnh `03_kds_update_status.png` hiển thị "Đang pha"), nhưng Browser A (`/staff/cashier`) vẫn hiển thị `Đơn chờ thanh toán (0)` sau `10,425 ms` (ảnh `04_pos_receive_status.png`). Không có event trùng (do 0 event tới từ `rt:ops`).
- **Thời gian cập nhật:** Timeout `10,425 ms` (không cập nhật).
- **API Status:** `200 /rest/v1/rpc/advance_order`, `200 /rest/v1/orders?...`, `200 /rest/v1/payments?...`, `200 /rest/v1/cash_shifts?...`, `200 /rest/v1/invoices?...`.
- **Console errors:** `0` lỗi.
- **Network errors:** `0` lỗi.
- **Evidence path:**
  - `docs/audit/evidence/realtime/03_kds_update_status.png`
  - `docs/audit/evidence/realtime/04_pos_receive_status.png`

### Test 4: Payment → Dashboard
- **Kịch bản:** Browser B (Manager) mở `/manager/overview?preset=today`. Browser A (Staff) trên `/staff/cashier` thu tiền mặt thử nghiệm 45.000 đ cho đơn `Bàn 2` (qua `pay_and_complete_order` với `p_idempotency_key`). Sau đó gọi lặp lại `pay_and_complete_order` với **cùng `p_idempotency_key`** để kiểm tra idempotency. Quan sát Dashboard trên Browser B không reload.
- **Kết quả mong đợi:** Ghi đúng 1 payment 45.000 đ, replay idempotency không tạo giao dịch thứ 2 / không cộng doanh thu 2 lần, Dashboard tự cập nhật doanh thu realtime.
- **Kết quả thực tế:** **FAIL** (Realtime Dashboard).
  - **Thanh toán DB:** **PASS** — ghi đúng 1 giao dịch `45.000 VND`, đơn chuyển `paid`, lưu hóa đơn mock `200 /rest/v1/rpc/save_invoice_result`.
  - **Idempotency:** **PASS** — gọi lại `pay_and_complete_order` cùng `p_idempotency_key` không lỗi, tổng số payment = `1`, tổng doanh thu DB = `45.000 VND` (không cộng 2 lần).
  - **Dashboard Realtime:** **FAIL** — sau `9,496 ms` không reload, Dashboard trên Browser B vẫn hiển thị `Doanh thu: 0 đ` (`WS payments/report_refresh_log = 0`; `payments` và `report_refresh_log` chưa có trong `supabase_realtime` trên DB live và MV báo cáo chưa tự refresh).
- **Thời gian cập nhật:** Timeout `9,496 ms` (không cập nhật).
- **API Status:** `200 /rest/v1/rpc/pay_and_complete_order`, `200 /rest/v1/rpc/save_invoice_result`, `200 /rest/v1/orders?...`, `200 /rest/v1/payments?...`.
- **Console errors:** `0` lỗi.
- **Network errors:** `0` lỗi.
- **Evidence path:**
  - `docs/audit/evidence/realtime/05_dashboard_update.png`

### Test 5: Inventory
- **Kịch bản:** Mở `/staff/inventory` trên Browser A và `/manager/inventory` trên Browser B. Tạo PO & nhập kho `1500 ml` nguyên liệu `e2e_SuaTuoi_*` (`min_qty = 1000 ml`), sau đó ghi nhận hao hụt `800 ml` (tồn còn `700 ml < 1000 ml`). Quan sát cả 2 phiên không reload, sau đó reload Browser B để kiểm tra cảnh báo thiếu hàng.
- **Kết quả mong đợi:** Tồn kho cập nhật tự động về `700 ml` trên cả 2 phiên không cần reload và hiển thị cảnh báo thiếu hàng.
- **Kết quả thực tế:** **FAIL** (Realtime 2 phiên).
  - **Nghiệp vụ DB & Cảnh báo thiếu hàng:** **PASS** — `stock_levels.qty_base = 700 ml` chính xác; sau khi reload Browser B, UI hiển thị rõ banner *"Cảnh báo dưới mức tối thiểu (1 nguyên liệu): e2e_SuaTuoi_*: còn 700 ml (tối thiểu 1000 ml)"* và badge đỏ `Dưới mức tối thiểu` (ảnh `06_inventory_update.png`).
  - **Đồng bộ Realtime 2 phiên:** **FAIL** — cả Browser A và Browser B đều không tự cập nhật sau `6,632 ms` không reload (`WS stock_levels/stock_shortages = 0` do chưa có trong publication `supabase_realtime`).
- **Thời gian cập nhật:** Timeout `6,632 ms` (không cập nhật).
- **API Status:** `200 /rest/v1/stock_levels?...`, `200 /rest/v1/stock_movements?...`, `200 /rest/v1/stock_shortages?...`, `200 /rest/v1/batches?...`, `200 /rest/v1/purchase_orders?...`.
- **Console errors:** `0` lỗi.
- **Network errors:** `0` lỗi.
- **Evidence path:**
  - `docs/audit/evidence/realtime/06_inventory_update.png`

### Test 6: Attendance & Phân quyền
- **Kịch bản:** Browser A (Staff, đã cấp quyền Geolocation tọa độ chi nhánh `10.776889, 106.700806`) mở `/staff/attendance`, đăng ký thiết bị và bấm `Vào ca`. Browser B (Manager) mở `/manager/attendance` quan sát không reload. Sau đó Staff thử truy cập `/manager/attendance`, `/admin/payroll` và truy vấn trực tiếp `employee_sensitive_profiles`, `audit_log` qua Supabase REST.
- **Kết quả mong đợi:** Chấm công ghi nhận hợp lệ, Manager thấy dữ liệu tự động không reload, Staff bị chặn toàn bộ route và bảng nhạy cảm.
- **Kết quả thực tế:** **FAIL** (Chấm công UI & Realtime).
  - **Phân quyền & RLS:** **PASS** — Staff truy cập `/manager/attendance` và `/admin/payroll` bị `RoleGuard` chặn với màn hình `403 · Giới hạn vai trò`; truy vấn trực tiếp `employee_sensitive_profiles` và `audit_log` bị RLS chặn hoàn toàn.
  - **Chấm công & Realtime:** **FAIL** — `register_device` trả `200 OK`, nút `Vào ca` đã được bấm (`punchPerformed=true`), nhưng DB `attendance_punches = 0` (GPS/RPC chưa hoàn tất ghi nhận trong cửa sổ chờ 2.5s) và Manager không nhận cập nhật tự động sau `8,424 ms` (`WS attendance_punches/devices/alerts = 0` do các bảng chấm công chưa bật trong `supabase_realtime`).
- **Thời gian cập nhật:** Timeout `8,424 ms` (không cập nhật).
- **API Status:** `200 /rest/v1/rpc/register_device`, `200 /rest/v1/devices?...`, `200 /rest/v1/attendance_punches?...`, `200 /rest/v1/attendance_days?...`, `200 /rest/v1/branches?...`.
- **Console errors:** `0` lỗi.
- **Network errors:** `0` lỗi.
- **Evidence path:** Không yêu cầu ảnh riêng (dữ liệu ghi nhận trong JSON log `tmp/realtime-e2e-results.json`).

### Test 7: Reconnect & Resync
- **Kịch bản:** Browser B (KDS `/staff/kds`) đang ở trạng thái `connected`. Ngắt mạng Browser B (`setOffline(true)` + event `offline`). Trong lúc Browser B mất mạng, Browser A (POS) tạo đơn mới cho `Bàn 5`. Khôi phục mạng Browser B (`setOffline(false)` + event `online`) và kiểm tra reconnect + resync không reload.
- **Kết quả mong đợi:** Badge chuyển `disconnected` khi mất mạng → `connected` khi có mạng lại; đơn `Bàn 5` tự động xuất hiện trên KDS không bỏ sót dữ liệu.
- **Kết quả thực tế:** **FAIL** (Resync).
  - **Chuyển trạng thái kết nối:** **PASS** — badge chuyển sang `disconnected` sau `3 ms` khi offline và về `connected` sau `4 ms` khi online lại.
  - **Resync / Catch-up:** **FAIL** — đơn `Bàn 5` **KHÔNG** xuất hiện trên KDS sau `10,080 ms` (ảnh `07_reconnect.png` vẫn hiển thị *"Chưa có đơn cần pha chế"*). Nguyên nhân gốc: `onOffline()` không đóng `entry.channel`, nên `onOnline()` → `resumeChannels(true)` bỏ qua việc mở lại kênh và không kích hoạt catch-up invalidate.
- **Thời gian cập nhật:** Reconnect badge `4 ms`; Resync đơn `Bàn 5` timeout `10,080 ms`.
- **API Status:** `200 /rest/v1/rpc/submit_order` (Browser A), `200 /rest/v1/orders?...` (Browser B).
- **Console errors:** `0` lỗi.
- **Network errors:** `0` lỗi.
- **Evidence path:**
  - `docs/audit/evidence/realtime/07_reconnect.png`
  - `docs/audit/evidence/realtime/08_connection_status.png`

### Test 8: Multi-tab & Memory
- **Kịch bản:** Trong cùng `BrowserContext A` (Staff), mở đồng thời 3 tab (`/staff/order`, `/staff/kds`, `/staff/cashier`). Trên Tab 1, điều hướng SPA liên tục qua các link giao diện thật (`/staff/order` → `/staff/kds` → `/staff/cashier` → `/staff/shifts` → `/staff/attendance` → `/staff/payslips` → `/staff/order`, lặp 3 chu kỳ = 21 lượt chuyển trang), sau đó chờ `6s` (quá grace period `5s`) để kiểm tra channel cleanup, request count và JS Heap.
- **Kết quả mong đợi:** Số kênh giới hạn (≤ 4 domain), có cơ chế cleanup (`phx_leave`) hoặc leader-tab multiplexing, không tăng request bất thường, không lỗi console/memory leak.
- **Kết quả thực tế:** **FAIL** (Lỗi runtime console).
  - **WebSocket & Multi-tab:** `Tab1 WS sockets = 9` (tính từ đầu phiên qua các lần reload), `Tab2 = 1`, `Tab3 = 0` (cơ chế leader-tab lock ngăn Tab 3 mở thêm WebSocket). Trong 21 lượt chuyển trang SPA: `phx_join = 0`, `phx_leave = 0`.
  - **Request & Bộ nhớ:** Tổng `84` request API/Supabase (mức bình thường, không có vòng lặp request bất thường). JS Heap tăng nhẹ `21.4 MB → 23.82 MB` (`+2.42 MB`).
  - **Lỗi nghiêm trọng phát hiện:** Phát sinh **22 lỗi console `Maximum call stack size exceeded`** trong quá trình chuyển trang SPA khi mở 3 tab song song.
- **Thời gian cập nhật:** N/A.
- **API Status:** Tất cả API trả `200 OK` (`/rest/v1/orders`, `/rest/v1/payments`, `/rest/v1/cash_shifts`, `/rest/v1/invoices`, `/rest/v1/shifts`, `/rest/v1/leave_requests`, `/rest/v1/shift_swaps`, `/rest/v1/availability`, `/rest/v1/rpc/list_branch_coworkers`).
- **Console errors:** **22 × `Maximum call stack size exceeded`**.
- **Network errors:** `0` lỗi.
- **Evidence path:** Ghi nhận đầy đủ trong `tmp/realtime-e2e-results.json`.

---

## 4. Danh mục ảnh bằng chứng (`docs/audit/evidence/realtime/`)

| STT | Tệp ảnh | Nội dung chứng minh thực tế |
|---|---|---|
| 1 | [`01_pos_create_order.png`](audit/evidence/realtime/01_pos_create_order.png) | POS (Browser A) gửi thành công đơn `Bàn 2` (`e2e_Latte_*`, `45.000 đ`), badge `Trực tuyến` |
| 2 | [`02_kds_receive_order.png`](audit/evidence/realtime/02_kds_receive_order.png) | KDS (Browser B) báo `Trực tuyến` nhưng vẫn trống sau >10s không reload (bằng chứng T2 FAIL) |
| 3 | [`03_kds_update_status.png`](audit/evidence/realtime/03_kds_update_status.png) | KDS (Browser B) sau reload và bấm `Bắt đầu pha` → trạng thái `Đang pha`, nút `Sẵn sàng` |
| 4 | [`04_pos_receive_status.png`](audit/evidence/realtime/04_pos_receive_status.png) | POS Thu ngân (Browser A) vẫn hiển thị `Đơn chờ thanh toán (0)` sau khi KDS bấm `Đã phục vụ` (bằng chứng T3 FAIL) |
| 5 | [`05_dashboard_update.png`](audit/evidence/realtime/05_dashboard_update.png) | Dashboard Quản lý (Browser B, `Hôm nay`) vẫn hiển thị `Doanh thu 0 đ` sau khi thu tiền 45.000 đ (bằng chứng T4 FAIL) |
| 6 | [`06_inventory_update.png`](audit/evidence/realtime/06_inventory_update.png) | Kho nguyên liệu (Browser B sau reload) hiển thị `700 ml` và cảnh báo đỏ `Dưới mức tối thiểu` (`1000 ml`) |
| 7 | [`07_reconnect.png`](audit/evidence/realtime/07_reconnect.png) | KDS (Browser B) sau offline → online báo `Trực tuyến` nhưng không resync đơn `Bàn 5` (bằng chứng T7 FAIL) |
| 8 | [`08_connection_status.png`](audit/evidence/realtime/08_connection_status.png) | Chỉ báo trạng thái kết nối Realtime (`data-testid="realtime-status-badge"`, `Trực tuyến`) trên thanh header |

---

## 5. Khuyến nghị khắc phục ưu tiên trước khi Go-Live

1. **P0 — Áp dụng `supabase/migrations/0017_realtime_sync.sql` lên Supabase** (thêm 17 bảng vận hành vào publication `supabase_realtime`, bật `REPLICA IDENTITY FULL` cho 4 bảng xóa theo `branch_id`, triển khai `refresh_report_views_fast()`).
2. **P0 — Xử lý lỗi `system` trên `RealtimeManager` & tránh để 1 bảng lỗi làm chết cả kênh:** Lắng nghe sự kiện `system` (`status === 'error'`) để không báo giả **"Trực tuyến"** khi `postgres_changes` bị server từ chối.
3. **P0 — Sửa `RealtimeManager.onOffline()` / `onOnline()`:** Khi `online` trở lại, bắt buộc `invalidateQueries` (catch-up reconciliation) cho các domain đang có consumer hoặc đóng kênh khi offline để `resumeChannels()` mở lại và chạy `wasReconnect`.
4. **P0 — Điều tra & sửa triệt để lỗi `Maximum call stack size exceeded` ở chế độ Multi-tab (T8):** Kiểm tra luồng `BroadcastChannel` / `RealtimeProvider` / `AppShell` khi mở nhiều tab và chuyển route SPA liên tục.
5. **P1 — Chạy lại toàn bộ `node tests/e2e-live/run-realtime-e2e.mjs`** sau khi khắc phục 4 mục trên để xác minh 7/7 kịch bản chuyển sang **PASS** thật.
