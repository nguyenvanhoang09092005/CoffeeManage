# Cơ sở dữ liệu & phân quyền (P1 trở đi)

`templates/0001_foundation.sql` đã có: branches, profiles, audit_log (bất biến), menu_items, orders, order_items, hàm RLS `app.user_role()/user_branch()/is_manager_up()`, `advance_order()`. Đã kiểm thử bằng `templates/tests/rls_foundation.sql`. Các bảng sau thêm theo cùng khuôn.

## Khuôn bảng mới
1. `id uuid pk`, `branch_id` (nếu theo chi nhánh), `created_at`, khóa ngoại + index cho cột lọc/join.
2. `enable row level security`; GRANT tối thiểu cho `authenticated`; policy dùng `(select app.user_role())` (bọc select để Postgres cache).
3. Ghi nhạy cảm (lương, kho, role) **không** có policy INSERT/UPDATE trực tiếp → chỉ qua RPC/API.
4. Trigger `app.audit()` cho bảng nhạy cảm. Test RLS cho 3 vai trò + chi nhánh khác + tài khoản bị khóa.

## Ma trận quyền mặc định
| Dữ liệu | staff | manager | admin |
|---|---|---|---|
| Đơn hàng | tạo, xem chi nhánh mình | + hủy, hoàn tiền | tất cả chi nhánh |
| Chấm công | của mình | xem/duyệt chi nhánh mình | tất cả |
| Lịch | xem lịch mình + chi nhánh, xin nghỉ/đổi ca | xếp, duyệt | tất cả |
| Kho | xem tồn, ghi hao hụt trong ca | nhập/xuất/kiểm kê | + duyệt chênh lệch lớn |
| Lương | **chỉ phiếu lương của mình** | xem giờ công, KHÔNG xem lương | tính, duyệt, khóa kỳ |
| Báo cáo | không | chi nhánh mình | tất cả, xuất file |
| User/role/cài đặt/audit | không | xem nhân viên chi nhánh | toàn quyền (qua API + MFA) |

## Bảng cần tạo (tên gợi ý)
- **Chấm công**: `attendance_punches` (user_id, branch_id, kind in/out, server_at, lat/lng, device_id, ip, method, photo_path; **chỉ thêm, không sửa**), `attendance_corrections` (đề xuất sửa → manager duyệt, lưu lý do), `attendance_days` (tổng hợp theo ngày, tính bằng hàm).
- **Lịch**: `shift_templates`, `shifts` (user_id, branch_id, start_at, end_at, status), `availability`, `leave_requests`, `shift_swaps`.
- **Kho**: `inventory_items` (đơn vị gốc), `unit_conversions`, `suppliers`, `recipes` + `recipe_lines`, `stock_movements` (sổ cái chỉ thêm: in/out/adjust/waste/transfer, qty có dấu, unit_cost, ref), `stock_levels` (tồn hiện tại, cập nhật trong cùng giao dịch, `check (qty >= 0)`), `purchase_orders` + `po_lines`, `stocktakes` + `stocktake_lines`, `batches` (HSD, FEFO).
- **Lương**: `employment_contracts` (kiểu lương: giờ/tháng, mức, ngày hiệu lực), `payroll_periods` (draft→reviewed→approved→locked), `payslips` + `payslip_lines` (từng khoản, có `source`), `advances` (ứng lương), `deductions`.
- **Hệ thống**: `legal_params` (key, value, effective_from, source_url — mọi tham số luật), `consents` (user_id, version, accepted_at), `data_requests` (truy cập/xóa dữ liệu), `idempotency_keys`.
- **Thanh toán**: `payments` (order_id, method cash/transfer, amount_vnd, shift_id), `cash_shifts` (mở/đóng két, chênh lệch), `invoices` (order_id, provider, số HĐ, mã tra cứu, trạng thái).

## Quy tắc đúng-đắn dữ liệu
- Số dư/tồn: không `UPDATE qty = qty - x` từ client; dùng RPC khóa dòng (`for update`), ghi `stock_movements` + cập nhật `stock_levels` cùng giao dịch.
- Dữ liệu đã chốt (kỳ lương `locked`, ca đã đóng) bị trigger chặn sửa; muốn sửa → bút toán điều chỉnh mới.
- Cột thời gian `timestamptz`; chặn trùng ca bằng `exclude using gist (user_id with =, tstzrange(start_at,end_at) with &&)`.
- Cấu hình DB: `statement_timeout = 5s` (role authenticated), `idle_in_transaction_session_timeout = 10s`, pool qua Supavisor/pgbouncer.
- MFA: bảng nhạy cảm (lương, role, báo cáo xuất) thêm điều kiện `(select auth.jwt()->>'aal') = 'aal2'` vào policy hoặc kiểm tra ở API.
- Thu hồi quyền: role/branch/is_active đọc từ `profiles` (không từ JWT claim) nên khóa tài khoản có hiệu lực ngay.

## Test bắt buộc cho mỗi bảng mới
Staff A thấy gì/không thấy gì; staff chi nhánh khác; manager khác chi nhánh; tự nâng quyền; sửa dữ liệu đã khóa; tài khoản `is_active=false`; truy vấn không đăng nhập (anon) phải 0 dòng/lỗi. Dòng cuối của file test luôn là kiểm tra "mọi bảng public bật RLS".
