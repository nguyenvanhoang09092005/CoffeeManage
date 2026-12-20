# REALTIME TEST PLAN & VERIFICATION REPORT — CoffeeManage

- **Ngày cập nhật:** 2026-12-20 — Sau OPT-P2
- **Phạm vi kiểm thử:** Unit tests, React integration tests, migration static security tests, TypeScript typecheck, ESLint, production build, bundle budget và secrets scan.

Sau OPT-P2: T5 (receive/waste), T6 (chấm công) và menu dùng polling ≤45s + 10s dung sai mạng/render, không đòi WAL event từ bảng đã prune. Order/payment vẫn invalidation từ orders. RT-SEC-06: UI thu hồi khi focus/poll ≤45s, API từ chối phiên bị khóa ngay (OPT-P3 cache nếu bật có lifecycle eviction và trần 5s). RT-SEC-08: publication đúng orders/cash_shifts/stock_shortages/alerts/report_refresh_log, không phải 21 bảng. Live runner trả exit !=0 khi có case FAIL hoặc cleanup lỗi.

Bundle gate: initial ≤200KB, từng route ≤250KB, total ≤330KB theo quyết định OPT-P3; test giữ chặt hai ngưỡng đầu dù total được nới. Tách admin-users/admin-payroll/admin-other theo probe OPT-P2.

---

## 1. Bộ test tự động đã bổ sung

### 1.1 Unit Tests — `apps/web/src/realtime/realtime-manager.test.ts` (6 tests)
1. **Subscription lifecycle & Duplicate prevention:** Nhiều consumer (`consumer-kds`, `consumer-cashier`, duplicate consumer) cùng `acquire('ops')` chỉ tạo đúng **1 Supabase channel** (`rt:ops:b-1`); release 1 consumer không đóng kênh; release consumer cuối chờ đúng `gracePeriodMs` rồi mới `removeChannel`.
2. **Event batching, Debounce & Targeted Cache Invalidation:** Burst 4 sự kiện `orders` trong cửa sổ 150ms chỉ kích hoạt **1 lần** listener và chỉ invalidate đúng `['kds-orders', 'b-1']` và `['cashier-orders', 'b-1']` (không chạm `['cash-shifts', 'b-1']` hay `['order-menu', 'b-1']`).
3. **Self-mutation deduplication:** `markLocalMutation(['cash-shifts', 'b-1'])` chặn refetch thừa trong vòng 300ms khi sự kiện của chính tab vừa ghi quay về.
4. **Reconnect Backoff, Catch-up Reconciliation & Anti-loop Cap:** Kiểm chứng chuyển trạng thái `connecting` → `connected` → `reconnecting` → `connected` (kèm catch-up invalidate), và dừng retry khi vượt `maxReconnectAttempts` (không tạo reconnect loop vô hạn).
5. **Role Permissions & Forbidden Tables:** `staff` gọi `acquire('admin')` tạo **0 channel**; kiểm tra ma trận toàn bộ 3 vai trò × 4 domain đảm bảo 0/10 bảng nhạy cảm (`FORBIDDEN_REALTIME_TABLES`) được subscribe; `manager` luôn bị gắn `branch_id=eq.<id>`; `getQueryKeysForTable('payslips', ...)` luôn trả `[]`.
6. **Cleanup (`disconnectAll`):** Gỡ toàn bộ channel, hủy mọi timer, đặt trạng thái về `disconnected`, 0 channel rò rỉ.

### 1.2 Integration Tests — `apps/web/src/realtime/RealtimeProvider.test.tsx` (1 test)
- Kiểm chứng vòng đời React Provider kết hợp `AuthProvider` + `QueryClientProvider`: trạng thái `connecting` → `connected`, sự kiện `UPDATE` trên `profiles` của chính user phát ngay `coffeemanage:profile-changed`, và sự kiện `SIGNED_OUT` xóa sạch `QueryClient` cache (`queryClient.clear()`) + đóng toàn bộ channels (`removeChannel`).

### 1.3 Migration Security Tests — `scripts/realtime-migration.test.mjs` (3 tests)
- Xác minh `supabase/migrations/0017_realtime_sync.sql`:
  - Không chứa bất kỳ bảng nhạy cảm/log nào trong danh sách chặn (`employee_sensitive_profiles`, `payslips`, `payslip_lines`, `employment_contracts`, `advances`, `deductions`, `app_settings`, `user_invites`, `audit_log`, `stock_movements`) ở khối `supabase_realtime`.
  - Bật đủ `REPLICA IDENTITY FULL` cho `orders`, `shifts`, `menu_items`, `menu_categories`.
  - Sử dụng `REFRESH MATERIALIZED VIEW CONCURRENTLY` và thu hồi quyền `public`/`anon` trên `public.refresh_report_views_fast()`.

---

## 2. Kết quả chạy kiểm chứng thực tế

| Hạng mục | Lệnh chạy | Kết quả | Chi tiết |
|---|---|---|---|
| **TypeScript Typecheck** | `npm run typecheck` | **PASS** | 0 lỗi trên `@cafe-erp/web` và `@cafe-erp/api`. |
| **ESLint** | `npm run lint` | **PASS** | 0 errors, 0 warnings. |
| **Web Unit & Integration Tests** | `npm run test --workspace=@cafe-erp/web` | **PASS** | **27/27 files, 171/171 tests PASS** (gồm 7 test Realtime mới + 25 test Reports edge cases + 100% test POS/KDS/Cashier/Inventory/Attendance/Scheduling/Payroll/Admin/Auth). |
| **API Unit & Security Tests** | `npm run test --workspace=@cafe-erp/api` | **PASS** | **18/18 files, 94/94 tests PASS**. |
| **Script & Migration Security Tests** | `npm run test:scripts` | **PASS** | **13/13 files, 69/69 tests PASS** (gồm 3 test mới cho `0017_realtime_sync.sql`). |
| **Production Build** | `npm run build` | **PASS** | Build xanh cả `@cafe-erp/web` (PWA + manifest) và `@cafe-erp/api`. |
| **Secrets Scan** | `npm run check:secrets` | **PASS** | 45 commits scanned, 0 leaks, 0 forbidden web references. |
| **Bundle Budget** | `npm run check:bundle` | **PASS** | Initial JS `188.4 KB` (≤ 200 KB), heaviest route `feature-operations` `246.9 KB` (≤ 250 KB), total app `299.9 KB` (≤ 300 KB). |
| **DB / RLS Tests** | `npm run test:db`, `npm run check:rls` | **NOT RUN (No Docker)** | Cần chạy khi bật Docker PostgreSQL local hoặc trên CI trước khi áp dụng `0017_realtime_sync.sql`. |

---

## 3. Kế hoạch kiểm thử Live / Staging trước Go-Live (Chưa chạy trong phiên này)

1. **Áp dụng migration & kiểm tra RLS trên Staging:**
   - Chạy `supabase db push` (hoặc áp dụng `0017_realtime_sync.sql` trên staging), chạy `npm run test:db` và `npm run check:rls` xác nhận 49/49 bảng bật RLS và đúng 21 bảng trong `pg_publication_tables WHERE pubname = 'supabase_realtime'`.
2. **Kiểm thử 2–3 thiết bị thật (POS + KDS + Cashier + Manager):**
   - Tạo đơn trên `OrderPage` → `KdsPage` nhận đơn & phát chuông `< 1s` không cần F5.
   - `KdsPage` bấm "Đã phục vụ" → `CashierPage` tự hiện đơn chờ thanh toán `< 1s`.
   - `CashierPage` thu tiền → tắt Wi-Fi giữa chừng rồi bật lại → không tạo payment trùng (`p_idempotency_key`), trạng thái tự đồng bộ.
   - `MenuManagePage` ẩn món → `OrderPage` tự cập nhật `< 1.5s`.
   - Bán đơn gây thiếu nguyên liệu → `InventoryPage` tự hiện cảnh báo `stock_shortages`.
   - Admin khóa tài khoản `staff` đang mở 2 tab → cả 2 tab tự đăng xuất và xóa cache trong `< 2s`.
3. **Kiểm thử bảo mật Realtime (`RT-SEC-01..08`):**
   - Dùng tài khoản `staff` chi nhánh A mở DevTools cố subscribe `orders` không có filter → xác nhận 0 event từ chi nhánh B.
   - Cố subscribe `payslips`, `employee_sensitive_profiles`, `app_settings` → xác nhận 0 event.
4. **Kiểm thử tải (k6 + Soak Test):**
   - Chạy `tests/perf/order-load.js` (sau khi cập nhật RPC `submit_order`) với 50 thiết bị đồng thời, xác nhận `p95 < 500ms` và KDS chạy 8 giờ không rò rỉ bộ nhớ.
