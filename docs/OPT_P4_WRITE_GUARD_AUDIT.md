# OPT-P4 B4 — ma trận dispatcher/guard cho thao tác ghi

## Kết quả rà soát

`main.tsx` bọc toàn bộ operations, attendance, scheduling, inventory, payroll, reports, admin và privacy client bằng `guardWriteClient`. Mọi method ghi vì thế đều coalesce theo user + namespace + method + payload, queue tối đa 2 và nút dùng `Button/useGuardedAction` sẽ khóa ngay lần bấm đầu.

Các RPC giao dịch dùng `guardSupabase` và `execute_guarded_action` (idempotency key bền vững, advisory lock, retry chỉ cho 429/5xx/mạng):

`submit_order`, `advance_order`, `pay_and_complete_order`, `open_cash_shift`, `close_cash_shift`, `approve_cash_shift`, `save_invoice_result`, `create_purchase_order`, `receive_goods`, `record_waste`, `transfer`, `create_stocktake`, `approve_stocktake`, `resolve_stock_shortage`, `punch`, `register_device`, `review_device_change`, `request_attendance_correction`, `review_attendance_correction`, `resolve_alert`, `save_shift`, `cancel_shift`, `delete_draft_shift`, `publish_week_shifts`, `copy_previous_week_shifts`, `request_leave`, `cancel_leave_request`, `review_leave_request`, `request_shift_swap`, `cancel_shift_swap`, `review_shift_swap`, `run_data_retention_job`.

`0022_guard_retention_intent.sql` đưa tác vụ retention vào cùng dispatcher; replay cùng key chỉ tạo một `data_retention_runs` và payload đổi bị từ chối. Không thay đổi chính sách retention hay ngữ nghĩa audit.

Các ghi trực tiếp còn lại được phân loại là **client guard/coalescing**, vì chúng là CRUD PostgREST hoặc endpoint Fastify có RLS/API state guard riêng, không phải RPC giao dịch có thể tự động gắn intent mà không đổi schema nghiệp vụ:

| Nhóm | Thao tác | Bảo vệ | Retry |
|---|---|---|---|
| Menu | create/update category, create/update item | `guardWriteClient` + RLS/UNIQUE | Không tự retry |
| Lịch | template/availability CRUD | `guardWriteClient` + RLS/exclusion | Không tự retry |
| Chấm công & privacy | consent, data request update | `guardWriteClient` + RLS/append-only | Không tự retry |
| Admin/payroll/reports | create/update/lifecycle/import/settings/export/period writes | `guardWriteClient` + API role/AAL2/audit/state guard | Không tự retry ngoài API policy |

Bốn thao tác đại diện đã có test 5 lần bấm → 1 request (`guarded-button.test.tsx`), queue song song tối đa 2 và retry intent an toàn trong `guarded-action.test.ts`. SQL test `rls_guarded_retention.sql` xác minh dispatcher retention mới.

Rủi ro còn lại: các CRUD trực tiếp không có durable idempotency giữa hai tab/máy với hai intent UUID khác nhau; chúng vẫn được RLS/API guard và không retry tự động. Muốn durable dedupe cho chúng cần migration/RPC riêng, để backlog thay vì tự gộp hai ý định nghiệp vụ độc lập.
