# REALTIME ROLLOUT PLAN — CoffeeManage

- **Ngày lập kế hoạch:** 2026-12-19
- **Trạng thái:** Chỉ mới ở giai đoạn **Thiết kế & Kế hoạch** — chưa sửa code, chưa chạy migration, chưa thay đổi dữ liệu production, chưa push Git.
- **Mục tiêu:** Triển khai đồng bộ thời gian thực theo từng module an toàn, có cổng kiểm chứng (Quality Gate) ở cuối mỗi giai đoạn, không làm vỡ ngân sách bundle 300 KB gzip và không gián đoạn vận hành quán.

---

## 1. Lộ trình triển khai theo từng giai đoạn (Phased Rollout)

### Phase 0 — Sửa lỗi nền tảng & Hạ tầng tiên quyết (Prerequisites)
> **Không bắt đầu triển khai Realtime nếu chưa hoàn tất các mục P0/P1 từ Audit Prompt 01.**

| Hạng mục | Liên kết Audit | Nội dung thực hiện |
|---|---|---|
| **Hạ tầng Self-Host Realtime** | `SYS-P0-01`, `DB-P0-01`, `DB-P0-02` | Sửa `deploy/docker-compose.prod.yml`: đổi Postgres sang `wal_level=logical` + `max_replication_slots=10`, `max_wal_senders=10`; bổ sung `DB_ENC_KEY`, `SEED_SELF_HOST=true`, `RUN_JANITOR=true` cho `realtime`; sửa biến môi trường `API_HOST`/`API_PORT`/`TRUST_PROXY` cho `api` (`SYS-P0-02`). |
| **Bảo mật tiên quyết** | `SEC-P0-01`, `SEC-P1-01`, `SEC-P1-04` | Tắt public signup trên Supabase Cloud Dashboard; tách `CCCD_ENCRYPTION_KEY`; bật `requireAal2 = true` cho `GET /reports/summary` và `POST /reports/refresh`. |
| **Nâng `QueryClientProvider` lên cấp App** | `SYS-P1-01`, `RT-P1-03` | Đưa 1 `QueryClientProvider` duy nhất lên `App.tsx` (ngoài `<Routes>`) thay vì 3 `<AuthenticatedShell>` tách biệt; đảm bảo `queryClient.clear()` khi `SIGNED_OUT`. |
| **Đồng bộ SDK & Fix test flaky** | `SYS-P2-01`, `SYS-P2-03`, `SYS-P1-06` | Đồng bộ phiên bản `@supabase/supabase-js` giữa `apps/web` và `apps/api`; ổn định test `reports-dashboard.test.tsx`; sửa RPC trong `tests/perf/order-load.js` sang `submit_order`. |

**Cổng kiểm chứng (Gate 0):** `npm run ci` xanh 100%, `docker compose` local/staging khởi động thành công container `realtime` và kết nối `WSS` `SUBSCRIBED`.

---

### Phase 1 — Lõi `RealtimeManager` & Luồng POS cốt lõi (Order → KDS → Cashier → Menu)
> **Ưu tiên cao nhất (P0):** Giải quyết hoàn toàn đứt gãy đồng bộ trên quầy bán hàng (`RT-P0-02`, `RT-P1-01`, `RT-P1-02`, `RT-P1-04`).

| Hạng mục | Chi tiết |
|---|---|
| **Migration SQL (mới `0017_realtime_pos_menu.sql`)** | Thêm `payments`, `cash_shifts`, `invoices`, `menu_items`, `menu_categories` vào `supabase_realtime`; đặt `REPLICA IDENTITY FULL` cho `orders`, `menu_items`, `menu_categories`. |
| **Lõi `apps/web/src/realtime/`** | Xây dựng `realtime-types.ts`, `query-keys.ts`, `realtime-manager.ts` (multiplexing, refCount + grace 5s, backoff+jitter, visibility pause 60s, debounce queue, self-mutation dedup), `tab-coordinator.ts` (`navigator.locks` + `BroadcastChannel`), `RealtimeProvider.tsx`, và badge trạng thái kết nối nhẹ trên `AppShell`. |
| **Kênh `rt:self:${userId}`** | Lắng nghe `profiles` (`id=eq.${uid}`) để hỗ trợ force sign-out / đổi role tức thì (`RT-P2-02`) — bổ sung `profiles` vào publication ngay ở Phase 1 hoặc tách nhỏ. |
| **Nâng cấp 4 trang Operations** | Chuyển `OrderPage`, `KdsPage`, `CashierPage`, `MenuManagePage` sang `qk.pos.*` / `qk.menu.*` và hook `useRealtimeDomain('ops')`; xóa `subscribeBranchOrders` cũ và sửa lỗi `items: []` trên KDS (`RT-P1-04`). |

**Cổng kiểm chứng (Gate 1):**
- Unit test đầy đủ cho `RealtimeManager` (refCount, reconnect catch-up, debounce coalescing, multi-tab leader failover, `SIGNED_OUT` cleanup).
- Test 2 thiết bị thật: `Order → KDS < 1s`, `KDS served → Cashier hiện đơn < 1s`, `Manager ẩn món → OrderPage cập nhật < 1.5s`, tắt/bật Wi-Fi tự đồng bộ lại không mất đơn.
- `npm run check:bundle` ≤ 298 KB gzip.

---

### Phase 2 — Kho (Inventory), Chấm công (Attendance) & Xếp lịch (Shifts)
> **Ưu tiên P1:** Đồng bộ vận hành hậu cần & nhân sự tại chi nhánh.

| Hạng mục | Chi tiết |
|---|---|
| **Migration SQL (`0018_realtime_inventory_workforce.sql`)** | Thêm `stock_levels`, `stock_shortages`, `purchase_orders`, `stocktakes`, `attendance_punches`, `attendance_corrections`, `devices`, `alerts` vào `supabase_realtime`; đặt `REPLICA IDENTITY FULL` cho `shifts`. Xác minh RLS `SELECT` của 8 bảng này qua `tests/rls_*.sql`. |
| **Di chuyển sang TanStack Query** | Chuyển `InventoryPage`, `StaffAttendancePage`, `ManagerAttendancePage`, `StaffShiftsPage`, `ManagerSchedulePage` từ `useState + useEffect` sang `useQuery` với `qk.inventory.*`, `qk.attendance.*`, `qk.scheduling.*`. |
| **Gắn `useRealtimeDomain`** | Thay `schedulingClient.subscribeChanges` cũ bằng `useRealtimeDomain('workforce')`; gắn `useRealtimeDomain('ops')` / `'workforce'` cho `InventoryPage` (debounce 500–1000ms cho `stock_levels` để tránh giật UI khi quán đông). |

**Cổng kiểm chứng (Gate 2):**
- Bán hàng gây thiếu nguyên liệu → `stock_shortages` và `stock_levels` cập nhật trên `InventoryPage` trong `< 1.5s`.
- Manager duyệt thiết bị / đơn sửa công → `StaffAttendancePage` cập nhật tức thì không cần F5.
- Test bảo mật `RT-SEC-05` (Staff A không nhận được `attendance_punches`/`devices` của Staff B).
- `npm run check:bundle` ≤ 300 KB gzip (kiểm soát nhờ giảm boilerplate `useState`/`useEffect`).

---

### Phase 3 — Dashboard, Materialized Views, Quản trị Nhân sự & Lương
> **Ưu tiên P1–P2:** Nâng cấp báo cáo không còn polling mù 60s và đồng bộ luồng duyệt quản trị.

| Hạng mục | Chi tiết |
|---|---|
| **Migration SQL (`0019_realtime_reports_admin.sql`)** | 1. Tạo `UNIQUE INDEX` cho cả 9 MV `reporting.mv_*` để bật `REFRESH MATERIALIZED VIEW CONCURRENTLY`.<br>2. Tách `app.refresh_report_mvs_fast()` (6 MV bán hàng/COGS/HĐ có dirty-check + `pg_try_advisory_lock`) và `app.refresh_report_mvs_slow()` (3 MV lương/kiểm kê/công).<br>3. Tạo RPC nhẹ `report_live_today_kpi(p_branch_id)` + gộp 9 RPC thành 1 RPC `report_dashboard_bundle` (`PERF-P1-04`).<br>4. Thêm `report_refresh_log`, `manager_action_requests`, `payroll_periods` vào `supabase_realtime` (**tuyệt đối KHÔNG thêm** `payslips`, `employee_sensitive_profiles`, `employment_contracts`, `app_settings`). |
| **Lịch Refresh MV** | Cấu hình `pg_cron` (hoặc container cron self-host): Fast MVs mỗi **5 phút** (06:00–23:30 VN, có dirty-check), Slow MVs mỗi **30 phút** + khi khóa lương / duyệt kiểm kê. |
| **Nâng cấp Frontend** | Chuyển `ReportsDashboardPage`, `AdminUsersPage`, `AdminPayrollPage`, `StaffPayslipsPage` sang TanStack Query; gỡ `setInterval(60_000)` trên Dashboard; gắn `useRealtimeDomain('admin')` cho Manager/Admin; `StaffPayslipsPage` chỉ dùng `refetchOnWindowFocus` + API bảo mật. |

**Cổng kiểm chứng (Gate 3):**
- Thanh toán 1 đơn hàng → KPI "Hôm nay" cập nhật sau ~3s mà không trigger refresh MV; sau 5 phút Fast MVs refresh `CONCURRENTLY` (0 lock) → `report_refresh_log` phát Realtime → biểu đồ Dashboard tự cập nhật.
- Test bảo mật `RT-SEC-01..08` PASS 100%.

---

### Phase 4 — Kiểm thử tải, Giám sát & Go-Live an toàn

| Hạng mục | Chi tiết |
|---|---|
| **Load Test (k6 + Realtime soak test)** | Chạy kịch bản 50 thiết bị POS/KDS/Manager đồng thời trong 30 phút (`tests/perf/order-load.js` + kịch bản WS reconnect storm khi khởi động lại container `realtime`). Mục tiêu: API/RPC `p95 < 500 ms`, KDS Realtime `p95 < 1,200 ms`, 0 memory leak trên trình duyệt KDS chạy liên tục 8 giờ. |
| **Giám sát (Observability)** | Bổ sung metrics vào `deploy/monitoring/`: số kết nối Realtime active, WAL replication slot lag (`pg_replication_slots`), thời gian chạy `report_refresh_log.duration_ms`, tỷ lệ lỗi reconnect client. |
| **Feature Flag & Rollout từng bước** | Triển khai cờ `VITE_REALTIME_ENABLED=true` (và danh sách domain bật theo cấu hình). Bật thử nghiệm 1 chi nhánh trong 3 ngày trước khi mở toàn bộ chi nhánh. |

---

## 2. Ước tính chi phí tài nguyên & Hạn mức (Resource & Cost Estimation)

Giả định vận hành trung bình cho **1 quán cà phê đông khách**: ~300 đơn/ngày, 10–15 nhân viên/ngày, 8–12 thiết bị online đồng thời (POS, KDS, Thu ngân, Quản lý, Admin).

### 2.1 Lưu lượng Realtime dự kiến (1 quán / tháng)

| Nhóm bảng | Sự kiện DB / ngày | Hệ số fan-out TB (sau lọc `branch_id` + Multi-tab Leader) | Realtime Messages / ngày | Realtime Messages / tháng |
|---|---:|---:|---:|---:|
| `orders` (INSERT + 3 UPDATE) | 1,200 | × 3 thiết bị (KDS, Cashier, Order) | 3,600 | ~108,000 |
| `payments` + `invoices` + `cash_shifts` | 610 | × 2 thiết bị | 1,220 | ~36,600 |
| `stock_levels` + `stock_shortages` | 900 | × 1.5 thiết bị (chỉ khi mở Kho) | 1,350 | ~40,500 |
| `attendance_*` + `devices` + `alerts` + `shifts` | 150 | × 2 thiết bị | 300 | ~9,000 |
| `menu_*` + `profiles` + `payroll_periods` + `report_refresh_log` | 250 | × 2 thiết bị | 500 | ~15,000 |
| **Tổng ước tính / 1 quán** | **~3,110** | — | **~6,970 msg/ngày** | **~210,000 msg/tháng** |

### 2.2 So sánh chi phí theo mô hình triển khai

| Mô hình | Hạn mức Realtime | Sức chứa ước tính | Chi phí dự kiến | Khuyến nghị |
|---|---|---|---|---|
| **Supabase Cloud Free** | 200 concurrent, 100 msg/s, **2M msg/tháng** | Chỉ dùng Dev/Staging (pause sau 7 ngày, không PITR) | \$0/tháng | **Chỉ dùng Dev/Test** |
| **Supabase Cloud Pro** | 10,000 concurrent, 2,500 msg/s, **5M msg/tháng** (\$2.50 / 1M vượt mức) | **~20–24 quán** trong gói cơ bản (không phát sinh phí vượt mức) | Từ **\$25/tháng** | Phù hợp nếu chưa muốn tự vận hành VPS |
| **Self-Host VPS (Thiết kế P10 hiện tại)** | Giới hạn bởi RAM/CPU container `realtime` (512 MB RAM, 0.75 CPU → chịu được ~500–1,000 concurrent) | **~15–30 quán** trên 1 VPS 4 vCPU / 8 GB RAM | Chi phí VPS cố định (~300k–600k VND/tháng), **\$0 phí theo message** | **Khuyến nghị cho Production VN** (độ trễ thấp, kiểm soát dữ liệu tại VN theo NĐ 356) |

---

## 3. Phân tích rủi ro & Biện pháp giảm thiểu (Risk Register)

| Mức độ | Rủi ro | Tác động | Biện pháp giảm thiểu trong thiết kế |
|---|---|---|---|
| **Cao** | **Ngân sách Bundle vượt 300 KB gzip** (hiện tại 295.3 / 300 KB, dư 4.7 KB) | Fail CI `npm run check:bundle`, tăng thời gian tải trên 4G mobile | Không cài thêm bất kỳ thư viện ngoài nào; giữ `apps/web/src/realtime/` ≤ 2.5 KB gzip; chuyển 13 trang từ raw `useState`/`useEffect` sang TanStack Query giúp giảm ~2–4 KB code trùng lặp; theo dõi `check:bundle` sau mỗi PR. |
| **Cao** | **WAL Replication Slot phình đĩa trên Self-Host Postgres** | Nếu container `realtime` chết kéo dài mà slot `supabase_realtime` không đọc WAL, đĩa VPS có thể đầy | Cấu hình `max_slot_wal_keep_size = '2GB'` trong Postgres `docker-compose.prod.yml` + cảnh báo Netdata/Grafana khi WAL lag > 500 MB hoặc ổ đĩa > 80%. |
| **Cao** | **Thundering Herd khi Wi-Fi quán rớt rồi có lại đồng loạt** | 15–50 thiết bị cùng reconnect và bắn Catch-up refetch cùng mili-giây làm cạn `PGRST_DB_POOL=20` | Thêm **Random Jitter** (0–2,000 ms) trước khi chạy Catch-up Reconciliation; gộp 9 RPC Dashboard thành 1 RPC; cân nhắc nâng `PGRST_DB_POOL` lên `40` nếu > 5 chi nhánh. |
| **Trung bình** | **iOS Safari PWA đóng băng WebSocket khi khóa màn hình** | Nhân viên mở lại điện thoại thấy dữ liệu cũ tưởng app bị treo | Kết hợp `visibilitychange` + `pageshow` + `online`: khi tab quay lại `visible` sau > 15s, tự động kiểm tra JWT, nối lại WS và chạy Catch-up Reconciliation. |
| **Trung bình** | **Lock khi refresh Materialized Views** | Query Dashboard bị treo 1–5 giây trong lúc refresh MV | Bắt buộc chuyển sang `REFRESH MATERIALIZED VIEW CONCURRENTLY` (có `UNIQUE INDEX`) + `pg_try_advisory_lock` + dirty-check skip khi không có giao dịch mới. |
| **Trung bình** | **Lỗi hiển thị sai do sự kiện đến không đúng thứ tự (Out-of-order)** | UI nhảy ngược trạng thái đơn hàng | Không ghép payload thô làm nguồn chân lý; dùng targeted `invalidateQueries` (TanStack Query tự hủy/bỏ qua response cũ hơn) và debounce coalescing. |
| **Thấp** | **Trình duyệt cũ không hỗ trợ `navigator.locks` hoặc `BroadcastChannel`** | Multi-tab coordination không chạy | Tự động feature-detect và hạ cấp an toàn về chế độ single-tab trực tiếp (không crash). |

---

## 4. Kế hoạch Rollback (Khôi phục an toàn)

Mọi thay đổi Realtime đều được thiết kế theo nguyên tắc **Additive & Reversible (chỉ bổ sung, dễ tắt ngược)**:

1. **Tắt tức thời ở Frontend (< 1 phút, không cần đụng DB):**
   - Đặt `VITE_REALTIME_ENABLED=false` (hoặc tắt từng domain qua config) → `RealtimeProvider` không mở WebSocket, tự kích hoạt cơ chế refetch tiêu chuẩn (TanStack Query `refetchOnWindowFocus` + nút Làm mới thủ công + polling 60s fallback cho KDS/Dashboard).
2. **Rollback Publication ở Database (không mất dữ liệu):**
   - Chạy lệnh `ALTER PUBLICATION supabase_realtime DROP TABLE public.<table_name>;` cho các bảng vừa thêm. Toàn bộ nghiệp vụ ghi (RPC/API), dữ liệu đơn hàng, kho, lương và RLS **không bị ảnh hưởng** vì Realtime chỉ là lớp đọc thông báo.
3. **Rollback MV Refresh Scheduler:**
   - Tắt job cron `refresh_report_mvs_fast`/`slow` → hệ thống quay lại cơ chế refresh khi `close_cash_shift` và nút `POST /reports/refresh` thủ công như hiện tại.
