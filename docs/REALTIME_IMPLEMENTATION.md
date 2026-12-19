# REALTIME IMPLEMENTATION — CoffeeManage

- **Ngày triển khai:** 2026-12-19
- **Cơ sở thiết kế:** `docs/REALTIME_ARCHITECTURE.md`, `docs/REALTIME_DATA_MAPPING.md`, `docs/REALTIME_SECURITY_DESIGN.md`, `docs/REALTIME_ROLLOUT_PLAN.md`.
- **Nguyên tắc tuân thủ:** Giữ nguyên thay đổi hiện có của người dùng, tái sử dụng `SupabaseClient` và `@tanstack/react-query` sẵn có, không phá vỡ API/test cũ, không thay đổi nghiệp vụ thanh toán/kho, chưa chạy migration lên production.

---

## 1. Thành phần lõi đã triển khai

### 1.1 Centralized Realtime Manager (`apps/web/src/realtime/`)
| File | Trách nhiệm |
|---|---|
| `apps/web/src/realtime/realtime-types.ts` | Định nghĩa type chuẩn cho `RealtimeConnectionStatus` (`connected`, `connecting`, `reconnecting`, `disconnected`), `RealtimeDomain` (`self`, `ops`, `workforce`, `admin`), `RealtimeEventEnvelope`, và interface `RealtimeClientLike` để dễ test không cần mạng. |
| `apps/web/src/realtime/query-keys.ts` | Bộ phân giải bảng theo vai trò (`resolveDomainTables`), ánh xạ bảng → Query Keys mục tiêu (`getQueryKeysForTable`), cấu hình debounce theo domain (`getDebounceMsForTable`), và danh sách chặn cứng `FORBIDDEN_REALTIME_TABLES`. |
| `apps/web/src/realtime/realtime-manager.ts` | Lớp lõi quản lý tập trung: Channel Multiplexing (tối đa 4 domain channel), Reference Counting + grace period 5s (chống tạo subscription trùng và đóng/mở liên tục khi chuyển trang), Event Batching & Debounce (`100–1200 ms`), Self-mutation suppression (`300 ms`), Reconnect Exponential Backoff + Jitter có trần `maxReconnectAttempts` (không tạo reconnect loop vô hạn), Catch-up Reconciliation khi `SUBSCRIBED` lại, Visibility pause sau 60s khi tab ẩn, Online/Offline handling, và Multi-tab Coordination qua `navigator.locks` + `BroadcastChannel` (chỉ gửi envelope tối giản, không gửi PII). |
| `apps/web/src/realtime/RealtimeProvider.tsx` | React Context gắn vòng đời `RealtimeManager` với `AuthProvider` và `QueryClient`: tự động xóa sạch `QueryClient` cache khi `SIGNED_OUT`, tự mở kênh `rt:self` theo dõi `profiles` (phát `coffeemanage:profile-changed` để `AuthProvider` kiểm tra lại `is_active`/`role`/`branchId` ngay lập tức), cung cấp hooks `useRealtimeStatus()`, `useRealtimeManager()`, `useRealtimeDomain()`, và `useRealtimeTables()`. |

### 1.2 Shared Client, Persistent Cache & UI trạng thái kết nối
- `apps/web/src/auth/supabase-auth-client.ts`: Bổ sung `realtime: { params: { eventsPerSecond: 10 }, heartbeatIntervalMs: 15_000 }` trên `createSharedSupabaseClient()` duy nhất.
- `apps/web/src/auth/auth-context.tsx`: Lắng nghe sự kiện `coffeemanage:profile-changed` để tái nạp hồ sơ/quyền ngay khi Admin khóa tài khoản hoặc đổi vai trò.
- `apps/web/src/App.tsx` & `apps/web/src/layouts/AuthenticatedShell.tsx`: Hợp nhất 3 `<AuthenticatedShell>` tách biệt thành **1 `<AuthenticatedShell>` duy nhất** bọc toàn bộ 3 nhóm route (`staff`, `manager`, `admin`) — giữ 1 `QueryClient` và 1 `RealtimeProvider` xuyên suốt phiên đăng nhập (khắc phục lỗi xóa cache khi chuyển tab `SYS-P1-01`), đồng thời giữ nguyên lazy chunk để không làm tăng Initial JS.
- `apps/web/src/layouts/AppShell.tsx`: Bổ sung chỉ báo trạng thái kết nối Realtime (`data-testid="realtime-status-badge"`) với 4 trạng thái rõ ràng: **Trực tuyến** (`connected`), **Đang kết nối** (`connecting`), **Kết nối lại** (`reconnecting`), **Ngoại tuyến** (`disconnected`). UI không treo khi mất mạng, vẫn dùng cache gần nhất và tự đồng bộ khi có mạng trở lại mà không cần F5.
- `apps/web/src/main.tsx`: Truyền shared `supabase` instance vào `<App supabaseClient={supabase} />`.

---

## 2. Tích hợp theo từng module nghiệp vụ

| Module | File đã tích hợp | Cơ chế đồng bộ thực tế | Trạng thái |
|---|---|---|---|
| **POS & Menu** | `OrderPage.tsx`, `MenuManagePage.tsx` | `useRealtimeDomain('ops')` invalidate `['order-menu', b]`, `['menu-items', b]`, `['menu-categories', b]`. Sửa bug `SYS-P2-02` (`menuQuery.refetch` ref ổn định trong `online`/`offline` listener). Giữ nguyên IndexedDB offline queue. | Đã triển khai & test unit |
| **KDS** | `KdsPage.tsx`, `supabase-operations-client.ts` | `useRealtimeDomain('ops')` invalidate `['kds-orders', b]` khi có sự kiện `orders`, tự phát chuông khi xuất hiện đơn `sent` mới; sửa lỗi `RT-P1-04` (bỏ fallback `items: []` khi `loadOrderWithItems` lỗi); giữ fallback cho mock test cũ khi không có `RealtimeManager`. | Đã triển khai & test unit |
| **Payment & Cashier** | `CashierPage.tsx` | `useRealtimeDomain('ops')` tự động đồng bộ `orders`, `payments`, `cash_shifts`, `invoices` (`['cashier-orders', b]`, `['cashier-payments', b]`, `['cashier-invoices', b]`, `['cash-shifts', b]`). Giữ nguyên RPC `pay_and_complete_order` với `p_idempotency_key` để không tạo payment trùng khi reconnect. | Đã triển khai & test unit |
| **Inventory** | `InventoryPage.tsx` | `useRealtimeTables('ops', ['stock_levels', 'stock_shortages'])` và `useRealtimeTables('workforce', ['purchase_orders', 'stocktakes'])` tự động làm mới tồn kho và cảnh báo thiếu hàng. | Đã triển khai & test unit |
| **Attendance** | `StaffAttendancePage.tsx`, `ManagerAttendancePage.tsx` | Staff lắng nghe `devices` (`self`) và `attendance_corrections` (`workforce`, lọc `user_id=eq.uid`). Manager/Admin lắng nghe `attendance_punches`, `attendance_corrections`, `devices`, `alerts` theo `branch_id`. | Đã triển khai & test unit |
| **Shifts / Scheduling** | `StaffShiftsPage.tsx`, `ManagerSchedulePage.tsx` | `useRealtimeTables('workforce', ['shifts', 'leave_requests', 'shift_swaps'])` thay cho kênh rời rạc cũ (giữ fallback cho mock test khi không có `RealtimeManager`). | Đã triển khai & test unit |
| **Staff / Admin Users** | `AdminUsersPage.tsx` | `useRealtimeTables('admin', ['profiles', 'manager_action_requests'])` (Admin xem toàn hệ thống, Manager chỉ chi nhánh mình theo RLS; Staff bị chặn 0 channel). | Đã triển khai & test unit |
| **Payroll & Payslips** | `AdminPayrollPage.tsx`, `StaffPayslipsPage.tsx` | `AdminPayrollPage` chỉ lắng nghe `payroll_periods` (metadata trạng thái, không truyền số tiền lương cá nhân). `StaffPayslipsPage` **không** subscribe Realtime cho `payslips`, chỉ tự làm mới an toàn qua API `/payroll/payslips/me` khi quay lại tab (`visibilitychange`). | Đã triển khai & test unit |
| **Dashboard & Reports** | `ReportsDashboardPage.tsx` | Gỡ polling mù 60s khi `RealtimeManager` đang chạy; thay bằng `useRealtimeTables('admin', ['report_refresh_log'])` và `useRealtimeTables('ops', ['stock_shortages', ...])` (thêm `payments`/`cash_shifts` khi ở preset "Hôm nay"). Giữ fallback polling 60s chỉ khi Realtime không khả dụng. | Đã triển khai & test unit |

---

## 3. Database Migration (Chưa áp dụng lên production)

- Đã tạo migration mới dạng chỉ-thêm (additive, non-destructive): `supabase/migrations/0017_realtime_sync.sql` (không sửa bất kỳ migration `0001..0016` nào):
  1. Thêm idempotent **17 bảng vận hành được duyệt** vào publication `supabase_realtime` (tổng 21/49 bảng; **tuyệt đối không thêm** `employee_sensitive_profiles`, `payslips`, `payslip_lines`, `employment_contracts`, `advances`, `deductions`, `app_settings`, `user_invites`, `audit_log`, `stock_movements`).
  2. Đặt `REPLICA IDENTITY FULL` cho 4 bảng có thao tác `DELETE` kèm filter `branch_id`: `orders`, `shifts`, `menu_items`, `menu_categories`.
  3. Nâng cấp refresh Materialized Views sang `REFRESH MATERIALIZED VIEW CONCURRENTLY` (tận dụng 9 `UNIQUE INDEX` đã có từ `0009_reports.sql`), bổ sung `app.refresh_report_mvs_fast()` (có dirty-check + `pg_try_advisory_xact_lock`), `app.refresh_report_mvs_slow()`, và RPC `public.refresh_report_views_fast()` (chỉ `admin`/`manager`).

---

## 4. Hạng mục chưa kiểm chứng trên môi trường live (Chưa đánh dấu hoàn tất E2E thật)
- Chưa áp dụng `0017_realtime_sync.sql` lên Supabase production/staging thật (đúng giới hạn không thay đổi DB production).
- Chưa chạy `npm run test:db` / `npm run check:rls` trên Docker PostgreSQL local (môi trường hiện tại không chạy Docker daemon).
- Chưa chạy kiểm thử 2 thiết bị thật (live WebSocket + Wi-Fi drop/reconnect) và k6 soak test sau khi áp dụng `0017_realtime_sync.sql` và sửa `wal_level=logical` / `DB_ENC_KEY` trên VPS self-host.
