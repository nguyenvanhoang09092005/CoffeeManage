# REAL-TIME GAP ANALYSIS — CoffeeManage

- **Ngày phân tích:** 2026-12-19
- **Mục tiêu:** Xác định chính xác trạng thái đồng bộ dữ liệu hiện tại trên toàn bộ các trang Frontend, các khoảng trống về Supabase Realtime / TanStack Query / Offline Sync, và rủi ro kiến trúc trước khi triển khai Real-time Synchronization toàn hệ thống.

---

## 1. Bản đồ trạng thái đồng bộ theo từng trang (Toàn bộ 22 trang)

| # | Trang (`apps/web/src/pages/`) | Data Fetching | Realtime hiện có | Tự cập nhật khi DB đổi? | Khoảng trống (Gap) | Mức độ ưu tiên |
|---|---|---|---|---|---|---|
| 1 | `KdsPage.tsx` | TanStack Query | `orders` (`branch_id` filter) | **Một phần** | Thiếu status/reconnect handler; mỗi event gọi thêm REST `loadOrderWithItems` (fallback `items: []` nếu lỗi); không lắng nghe `order_items`; static channel name dễ đụng độ. | **P0** |
| 2 | `CashierPage.tsx` | TanStack Query | **KHÔNG** | **KHÔNG** | Khi KDS bấm "Đã phục vụ" (`served`), Thu ngân **không tự thấy đơn mới**; khi quản lý mở/đóng ca két hoặc thu ngân khác thanh toán, màn hình không tự cập nhật (`orders`, `payments`, `cash_shifts`, `invoices`). | **P0** |
| 3 | `OrderPage.tsx` | TanStack Query + IndexedDB offline queue | **KHÔNG** | **KHÔNG** | Khi Manager sửa giá/ẩn món hết hàng trên `MenuManagePage`, nhân viên order vẫn thấy món cũ/giá cũ đến hết `staleTime: 60s` hoặc reload; không thấy trạng thái đơn đã gửi. | **P0** |
| 4 | `MenuManagePage.tsx` | TanStack Query | **KHÔNG** | **KHÔNG** | 2 quản lý cùng sửa thực đơn không thấy thay đổi của nhau (`menu_items`, `menu_categories`). | **P1** |
| 5 | `InventoryPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Khi bán hàng trừ kho FEFO hoặc phát sinh `stock_shortages`, hay khi duyệt nhập kho/kiểm kê (`stock_levels`, `stock_movements`, `stock_shortages`, `purchase_orders`, `stocktakes`), màn hình Kho **không tự cập nhật**. | **P1** |
| 6 | `ManagerAttendancePage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Nhân viên chấm công, gửi yêu cầu đổi thiết bị, sửa công hoặc phát sinh cảnh báo (`attendance_punches`, `devices`, `attendance_corrections`, `alerts`) không hiện tức thì cho Manager. | **P1** |
| 7 | `StaffAttendancePage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Khi Manager duyệt thiết bị mới hoặc duyệt đơn sửa công, nhân viên phải F5 mới chấm công được (`devices`, `attendance_corrections`, `attendance_days`). | **P1** |
| 8 | `ManagerSchedulePage.tsx` | Raw `useState` + `useEffect` | `shifts`, `leave_requests`, `shift_swaps` | **Có (cơ bản)** | Không dùng TanStack Query; thiếu reconnect/error recovery; static channel name `scheduling-${branchId}`; không lắng nghe `availability` và `shift_templates`. | **P1** |
| 9 | `StaffShiftsPage.tsx` | Raw `useState` + `useEffect` | `shifts`, `leave_requests`, `shift_swaps` | **Có (cơ bản)** | Tương tự `ManagerSchedulePage`: thiếu reconnect/fallback refetch khi rớt mạng mobile; static channel name. | **P1** |
| 10 | `ReportsDashboardPage.tsx` | Raw `useState` + `setInterval(60s)` | **KHÔNG** (polling 60s) | **Trễ (60s + MV stale)** | Polling mù 60s bắn 10 RPC/lần dù MV chưa refresh; thiếu subscribe `report_refresh_log` và `stock_shortages`. | **P1** |
| 11 | `AdminUsersPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Khi Manager tạo nhân viên chờ duyệt hoặc gửi `manager_action_requests` (khóa/offboard), Admin không thấy tức thì (`profiles`, `manager_action_requests`, `user_invites`). | **P2** |
| 12 | `AdminPayrollPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Khi Manager bấm "Xác nhận rà giờ công" (`reviewed`), Admin không tự thấy trạng thái đổi (`payroll_periods`, `payslips`). | **P2** |
| 13 | `StaffPayslipsPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Khi Admin khóa kỳ lương (`locked`), nhân viên không tự thấy phiếu lương mới. | **P2** |
| 14 | `AdminBranchesPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Ít thay đổi, cập nhật khi vào trang; có thể đồng bộ khi cần (`branches`). | **P3** |
| 15 | `AdminSettingsPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Ít thay đổi (`app_settings`). | **P3** |
| 16 | `AdminAuditPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Có thể thêm chế độ "Live tail" tùy chọn (`audit_log`), không nên bật mặc định để tiết kiệm quota message. | **P3** |
| 17 | `PrivacyPage.tsx` & `AdminPrivacyPage.tsx` | Raw `useState` + `useEffect` | **KHÔNG** | **KHÔNG** | Yêu cầu dữ liệu cá nhân (`data_requests`) không tự hiện cho Admin khi staff gửi. | **P3** |
| 18–22 | `LoginPage`, `MfaPage`, `AccountPage`, `InstallPwaPage`, `AuthConfirmPage` | Auth / Static | `onAuthStateChange` | **Auth session only** | Thiếu phản ứng tức thì khi Admin khóa/force-logout/đổi quyền user đang mở app (cần lắng nghe `profiles` của chính mình hoặc broadcast revocation). | **P1** |

**Tóm tắt phủ sóng Realtime hiện tại:**
- Chỉ **3 / 17** màn hình nghiệp vụ có Realtime (`KdsPage`, `ManagerSchedulePage`, `StaffShiftsPage`).
- Chỉ **4 / 17** màn hình nghiệp vụ dùng TanStack Query (`OrderPage`, `KdsPage`, `CashierPage`, `MenuManagePage`).
- Chỉ **4 / 49** bảng DB có trong publication `supabase_realtime`.

---

## 2. Các lỗi kiến trúc Realtime hiện hữu (Cần xử lý trước hoặc ngay trong Phase 1–2)

### P0 — Critical

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **RT-P0-01** | `deploy/docker-compose.prod.yml:137, 262-274` | Self-host Postgres đang đặt `wal_level=replica` và container `realtime` thiếu `DB_ENC_KEY`. Toàn bộ Realtime `postgres_changes` sẽ **chết hoàn toàn trên VPS production**. | Đổi `wal_level=logical`, bổ sung `DB_ENC_KEY` và kiểm thử kết nối WebSocket `wss://<domain>/supabase/realtime/v1/websocket`. |
| **RT-P0-02** | `apps/web/src/pages/CashierPage.tsx:70-101` & `supabase/migrations/0004_order_kds_payments.sql` | Luồng POS cốt lõi bị đứt gãy đồng bộ: `Order → KDS` có Realtime, nhưng `KDS → Cashier` và `Cashier ↔ Cashier` **không có Realtime**. Bảng `payments`, `cash_shifts`, `invoices` chưa nằm trong `supabase_realtime`. | Thêm `payments`, `cash_shifts`, `invoices`, `menu_items`, `menu_categories` vào publication và đăng ký Realtime cho `CashierPage` + `OrderPage`. |

### P1 — High

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **RT-P1-01** | `apps/web/src/features/operations/supabase-operations-client.ts:391-420` & `apps/web/src/features/scheduling/supabase-scheduling-client.ts:340-378` | **Không xử lý trạng thái kết nối & mất gói (Silent Drop)**: `.subscribe()` không truyền callback `(status, err)`. Khi Wi-Fi quán chập chờn, điện thoại khóa màn hình (iOS/Android Safari đóng WebSocket), hoặc token JWT hết hạn sau 15 phút (`jwt_expiry = 900`), kênh chết âm thầm mà không có chỉ báo UI, không resubscribe, và không reconcile/refetch các event bị bỏ lỡ. | Xây dựng `RealtimeConnectionManager` tập trung: theo dõi `SUBSCRIBED`/`CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED`, tự đồng bộ lại (`invalidateQueries`) khi `SUBSCRIBED` sau reconnect hoặc `visibilitychange`/`online`, và cập nhật access token mới cho Realtime socket khi `TOKEN_REFRESHED`. |
| **RT-P1-02** | `apps/web/src/features/operations/supabase-operations-client.ts:393` & `supabase-scheduling-client.ts:343` | **Static channel name collision**: Dùng tên kênh cố định `branch-orders-${branchId}` và `scheduling-${branchId}`. Nếu 2 component/hook cùng subscribe 1 tên kênh trên cùng `SupabaseClient`, Supabase trả cùng object channel; khi 1 component unmount gọi `removeChannel(channel)` sẽ **giết luôn subscription của component còn lại**. | Tập trung quản lý multiplexing 1 channel/domain qua `RealtimeProvider` (reference counting hoặc event bus nội bộ), không cho từng page gọi `removeChannel` trực tiếp trên tên kênh dùng chung. |
| **RT-P1-03** | `apps/web/src/App.tsx:116, 130, 142` & `apps/web/src/layouts/AuthenticatedShell.tsx:5-17` | **Mất toàn bộ Query Cache khi chuyển nhóm route**: 3 `<AuthenticatedShell>` riêng tạo 3 `QueryClient` riêng. Khi triển khai Realtime invalidation vào TanStack Query, việc chuyển tab `/staff/*` ↔ `/manager/*` sẽ hủy `QueryClient` và tạo lại toàn bộ query + subscription không cần thiết. | Nâng `QueryClientProvider` + `RealtimeProvider` lên 1 cấp duy nhất bọc toàn bộ authenticated routes trong `App.tsx`. |
| **RT-P1-04** | `apps/web/src/features/operations/supabase-operations-client.ts:410-412` | **Race / fallback dữ liệu rỗng trên KDS**: Khi `loadOrderWithItems(id)` lỗi mạng tạm thời, code fallback sang `mapOrder(raw)` có `items: []`, khiến barista thấy phiếu order **trống không có món**. | Nếu `loadOrderWithItems` lỗi, đánh dấu invalidate query `['kds-orders', branchId]` với retry thay vì ghi đè cache bằng object `items: []`. |

### P2 — Medium

| ID | File & Vị trí | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| **RT-P2-01** | `supabase/migrations/0001..0016` | **Thiếu `REPLICA IDENTITY FULL` cho bảng có filter + DELETE**: Các event `DELETE` trên bảng được subscribe với `filter: branch_id=eq.${branchId}` sẽ không được gửi xuống client. | Bật `REPLICA IDENTITY FULL` cho các bảng có thao tác xóa cứng (`shifts`, `menu_categories`, `menu_items`) hoặc chỉ dùng soft-delete/status transition. |
| **RT-P2-02** | `apps/web/src/auth/auth-context.tsx` | **Không đẩy cưỡng bức khi tài khoản bị khóa/đổi quyền**: Khi Admin khóa tài khoản hoặc đổi `role`/`branch_id` của nhân viên đang mở app, FE không biết cho đến khi JWT hết hạn (tối đa 15 phút) hoặc API trả 403. | Subscribe dòng `profiles` của chính `user.id` (`id=eq.${userId}`) trong `AuthProvider` / `RealtimeProvider` để tự sign out hoặc reload profile ngay lập tức. |
| **RT-P2-03** | `apps/web/vite.config.ts` & `check:bundle` | **Ngân sách bundle chỉ còn 4.7 KB gzip** (`295.3 / 300 KB`). Việc thêm Realtime manager + migration các trang sang TanStack Query có thể vượt trần 300 KB nếu không kiểm soát. | Giữ `RealtimeManager` ≤ 2.5 KB gzip, dùng chung `@supabase/supabase-js` và `@tanstack/react-query` đã có sẵn (không cài thêm thư viện WebSocket ngoài). |
