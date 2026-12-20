# OPT-P0 — Khảo sát DB trước dọn dẹp

## 1. Phạm vi, snapshot và phương pháp

Đã đọc đủ migration **0001–0018** và DB dev bằng **BEGIN READ ONLY → SELECT → ROLLBACK**. PostgreSQL **17.12**; snapshot lấy lúc **2026-12-20 05:41:17 UTC (12:41:17 Việt Nam)**. Không sửa schema, publication, RPC hoặc dữ liệu nghiệp vụ trên dev. Không lưu nội dung hồ sơ, email, bí mật hay chuỗi kết nối.

Kết quả: **49 bảng public có RLS, 0 ordinary view, 9 materialized view reporting, 169 index, 96 function ứng dụng, 93 trigger ứng dụng, 68 policy (66 public + 2 storage), 21 bảng Realtime**. Loại function của extension và FK trigger nội bộ khỏi danh mục ứng dụng; schema Supabase quản lý không phải đối tượng dọn dẹp.

Rows là COUNT(*) thật, bytes là pg_total_relation_size; idx_scan lấy từ pg_stat_user_indexes. Stats reset DB: **2026-11-19 16:32:01 UTC**. Index mới tạo có thời gian quan sát ngắn hơn stats_reset. 0 dòng hoặc idx_scan=0 không chứng minh không dùng; PK/UNIQUE vẫn thi hành ràng buộc. Các COUNT chạy trong cùng transaction READ COMMITTED nên không bảo đảm snapshot đồng thời nếu người khác đang ghi dev.

Grep whole-word trên code/SQL/RPC/trigger/view/policy/test/seed ở apps, supabase, scripts, tests, deploy, .github, .agent; loại .env/node_modules/dist/build, kể cả file chưa commit. Phụ lục A giữ mọi file:dòng theo bảng, B có từng index và DDL, C có FK và định nghĩa MV. Phân biệt consumer production với khai báo/fixture. Consumer động hoặc ngoài repo cần kiểm tra riêng trước khi DROP.

## 2. Từng bảng / view / materialized view

Không có ordinary view. MV không hỗ trợ RLS trực tiếp: giữ schema reporting và RPC có kiểm quyền. Mọi bảng/MV hiện đánh giá **Giữ**, với lý do ở từng hàng; không có bảng được chứng minh an toàn để gộp/xóa. Index và idx_scan của mỗi relation nằm ở cùng hàng và phụ lục B.

| Relation | Mục đích | DDL cuối + consumer production (file:dòng) | Rows / bytes | Realtime | Index: idx_scan | Đánh giá / lý do |
|---|---|---|---|---|---|---|
| public.advances | Tạm ứng nhân viên theo kỳ lương | supabase/migrations/0008_payroll.sql:225; apps/api/src/routes/payroll.ts:349 | 0 / 49152 | Không | advances_period_user_idx: 44; advances_pkey: 4 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.alerts | Cảnh báo chấm công/vận hành cần quản lý xử lý | supabase/migrations/0005_attendance.sql:126; apps/web/src/components/reports/ActionRequiredList.tsx:9,15,20,31,39,56 | 0 / 65536 | Có | alerts_branch_status_idx: 20; alerts_pkey: 6; alerts_user_created_idx: 40 | Giữ — 3 FK liên quan; còn consumer/policy/trigger/test |
| public.app_settings | Cấu hình hệ thống và mật khẩu mặc định mã hóa | supabase/migrations/0016_admin_complete_g1_g6.sql:11; apps/api/src/services/app-settings.ts:85,87,177,180,189,208 | 6 / 32768 | Không | app_settings_pkey: 9 | Giữ — 1 FK liên quan; còn consumer/policy/trigger/test |
| public.attendance_corrections | Đề xuất sửa công với giá trị cũ/mới và phê duyệt | supabase/migrations/0005_attendance.sql:106; apps/web/src/features/attendance/supabase-attendance-client.ts:215 | 0 / 32768 | Có | attendance_corrections_branch_status_idx: 16; attendance_corrections_pkey: 4; attendance_corrections_user_date_idx: 40 | Giữ — 5 FK liên quan; còn consumer/policy/trigger/test |
| public.attendance_days | Tổng hợp ngày công và khóa sau chốt lương | supabase/migrations/0005_attendance.sql:69; apps/api/src/services/payroll.ts:759,765,932 | 0 / 65536 | Không | attendance_days_branch_date_idx: 767; attendance_days_pkey: 26; attendance_days_user_id_work_date_key: 169 | Giữ — 3 FK liên quan; còn consumer/policy/trigger/test |
| public.attendance_punches | Lượt chấm công gốc bằng giờ server, bất biến | supabase/migrations/0005_attendance.sql:43; apps/api/src/services/admin-users.ts:1454 | 0 / 81920 | Có | attendance_punches_branch_date_idx: 27; attendance_punches_pkey: 9; attendance_punches_user_date_idx: 97; attendance_punches_user_server_idx: 70 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.audit_log | Nhật ký kiểm toán bất biến cho mọi thay đổi nhạy cảm | supabase/migrations/0001_foundation.sql:54; apps/api/src/routes/payroll.ts:478,497 | 549 / 647168 | Không | audit_log_at_idx: 6; audit_log_entity_at_idx: 0; audit_log_pkey: 5 | Giữ — 0 FK liên quan; còn consumer/policy/trigger/test |
| public.availability | Khung giờ nhân viên có thể làm | supabase/migrations/0006_scheduling.sql:80; apps/web/src/features/scheduling/supabase-scheduling-client.ts:227,239,256 | 0 / 32768 | Không | availability_branch_weekday_idx: 54; availability_pkey: 2; availability_user_weekday_idx: 66 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.batches | Lô tồn theo hạn dùng/nhập phục vụ FEFO | supabase/migrations/0007_inventory.sql:235; apps/web/src/features/inventory/inventory-context.tsx:20 | 1 / 98304 | Không | batches_branch_expiry_idx: 0; batches_fefo_idx: 213; batches_pkey: 82 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.branches | Chi nhánh, vùng lương, tọa độ và geofence | supabase/migrations/0001_foundation.sql:15; apps/api/src/app.ts:7,25 | 2 / 65536 | Không | branches_pkey: 938 | Giữ — 34 FK liên quan; còn consumer/policy/trigger/test |
| public.cash_shifts | Ca két, tiền mở/đóng, đối soát và phê duyệt | supabase/migrations/0004_order_kds_payments.sql:55; apps/web/src/features/operations/supabase-operations-client.ts:473,485 | 4 / 65536 | Có | cash_shifts_branch_opened_idx: 77; cash_shifts_one_open_per_branch: 8; cash_shifts_pkey: 64 | Giữ — 5 FK liên quan; còn consumer/policy/trigger/test |
| public.consents | Đồng ý xử lý dữ liệu có phiên bản, append-only | supabase/migrations/0002_system_legal_mfa.sql:98; apps/web/src/features/attendance/supabase-attendance-client.ts:268,287 | 0 / 32768 | Không | consents_pkey: 4; consents_user_accepted_idx: 82; consents_user_id_version_purpose_key: 47 | Giữ — 1 FK liên quan; còn consumer/policy/trigger/test |
| public.data_requests | Yêu cầu truy cập/chỉnh sửa/xóa/xuất dữ liệu cá nhân | supabase/migrations/0002_system_legal_mfa.sql:118; apps/web/src/features/privacy/supabase-privacy-client.ts:84,93,103,114 | 1 / 65536 | Không | data_requests_pkey: 5; data_requests_status_created_idx: 0; data_requests_user_created_idx: 65 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.data_retention_runs | Nhật ký dry-run/thực thi retention và ẩn danh | supabase/migrations/0010_p9_hardening_legal.sql:46; apps/web/src/features/privacy/supabase-privacy-client.ts:131 | 1 / 49152 | Không | data_retention_runs_pkey: 1; data_retention_runs_ran_at_idx: 0 | Giữ — 1 FK liên quan; còn consumer/policy/trigger/test |
| public.deductions | Khấu trừ, thưởng và điều chỉnh kỳ lương | supabase/migrations/0008_payroll.sql:238; apps/api/src/routes/payroll.ts:347,368 | 0 / 24576 | Không | deductions_period_user_idx: 44; deductions_pkey: 2 | Giữ — 5 FK liên quan; còn consumer/policy/trigger/test |
| public.devices | Thiết bị chấm công đã duyệt/pending/revoked | supabase/migrations/0005_attendance.sql:24; apps/web/src/features/attendance/supabase-attendance-client.ts:141 | 0 / 81920 | Có | devices_branch_status_idx: 9; devices_device_active_idx: 126; devices_pkey: 39; devices_user_active_uidx: 14 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.employee_sensitive_profiles | CCCD mã hóa tách khỏi hồ sơ thông thường | supabase/migrations/0015_admin_users_and_branches.sql:26; apps/api/src/services/admin-users.ts:801,896,1052 | 2 / 32768 | Không | employee_sensitive_profiles_pkey: 25 | Giữ — 1 FK liên quan; còn consumer/policy/trigger/test |
| public.employment_contracts | Hợp đồng và mức lương có ngày hiệu lực | supabase/migrations/0008_payroll.sql:126; apps/api/src/services/admin-branches.ts:207 | 0 / 40960 | Không | employment_contracts_branch_eff_idx: 12; employment_contracts_no_overlap: 40; employment_contracts_pkey: 3; employment_contracts_user_eff_idx: 15 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.idempotency_keys | Khóa chống thực hiện trùng và thời điểm hết hạn | supabase/migrations/0002_system_legal_mfa.sql:134; Gián tiếp qua RPC/MV/trigger; xem A | 0 / 32768 | Không | idempotency_keys_actor_idx: 73; idempotency_keys_expires_idx: 1; idempotency_keys_pkey: 2 | Giữ — 1 FK liên quan; còn consumer/policy/trigger/test |
| public.inventory_items | Danh mục nguyên liệu/đơn vị cơ sở/ngưỡng tồn | supabase/migrations/0007_inventory.sql:34; apps/api/src/services/admin-branches.ts:209 | 1 / 65536 | Không | inventory_items_branch_active_idx: 245; inventory_items_branch_id_name_key: 5; inventory_items_pkey: 659 | Giữ — 9 FK liên quan; còn consumer/policy/trigger/test |
| public.invoices | Kết quả hóa đơn, trạng thái, mã tra cứu | supabase/migrations/0004_order_kds_payments.sql:172; apps/web/src/features/operations/supabase-operations-client.ts:538 | 5 / 98304 | Có | invoices_branch_created_idx: 62; invoices_branch_status_issued_idx: 38; invoices_lookup_code_idx: 0; invoices_order_id_key: 49; invoices_pkey: 6 | Giữ — 3 FK liên quan; còn consumer/policy/trigger/test |
| public.leave_requests | Đơn xin nghỉ và trạng thái xét duyệt | supabase/migrations/0006_scheduling.sql:96; apps/web/src/features/scheduling/supabase-scheduling-client.ts:262,353,356 | 0 / 65536 | Có | leave_requests_branch_status_idx: 86; leave_requests_pkey: 4; leave_requests_user_start_idx: 40 | Giữ — 3 FK liên quan; còn consumer/policy/trigger/test |
| public.legal_params | Tham số pháp lý theo ngày hiệu lực/trạng thái xác minh | supabase/migrations/0002_system_legal_mfa.sql:24; apps/api/src/services/payroll-calculator.ts:405,406,407,408,427,428,429,430 | 14 / 65536 | Không | legal_params_key_effective_from_key: 12; legal_params_key_effective_idx: 44; legal_params_pkey: 5 | Giữ — 0 FK liên quan; còn consumer/policy/trigger/test |
| public.manager_action_requests | Đề nghị khóa/nghỉ việc của manager chờ admin giải quyết | supabase/migrations/0016_admin_complete_g1_g6.sql:127; apps/api/src/services/admin-users-extended.ts:359,374,385,407,424,433 | 0 / 49152 | Có | manager_action_requests_pkey: 0; manager_action_requests_status_idx: 0 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.menu_categories | Danh mục món theo chi nhánh | supabase/migrations/0004_order_kds_payments.sql:6; apps/web/src/features/operations/supabase-operations-client.ts:182,194,214 | 10 / 65536 | Có | menu_categories_branch_id_name_key: 6; menu_categories_branch_sort_idx: 157; menu_categories_pkey: 366 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.menu_items | Món, giá VND nguyên và trạng thái bán | supabase/migrations/0001_foundation.sql:85; apps/web/src/features/operations/supabase-operations-client.ts:52,170,226,242,269,360 | 75 / 90112 | Có | menu_items_branch_category_idx: 359; menu_items_pkey: 79188 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.order_items | Món, số lượng và giá snapshot của đơn | supabase/migrations/0001_foundation.sql:109; apps/web/src/features/operations/supabase-operations-client.ts:65,66,170,360 | 5 / 131072 | Không | order_items_order_idx: 78101; order_items_pkey: 1 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.orders | Đơn hàng và trạng thái POS/KDS/phục vụ/thanh toán | supabase/migrations/0001_foundation.sql:95; apps/api/src/services/admin-branches.ts:204,206,215 | 5 / 319488 | Có | orders_branch_open_idx: 91; orders_branch_status_created_idx: 133; orders_client_key_key: 425; orders_pkey: 171406 | Giữ — 6 FK liên quan; còn consumer/policy/trigger/test |
| public.payments | Giao dịch thanh toán bất biến và idempotency | supabase/migrations/0004_order_kds_payments.sql:110; apps/web/src/features/operations/supabase-operations-client.ts:459 | 5 / 114688 | Có | payments_branch_idempotency_key_uq: 0; payments_branch_paid_idx: 0; payments_branch_status_paid_idx: 114; payments_order_idx: 249; payments_pkey: 2; payments_shift_idx: 8 | Giữ — 5 FK liên quan; còn consumer/policy/trigger/test |
| public.payroll_periods | Kỳ lương: draft/reviewed/approved/locked | supabase/migrations/0008_payroll.sql:155; apps/api/src/services/admin-branches.ts:210 | 0 / 65536 | Có | payroll_periods_branch_id_period_code_key: 98; payroll_periods_branch_status_idx: 59; payroll_periods_pkey: 81 | Giữ — 10 FK liên quan; còn consumer/policy/trigger/test |
| public.payslip_lines | Dòng thu nhập/khấu trừ và nguồn tính lương | supabase/migrations/0008_payroll.sql:208; apps/api/src/services/payroll.ts:486 | 0 / 65536 | Không | payslip_lines_payslip_idx: 5; payslip_lines_period_user_idx: 34; payslip_lines_pkey: 6 | Giữ — 3 FK liên quan; còn consumer/policy/trigger/test |
| public.payslips | Tổng hợp phiếu lương theo nhân viên/kỳ | supabase/migrations/0008_payroll.sql:179; apps/api/src/routes/payroll.ts:386,444,446,455,456,463,465,470,471,480,499 | 0 / 81920 | Không | payslips_period_id_user_id_key: 2; payslips_period_idx: 30; payslips_pkey: 26; payslips_user_period_idx: 61 | Giữ — 5 FK liên quan; còn consumer/policy/trigger/test |
| public.po_lines | Dòng nguyên liệu và số lượng đơn mua | supabase/migrations/0007_inventory.sql:215; apps/web/src/features/inventory/supabase-inventory-client.ts:168 | 1 / 65536 | Không | po_lines_item_idx: 5; po_lines_pkey: 46; po_lines_po_idx: 77 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.profiles | Hồ sơ nhân viên, role, chi nhánh, trạng thái truy cập | supabase/migrations/0001_foundation.sql:25; apps/api/src/services/admin-branches.ts:204,205,214 | 7 / 131072 | Có | profiles_approval_status_idx: 0; profiles_branch_role_active_idx: 0; profiles_created_by_created_at_idx: 0; profiles_deleted_at_idx: 0; profiles_pkey: 2244 | Giữ — 60 FK liên quan; còn consumer/policy/trigger/test |
| public.purchase_orders | Đơn đặt mua và trạng thái nhận hàng | supabase/migrations/0007_inventory.sql:190; apps/web/src/features/inventory/supabase-inventory-client.ts:164 | 1 / 49152 | Có | purchase_orders_branch_status_idx: 168; purchase_orders_pkey: 108 | Giữ — 5 FK liên quan; còn consumer/policy/trigger/test |
| public.recipe_lines | Định lượng nguyên liệu của công thức | supabase/migrations/0007_inventory.sql:154; Gián tiếp qua RPC/MV/trigger; xem A | 1 / 73728 | Không | recipe_lines_item_idx: 3; recipe_lines_pkey: 0; recipe_lines_recipe_id_item_id_key: 0; recipe_lines_recipe_idx: 31 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.recipes | Công thức gắn món và chi nhánh | supabase/migrations/0007_inventory.sql:117; Gián tiếp qua RPC/MV/trigger; xem A | 1 / 65536 | Không | recipes_branch_menu_idx: 59; recipes_menu_item_id_key: 33; recipes_pkey: 55 | Giữ — 3 FK liên quan; còn consumer/policy/trigger/test |
| public.report_refresh_log | Nhật ký và tín hiệu đồng bộ refresh báo cáo | supabase/migrations/0009_reports.sql:347; apps/api/src/services/reports.ts:351 | 10 / 65536 | Có | report_refresh_log_branch_refreshed_idx: 7; report_refresh_log_pkey: 6; report_refresh_log_refreshed_at_idx: 0 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.shift_swaps | Yêu cầu đổi ca hai chiều và phê duyệt | supabase/migrations/0006_scheduling.sql:115; apps/web/src/features/scheduling/supabase-scheduling-client.ts:301,364,367 | 0 / 81920 | Có | shift_swaps_branch_status_idx: 86; shift_swaps_pkey: 2; shift_swaps_requester_idx: 40; shift_swaps_target_idx: 40 | Giữ — 6 FK liên quan; còn consumer/policy/trigger/test |
| public.shift_templates | Mẫu ca theo chi nhánh/khung giờ/vị trí | supabase/migrations/0006_scheduling.sql:35; apps/web/src/features/scheduling/supabase-scheduling-client.ts:130,142,157 | 1 / 49152 | Không | shift_templates_branch_active_idx: 73; shift_templates_pkey: 2 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.shifts | Phân công ca làm: nháp/công bố/hủy | supabase/migrations/0006_scheduling.sql:49; apps/api/src/services/admin-branches.ts:204,208,217 | 1 / 90112 | Có | shifts_branch_start_idx: 70; shifts_branch_status_start_idx: 34; shifts_no_overlap_per_user: 38; shifts_pkey: 20; shifts_user_start_idx: 61 | Giữ — 7 FK liên quan; còn consumer/policy/trigger/test |
| public.stock_levels | Tồn tổng hợp và giá vốn bình quân gia quyền | supabase/migrations/0007_inventory.sql:261; apps/web/src/features/inventory/supabase-inventory-client.ts:157 | 1 / 73728 | Có | stock_levels_branch_id_item_id_key: 51; stock_levels_pkey: 34 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.stock_movements | Sổ biến động tồn có nguồn tham chiếu, bất biến | supabase/migrations/0007_inventory.sql:278; apps/web/src/features/inventory/supabase-inventory-client.ts:176 | 2 / 114688 | Không | stock_movements_branch_item_created_idx: 8; stock_movements_branch_type_created_idx: 170; stock_movements_pkey: 5; stock_movements_ref_idx: 0 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.stock_shortages | Thiếu hụt khi bán vượt tồn, ghi và xử lý riêng | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:9; apps/web/src/features/inventory/supabase-inventory-client.ts:181 | 2 / 81920 | Có | stock_shortages_branch_status_idx: 0; stock_shortages_item_idx: 383; stock_shortages_pkey: 11; stock_shortages_ref_idx: 6 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.stocktake_lines | Số đếm và chênh lệch từng nguyên liệu kiểm kê | supabase/migrations/0007_inventory.sql:354; apps/web/src/features/inventory/supabase-inventory-client.ts:174 | 0 / 81920 | Không | stocktake_lines_item_idx: 2; stocktake_lines_pkey: 4; stocktake_lines_st_idx: 5; stocktake_lines_stocktake_id_item_id_key: 0 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.stocktakes | Phiếu kiểm kê và phê duyệt điều chỉnh | supabase/migrations/0007_inventory.sql:311; apps/web/src/features/inventory/inventory-context.tsx:22 | 0 / 65536 | Có | stocktakes_branch_approved_idx: 31; stocktakes_branch_status_idx: 165; stocktakes_pkey: 13 | Giữ — 4 FK liên quan; còn consumer/policy/trigger/test |
| public.suppliers | Danh mục nhà cung cấp theo chi nhánh | supabase/migrations/0007_inventory.sql:92; apps/web/src/features/inventory/inventory-context.tsx:18 | 1 / 65536 | Không | suppliers_branch_active_idx: 170; suppliers_branch_id_name_key: 0; suppliers_pkey: 44 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.unit_conversions | Quy đổi đơn vị mua/bán về đơn vị cơ sở | supabase/migrations/0007_inventory.sql:59; apps/web/src/features/inventory/supabase-inventory-client.ts:155 | 0 / 65536 | Không | unit_conversions_branch_item_idx: 141; unit_conversions_item_id_unit_name_key: 5; unit_conversions_pkey: 1 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| public.user_invites | Lời mời tài khoản, trạng thái gửi và hạn dùng | supabase/migrations/0016_admin_complete_g1_g6.sql:92; apps/api/src/services/admin-users-extended.ts:106,115,126 | 2 / 65536 | Không | user_invites_inviter_sent_idx: 14; user_invites_pkey: 1; user_invites_user_idx: 21 | Giữ — 2 FK liên quan; còn consumer/policy/trigger/test |
| reporting.mv_attendance_summary_daily | MV tổng hợp chấm công theo ngày | supabase/migrations/0009_reports.sql:284; Gián tiếp qua RPC/MV/trigger; xem A | 0 / 16384 | Không | mv_attendance_summary_daily_date_branch_idx: 217; mv_attendance_summary_daily_uidx: 164 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_cogs_margin_daily | MV giá vốn/lãi gộp theo ngày | supabase/migrations/0009_reports.sql:138; Gián tiếp qua RPC/MV/trigger; xem A | 2 / 49152 | Không | mv_cogs_margin_daily_date_branch_idx: 0; mv_cogs_margin_daily_uidx: 0 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_inventory_variance_daily | MV chênh lệch kiểm kê theo ngày | supabase/migrations/0009_reports.sql:245; Gián tiếp qua RPC/MV/trigger; xem A | 0 / 16384 | Không | mv_inventory_variance_daily_date_branch_idx: 268; mv_inventory_variance_daily_uidx: 182 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_invoice_reconciliation_daily | MV đối soát hóa đơn và thanh toán | supabase/migrations/0009_reports.sql:305; Gián tiếp qua RPC/MV/trigger; xem A | 2 / 49152 | Không | mv_invoice_reconciliation_daily_date_branch_idx: 0; mv_invoice_reconciliation_daily_uidx: 0 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_labor_cost_monthly | MV chi phí lao động theo tháng | supabase/migrations/0009_reports.sql:191; Gián tiếp qua RPC/MV/trigger; xem A | 0 / 24576 | Không | mv_labor_cost_monthly_code_branch_idx: 0; mv_labor_cost_monthly_uidx: 218 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_revenue_by_category | MV doanh thu theo danh mục món | supabase/migrations/0009_reports.sql:70; Gián tiếp qua RPC/MV/trigger; xem A | 3 / 57344 | Không | mv_revenue_by_category_date_branch_idx: 0; mv_revenue_by_category_uidx: 0 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_revenue_daily | MV doanh thu theo ngày/chi nhánh | supabase/migrations/0009_reports.sql:30; Gián tiếp qua RPC/MV/trigger; xem A | 4 / 49152 | Không | mv_revenue_daily_date_branch_idx: 0; mv_revenue_daily_uidx: 0 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_revenue_hourly | MV doanh thu theo giờ Việt Nam | supabase/migrations/0009_reports.sql:49; Gián tiếp qua RPC/MV/trigger; xem A | 3 / 49152 | Không | mv_revenue_hourly_date_branch_idx: 0; mv_revenue_hourly_uidx: 0 | Giữ — RPC báo cáo + refresh cần MV |
| reporting.mv_top_items | MV món bán chạy | supabase/migrations/0009_reports.sql:102; Gián tiếp qua RPC/MV/trigger; xem A | 4 / 57344 | Không | mv_top_items_date_branch_rev_idx: 0; mv_top_items_uidx: 0 | Giữ — RPC báo cáo + refresh cần MV |

### Publication live

`public.alerts`, `public.attendance_corrections`, `public.attendance_punches`, `public.cash_shifts`, `public.devices`, `public.invoices`, `public.leave_requests`, `public.manager_action_requests`, `public.menu_categories`, `public.menu_items`, `public.orders`, `public.payments`, `public.payroll_periods`, `public.profiles`, `public.purchase_orders`, `public.report_refresh_log`, `public.shift_swaps`, `public.shifts`, `public.stock_levels`, `public.stock_shortages`, `public.stocktakes`.

Orders từ 0001:226; shifts/leave_requests/shift_swaps từ 0006:946–948; 17 bảng còn lại từ 0017:10–44. Không có bảng nhạy cảm lương/CCCD/settings/invites/audit_log/stock_movements được publish. Không thay đổi membership trong OPT-P0.

## 3. Function, trigger, policy hiện hữu

Danh mục live đối chiếu khai báo CREATE/CREATE OR REPLACE trong 18 migration; thay thế cùng tên không được đếm thành function mới. Signature live xác định overload còn tồn tại. O trong trigger nghĩa là enabled cho thao tác thông thường.

### 3.1 Functions (96)

| Function(signature) | Returns | SECURITY DEFINER | Khai báo cuối |
|---|---|---|---|
| app.add_stock_batch(p_branch uuid, p_item uuid, p_qty numeric, p_total_cost_vnd bigint, p_type stock_movement_type, p_po_id uuid, p_expiry_date date, p_lot_code text, p_ref_type text, p_ref_id uuid, p_reason text, p_actor uuid) | stock_levels | Có | supabase/migrations/0007_inventory.sql:397 |
| app.audit() | trigger | Có | supabase/migrations/0003_p1_fixes.sql:127 |
| app.audit_app_settings() | trigger | Có | supabase/migrations/0016_admin_complete_g1_g6.sql:34 |
| app.consents_before_insert() | trigger | Không | supabase/migrations/0003_p1_fixes.sql:65 |
| app.consume_stock_fefo(p_branch uuid, p_item uuid, p_qty numeric, p_type stock_movement_type, p_ref_type text, p_ref_id uuid, p_reason text, p_actor uuid, p_allow_shortage boolean) | jsonb | Có | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:75 |
| app.deny_mutation() | trigger | Không | supabase/migrations/0001_foundation.sql:66 |
| app.enforce_punch_rate_limit() | trigger | Có | supabase/migrations/0010_p9_hardening_legal.sql:294 |
| app.ensure_and_lock_stock_level(p_branch uuid, p_item uuid) | stock_levels | Có | supabase/migrations/0007_inventory.sql:376 |
| app.guard_cash_shift_immutability() | trigger | Không | supabase/migrations/0004_order_kds_payments.sql:82 |
| app.guard_invoices_immutability() | trigger | Không | supabase/migrations/0004_order_kds_payments.sql:192 |
| app.guard_locked_attendance_day() | trigger | Không | supabase/migrations/0005_attendance.sql:94 |
| app.guard_locked_employment_contract() | trigger | Có | supabase/migrations/0008_payroll.sql:362 |
| app.guard_locked_payroll_child() | trigger | Có | supabase/migrations/0008_payroll.sql:323 |
| app.guard_payments_immutability() | trigger | Không | supabase/migrations/0004_order_kds_payments.sql:137 |
| app.guard_payroll_period_mutation() | trigger | Có | supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:215 |
| app.guard_published_shift_mutation() | trigger | Không | supabase/migrations/0006_scheduling.sql:157 |
| app.guard_stocktake_immutability() | trigger | Không | supabase/migrations/0007_inventory.sql:330 |
| app.has_permission(p_perm text) | boolean | Có | supabase/migrations/0016_admin_complete_g1_g6.sql:199 |
| app.haversine_meters(p_lat1 double precision, p_lng1 double precision, p_lat2 double precision, p_lng2 double precision) | integer | Không | supabase/migrations/0005_attendance.sql:165 |
| app.is_attendance_locked(p_user_id uuid, p_branch_id uuid, p_work_date date) | boolean | Có | supabase/migrations/0005_attendance.sql:236 |
| app.is_manager_up() | boolean | Có | supabase/migrations/0001_foundation.sql:46 |
| app.lock_attendance_on_payroll_lock() | trigger | Có | supabase/migrations/0008_payroll.sql:304 |
| app.lookup_scheduled_shift(p_user_id uuid, p_branch_id uuid, p_work_date date, p_at timestamp with time zone) | TABLE(shift_id uuid, start_at timestamp with time zone, end_at timestamp with time zone) | Có | supabase/migrations/0005_attendance.sql:271 |
| app.night_minutes_vn(p_start timestamp with time zone, p_end timestamp with time zone) | integer | Không | supabase/migrations/0005_attendance.sql:186 |
| app.order_item_price() | trigger | Có | supabase/migrations/0001_foundation.sql:120 |
| app.order_total() | trigger | Có | supabase/migrations/0001_foundation.sql:133 |
| app.orders_before_insert() | trigger | Không | supabase/migrations/0003_p1_fixes.sql:44 |
| app.payroll_touch_updated_at() | trigger | Không | supabase/migrations/0008_payroll.sql:256 |
| app.prevent_branch_delete_with_data() | trigger | Có | supabase/migrations/0015_admin_users_and_branches.sql:231 |
| app.prevent_last_active_admin_loss() | trigger | Có | supabase/migrations/0015_admin_users_and_branches.sql:81 |
| app.recompute_attendance_day(p_user_id uuid, p_branch_id uuid, p_work_date date) | attendance_days | Có | supabase/migrations/0005_attendance.sql:307 |
| app.refresh_all_report_mvs(p_trigger_source text, p_branch_id uuid) | report_refresh_log | Có | supabase/migrations/0017_realtime_sync.sql:166 |
| app.refresh_report_mvs_fast(p_trigger_source text, p_branch_id uuid, p_skip_if_clean boolean) | report_refresh_log | Có | supabase/migrations/0017_realtime_sync.sql:60 |
| app.refresh_report_mvs_slow(p_trigger_source text, p_branch_id uuid) | report_refresh_log | Có | supabase/migrations/0017_realtime_sync.sql:127 |
| app.require_aal2() | boolean | Có | supabase/migrations/0002_system_legal_mfa.sql:5 |
| app.resolve_report_branch(p_from date, p_to date, p_branch_id uuid) | uuid | Có | supabase/migrations/0009_reports.sql:498 |
| app.set_updated_at() | trigger | Không | supabase/migrations/0003_p1_fixes.sql:107 |
| app.user_branch() | uuid | Có | supabase/migrations/0016_admin_complete_g1_g6.sql:181 |
| app.user_role() | app_role | Có | supabase/migrations/0016_admin_complete_g1_g6.sql:166 |
| app.validate_menu_item_category() | trigger | Có | supabase/migrations/0004_order_kds_payments.sql:26 |
| app.validate_recipe_line_branch() | trigger | Có | supabase/migrations/0007_inventory.sql:166 |
| app.validate_recipe_menu_branch() | trigger | Có | supabase/migrations/0007_inventory.sql:130 |
| app.validate_unit_conversion_branch() | trigger | Có | supabase/migrations/0007_inventory.sql:72 |
| public.admin_reset_user_mfa(p_user_id uuid) | integer | Có | supabase/migrations/0015_admin_users_and_branches.sql:194 |
| public.admin_revoke_user_sessions(p_user_id uuid) | void | Có | supabase/migrations/0003_p1_fixes.sql:175 |
| public.advance_order(p_order uuid, p_to order_status, p_reason text) | orders | Có | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:431 |
| public.approve_cash_shift(p_shift_id uuid, p_note text) | cash_shifts | Có | supabase/migrations/0004_order_kds_payments.sql:497 |
| public.approve_stocktake(p_stocktake_id uuid, p_approve boolean, p_note text) | stocktakes | Có | supabase/migrations/0007_inventory.sql:1070 |
| public.cancel_leave_request(p_leave_id uuid) | leave_requests | Có | supabase/migrations/0006_scheduling.sql:634 |
| public.cancel_shift(p_shift_id uuid, p_reason text) | shifts | Có | supabase/migrations/0006_scheduling.sql:429 |
| public.cancel_shift_swap(p_swap_id uuid) | shift_swaps | Có | supabase/migrations/0006_scheduling.sql:781 |
| public.clear_must_change_password() | void | Có | supabase/migrations/0016_admin_complete_g1_g6.sql:236 |
| public.close_cash_shift(p_shift_id uuid, p_counted_cash_vnd integer, p_note text) | cash_shifts | Có | supabase/migrations/0009_reports.sql:437 |
| public.copy_previous_week_shifts(p_branch_id uuid, p_target_week_start date) | integer | Có | supabase/migrations/0006_scheduling.sql:537 |
| public.create_purchase_order(p_branch_id uuid, p_supplier_id uuid, p_expected_at date, p_note text, p_lines jsonb) | purchase_orders | Có | supabase/migrations/0007_inventory.sql:575 |
| public.create_stocktake(p_branch_id uuid, p_lines jsonb, p_note text) | stocktakes | Có | supabase/migrations/0007_inventory.sql:970 |
| public.delete_draft_shift(p_shift_id uuid) | void | Có | supabase/migrations/0006_scheduling.sql:466 |
| public.list_branch_coworkers(p_branch_id uuid) | TABLE(id uuid, full_name text, role app_role) | Có | supabase/migrations/0006_scheduling.sql:293 |
| public.lock_attendance_period(p_branch_id uuid, p_date_from date, p_date_to date) | integer | Có | supabase/migrations/0005_attendance.sql:1077 |
| public.offboard_employee(p_user_id uuid, p_reason text) | jsonb | Có | supabase/migrations/0010_p9_hardening_legal.sql:202 |
| public.open_cash_shift(p_opening_float_vnd integer) | cash_shifts | Có | supabase/migrations/0004_order_kds_payments.sql:409 |
| public.pay_and_complete_order(p_order_id uuid, p_method payment_method, p_cash_tendered_vnd integer, p_transfer_ref text, p_cash_shift_id uuid, p_idempotency_key uuid) | jsonb | Có | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:261 |
| public.publish_week_shifts(p_branch_id uuid, p_week_start date) | integer | Có | supabase/migrations/0006_scheduling.sql:494 |
| public.punch(p_kind punch_kind, p_lat double precision, p_lng double precision, p_device_id text, p_photo_path text) | jsonb | Có | supabase/migrations/0005_attendance.sql:569 |
| public.receive_goods(p_po_id uuid, p_lines jsonb, p_note text) | purchase_orders | Có | supabase/migrations/0007_inventory.sql:673 |
| public.record_payment(p_order_id uuid, p_method payment_method, p_cash_tendered_vnd integer, p_transfer_ref text, p_cash_shift_id uuid) | payments | Có | supabase/migrations/0012_aud002_cash_shift_lock_and_require.sql:5 |
| public.record_waste(p_item_id uuid, p_qty_base numeric, p_reason text, p_branch_id uuid) | jsonb | Có | supabase/migrations/0007_inventory.sql:784 |
| public.refresh_report_views() | report_refresh_log | Có | supabase/migrations/0009_reports.sql:417 |
| public.refresh_report_views_fast() | report_refresh_log | Có | supabase/migrations/0017_realtime_sync.sql:205 |
| public.register_device(p_device_id text, p_device_label text) | devices | Có | supabase/migrations/0005_attendance.sql:416 |
| public.report_attendance_summary(p_from date, p_to date, p_branch_id uuid) | TABLE(branch_id uuid, work_date date, staff_count integer, total_worked_minutes integer, total_ot_minutes integer, total_night_minutes integer, late_count integer, total_late_minutes integer, early_leave_count integer, missing_punch_out_count integer) | Có | supabase/migrations/0009_reports.sql:752 |
| public.report_cogs_margin(p_from date, p_to date, p_branch_id uuid) | TABLE(branch_id uuid, report_date date, revenue_vnd bigint, cogs_vnd bigint, gross_profit_vnd bigint, gross_margin_bps integer) | Có | supabase/migrations/0009_reports.sql:656 |
| public.report_inventory_variance(p_from date, p_to date, p_branch_id uuid) | TABLE(branch_id uuid, report_date date, stocktake_count integer, net_variance_vnd bigint, abs_variance_vnd bigint, waste_cost_vnd bigint) | Có | supabase/migrations/0009_reports.sql:725 |
| public.report_labor_cost(p_from date, p_to date, p_branch_id uuid) | TABLE(branch_id uuid, period_code text, period_start date, period_end date, period_status payroll_status, employee_count integer, labor_cost_vnd bigint, revenue_vnd bigint, labor_cost_bps integer) | Có | supabase/migrations/0009_reports.sql:683 |
| public.report_reconciliation(p_from date, p_to date, p_branch_id uuid) | TABLE(branch_id uuid, report_date date, report_revenue_vnd bigint, payment_count integer, payment_total_vnd bigint, invoice_count integer, invoice_total_vnd bigint, payment_diff_vnd bigint, invoice_diff_vnd bigint) | Có | supabase/migrations/0009_reports.sql:793 |
| public.report_revenue_by_category(p_from date, p_to date, p_branch_id uuid) | TABLE(category_name text, items_sold integer, revenue_vnd bigint) | Có | supabase/migrations/0009_reports.sql:592 |
| public.report_revenue_daily(p_from date, p_to date, p_branch_id uuid) | TABLE(branch_id uuid, report_date date, method payment_method, order_count integer, payment_count integer, revenue_vnd bigint) | Có | supabase/migrations/0009_reports.sql:537 |
| public.report_revenue_hourly(p_from date, p_to date, p_branch_id uuid) | TABLE(report_hour smallint, order_count integer, revenue_vnd bigint) | Có | supabase/migrations/0009_reports.sql:564 |
| public.report_top_items(p_from date, p_to date, p_branch_id uuid, p_limit integer) | TABLE(menu_item_id uuid, menu_item_name text, category_name text, qty_sold integer, revenue_vnd bigint) | Có | supabase/migrations/0009_reports.sql:620 |
| public.request_attendance_correction(p_work_date date, p_new_first_in_at timestamp with time zone, p_new_last_out_at timestamp with time zone, p_reason text, p_punch_id uuid) | attendance_corrections | Có | supabase/migrations/0005_attendance.sql:847 |
| public.request_leave(p_kind leave_kind, p_start_at timestamp with time zone, p_end_at timestamp with time zone, p_reason text) | leave_requests | Có | supabase/migrations/0006_scheduling.sql:603 |
| public.request_shift_swap(p_requester_shift_id uuid, p_target_user_id uuid, p_target_shift_id uuid, p_reason text) | shift_swaps | Có | supabase/migrations/0006_scheduling.sql:713 |
| public.resolve_alert(p_alert_id uuid, p_status alert_status, p_note text) | alerts | Có | supabase/migrations/0005_attendance.sql:1036 |
| public.resolve_stock_shortage(p_id uuid, p_note text) | stock_shortages | Có | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:593 |
| public.review_attendance_correction(p_correction_id uuid, p_approve boolean, p_note text) | attendance_corrections | Có | supabase/migrations/0005_attendance.sql:920 |
| public.review_device_change(p_device_row_id uuid, p_approve boolean, p_note text) | devices | Có | supabase/migrations/0005_attendance.sql:502 |
| public.review_leave_request(p_leave_id uuid, p_approved boolean, p_review_note text) | leave_requests | Có | supabase/migrations/0006_scheduling.sql:662 |
| public.review_shift_swap(p_swap_id uuid, p_approved boolean, p_review_note text) | shift_swaps | Có | supabase/migrations/0006_scheduling.sql:809 |
| public.run_data_retention_job(p_dry_run boolean, p_note text) | data_retention_runs | Có | supabase/migrations/0010_p9_hardening_legal.sql:76 |
| public.save_invoice_result(p_order_id uuid, p_provider text, p_invoice_number text, p_lookup_code text, p_status invoice_status, p_provider_payload jsonb, p_error_message text) | invoices | Có | supabase/migrations/0004_order_kds_payments.sql:624 |
| public.save_payroll_calculation(p_period_id uuid, p_legal_snapshot jsonb, p_payslips jsonb) | SETOF payslips | Có | supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:10 |
| public.save_shift(p_shift_id uuid, p_branch_id uuid, p_user_id uuid, p_start_at timestamp with time zone, p_end_at timestamp with time zone, p_template_id uuid, p_role_label text, p_note text, p_change_reason text) | shifts | Có | supabase/migrations/0006_scheduling.sql:329 |
| public.set_attendance_day_schedule(p_user_id uuid, p_work_date date, p_scheduled_start_at timestamp with time zone, p_scheduled_end_at timestamp with time zone, p_shift_id uuid) | attendance_days | Có | supabase/migrations/0005_attendance.sql:796 |
| public.submit_order(p_client_key uuid, p_table_label text, p_items jsonb) | orders | Có | supabase/migrations/0004_order_kds_payments.sql:330 |
| public.sync_my_suspension_status() | boolean | Có | supabase/migrations/0015_admin_users_and_branches.sql:120 |
| public.transfer(p_from_branch_id uuid, p_to_branch_id uuid, p_item_id uuid, p_qty_base numeric, p_reason text, p_to_item_id uuid) | jsonb | Có | supabase/migrations/0007_inventory.sql:841 |

### 3.2 Triggers (93)

| Bảng | Trigger | Enabled | Definition | Khai báo |
|---|---|---|---|---|
| public.advances | advances_locked_guard | O | CREATE TRIGGER advances_locked_guard BEFORE INSERT OR DELETE OR UPDATE ON advances FOR EACH ROW EXECUTE FUNCTION app.guard_locked_payroll_child() | supabase/migrations/0008_payroll.sql:353 |
| public.advances | audit_advances | O | CREATE TRIGGER audit_advances AFTER INSERT OR DELETE OR UPDATE ON advances FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0008_payroll.sql:422 |
| public.alerts | audit_alerts | O | CREATE TRIGGER audit_alerts AFTER INSERT OR DELETE OR UPDATE ON alerts FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0005_attendance.sql:160 |
| public.app_settings | audit_app_settings | O | CREATE TRIGGER audit_app_settings AFTER INSERT OR DELETE OR UPDATE ON app_settings FOR EACH ROW EXECUTE FUNCTION app.audit_app_settings() | supabase/migrations/0016_admin_complete_g1_g6.sql:60 |
| public.attendance_corrections | audit_attendance_corrections | O | CREATE TRIGGER audit_attendance_corrections AFTER INSERT OR DELETE OR UPDATE ON attendance_corrections FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0005_attendance.sql:156 |
| public.attendance_days | attendance_days_locked_guard | O | CREATE TRIGGER attendance_days_locked_guard BEFORE DELETE OR UPDATE ON attendance_days FOR EACH ROW EXECUTE FUNCTION app.guard_locked_attendance_day() | supabase/migrations/0005_attendance.sql:103 |
| public.attendance_days | audit_attendance_days | O | CREATE TRIGGER audit_attendance_days AFTER INSERT OR DELETE OR UPDATE ON attendance_days FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0005_attendance.sql:152 |
| public.attendance_punches | attendance_punches_immutable | O | CREATE TRIGGER attendance_punches_immutable BEFORE DELETE OR UPDATE ON attendance_punches FOR EACH ROW EXECUTE FUNCTION app.deny_mutation() | supabase/migrations/0005_attendance.sql:66 |
| public.attendance_punches | attendance_punches_rate_limit | O | CREATE TRIGGER attendance_punches_rate_limit BEFORE INSERT ON attendance_punches FOR EACH ROW EXECUTE FUNCTION app.enforce_punch_rate_limit() | supabase/migrations/0010_p9_hardening_legal.sql:311 |
| public.attendance_punches | audit_attendance_punches | O | CREATE TRIGGER audit_attendance_punches AFTER INSERT ON attendance_punches FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0005_attendance.sql:148 |
| public.audit_log | audit_log_immutable | O | CREATE TRIGGER audit_log_immutable BEFORE DELETE OR UPDATE ON audit_log FOR EACH ROW EXECUTE FUNCTION app.deny_mutation() | supabase/migrations/0001_foundation.sql:69 |
| public.availability | audit_availability | O | CREATE TRIGGER audit_availability AFTER INSERT OR DELETE OR UPDATE ON availability FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0006_scheduling.sql:193 |
| public.availability | availability_set_updated_at | O | CREATE TRIGGER availability_set_updated_at BEFORE UPDATE ON availability FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0006_scheduling.sql:145 |
| public.batches | audit_batches | O | CREATE TRIGGER audit_batches AFTER INSERT OR DELETE OR UPDATE ON batches FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:257 |
| public.branches | audit_branches | O | CREATE TRIGGER audit_branches AFTER INSERT OR DELETE OR UPDATE ON branches FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0015_admin_users_and_branches.sql:253 |
| public.branches | branches_prevent_delete_with_data | O | CREATE TRIGGER branches_prevent_delete_with_data BEFORE DELETE ON branches FOR EACH ROW EXECUTE FUNCTION app.prevent_branch_delete_with_data() | supabase/migrations/0015_admin_users_and_branches.sql:248 |
| public.cash_shifts | audit_cash_shifts | O | CREATE TRIGGER audit_cash_shifts AFTER INSERT OR DELETE OR UPDATE ON cash_shifts FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0004_order_kds_payments.sql:102 |
| public.cash_shifts | cash_shifts_immutable_final | O | CREATE TRIGGER cash_shifts_immutable_final BEFORE DELETE OR UPDATE ON cash_shifts FOR EACH ROW EXECUTE FUNCTION app.guard_cash_shift_immutability() | supabase/migrations/0004_order_kds_payments.sql:94 |
| public.cash_shifts | cash_shifts_set_updated_at | O | CREATE TRIGGER cash_shifts_set_updated_at BEFORE UPDATE ON cash_shifts FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0004_order_kds_payments.sql:98 |
| public.consents | audit_consents | O | CREATE TRIGGER audit_consents AFTER INSERT ON consents FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0002_system_legal_mfa.sql:149 |
| public.consents | consents_before_insert_defaults | O | CREATE TRIGGER consents_before_insert_defaults BEFORE INSERT ON consents FOR EACH ROW EXECUTE FUNCTION app.consents_before_insert() | supabase/migrations/0003_p1_fixes.sql:73 |
| public.consents | consents_immutable | O | CREATE TRIGGER consents_immutable BEFORE DELETE OR UPDATE ON consents FOR EACH ROW EXECUTE FUNCTION app.deny_mutation() | supabase/migrations/0002_system_legal_mfa.sql:111 |
| public.data_requests | audit_data_requests | O | CREATE TRIGGER audit_data_requests AFTER INSERT OR DELETE OR UPDATE ON data_requests FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0002_system_legal_mfa.sql:150 |
| public.data_requests | data_requests_set_updated_at | O | CREATE TRIGGER data_requests_set_updated_at BEFORE UPDATE ON data_requests FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0003_p1_fixes.sql:118 |
| public.data_retention_runs | audit_data_retention_runs | O | CREATE TRIGGER audit_data_retention_runs AFTER INSERT ON data_retention_runs FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0010_p9_hardening_legal.sql:63 |
| public.data_retention_runs | data_retention_runs_immutable | O | CREATE TRIGGER data_retention_runs_immutable BEFORE DELETE OR UPDATE ON data_retention_runs FOR EACH ROW EXECUTE FUNCTION app.deny_mutation() | supabase/migrations/0010_p9_hardening_legal.sql:59 |
| public.deductions | audit_deductions | O | CREATE TRIGGER audit_deductions AFTER INSERT OR DELETE OR UPDATE ON deductions FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0008_payroll.sql:426 |
| public.deductions | deductions_locked_guard | O | CREATE TRIGGER deductions_locked_guard BEFORE INSERT OR DELETE OR UPDATE ON deductions FOR EACH ROW EXECUTE FUNCTION app.guard_locked_payroll_child() | supabase/migrations/0008_payroll.sql:357 |
| public.devices | audit_devices | O | CREATE TRIGGER audit_devices AFTER INSERT OR DELETE OR UPDATE ON devices FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0005_attendance.sql:144 |
| public.employment_contracts | audit_employment_contracts | O | CREATE TRIGGER audit_employment_contracts AFTER INSERT OR DELETE OR UPDATE ON employment_contracts FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0008_payroll.sql:406 |
| public.employment_contracts | employment_contracts_locked_guard | O | CREATE TRIGGER employment_contracts_locked_guard BEFORE DELETE OR UPDATE ON employment_contracts FOR EACH ROW EXECUTE FUNCTION app.guard_locked_employment_contract() | supabase/migrations/0008_payroll.sql:401 |
| public.employment_contracts | employment_contracts_touch_updated_at | O | CREATE TRIGGER employment_contracts_touch_updated_at BEFORE UPDATE ON employment_contracts FOR EACH ROW EXECUTE FUNCTION app.payroll_touch_updated_at() | supabase/migrations/0008_payroll.sql:263 |
| public.inventory_items | audit_inventory_items | O | CREATE TRIGGER audit_inventory_items AFTER INSERT OR DELETE OR UPDATE ON inventory_items FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:55 |
| public.inventory_items | inventory_items_set_updated_at | O | CREATE TRIGGER inventory_items_set_updated_at BEFORE UPDATE ON inventory_items FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0007_inventory.sql:51 |
| public.invoices | audit_invoices | O | CREATE TRIGGER audit_invoices AFTER INSERT OR DELETE OR UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0004_order_kds_payments.sql:222 |
| public.invoices | invoices_immutable | O | CREATE TRIGGER invoices_immutable BEFORE DELETE OR UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION app.guard_invoices_immutability() | supabase/migrations/0004_order_kds_payments.sql:214 |
| public.invoices | invoices_set_updated_at | O | CREATE TRIGGER invoices_set_updated_at BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0004_order_kds_payments.sql:218 |
| public.leave_requests | audit_leave_requests | O | CREATE TRIGGER audit_leave_requests AFTER INSERT OR DELETE OR UPDATE ON leave_requests FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0006_scheduling.sql:197 |
| public.leave_requests | leave_requests_set_updated_at | O | CREATE TRIGGER leave_requests_set_updated_at BEFORE UPDATE ON leave_requests FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0006_scheduling.sql:149 |
| public.legal_params | audit_legal_params | O | CREATE TRIGGER audit_legal_params AFTER INSERT OR DELETE OR UPDATE ON legal_params FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0002_system_legal_mfa.sql:148 |
| public.legal_params | legal_params_set_updated_at | O | CREATE TRIGGER legal_params_set_updated_at BEFORE UPDATE ON legal_params FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0003_p1_fixes.sql:114 |
| public.manager_action_requests | audit_manager_action_requests | O | CREATE TRIGGER audit_manager_action_requests AFTER INSERT OR DELETE OR UPDATE ON manager_action_requests FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0016_admin_complete_g1_g6.sql:159 |
| public.menu_categories | audit_menu_categories | O | CREATE TRIGGER audit_menu_categories AFTER INSERT OR DELETE OR UPDATE ON menu_categories FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0004_order_kds_payments.sql:48 |
| public.menu_categories | menu_categories_set_updated_at | O | CREATE TRIGGER menu_categories_set_updated_at BEFORE UPDATE ON menu_categories FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0004_order_kds_payments.sql:44 |
| public.menu_items | audit_menu_items | O | CREATE TRIGGER audit_menu_items AFTER INSERT OR DELETE OR UPDATE ON menu_items FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0001_foundation.sql:172 |
| public.menu_items | menu_items_validate_category | O | CREATE TRIGGER menu_items_validate_category BEFORE INSERT OR UPDATE OF category_id, branch_id ON menu_items FOR EACH ROW EXECUTE FUNCTION app.validate_menu_item_category() | supabase/migrations/0004_order_kds_payments.sql:40 |
| public.order_items | order_items_price | O | CREATE TRIGGER order_items_price BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION app.order_item_price() | supabase/migrations/0001_foundation.sql:130 |
| public.order_items | order_items_total | O | CREATE TRIGGER order_items_total AFTER INSERT OR DELETE OR UPDATE ON order_items FOR EACH ROW EXECUTE FUNCTION app.order_total() | supabase/migrations/0001_foundation.sql:143 |
| public.orders | audit_orders | O | CREATE TRIGGER audit_orders AFTER DELETE OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0001_foundation.sql:173 |
| public.orders | orders_before_insert_defaults | O | CREATE TRIGGER orders_before_insert_defaults BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION app.orders_before_insert() | supabase/migrations/0003_p1_fixes.sql:53 |
| public.payments | audit_payments | O | CREATE TRIGGER audit_payments AFTER INSERT OR DELETE OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0004_order_kds_payments.sql:165 |
| public.payments | payments_immutable | O | CREATE TRIGGER payments_immutable BEFORE DELETE OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION app.guard_payments_immutability() | supabase/migrations/0004_order_kds_payments.sql:161 |
| public.payroll_periods | audit_payroll_periods | O | CREATE TRIGGER audit_payroll_periods AFTER INSERT OR DELETE OR UPDATE ON payroll_periods FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0008_payroll.sql:410 |
| public.payroll_periods | payroll_periods_lock_attendance | O | CREATE TRIGGER payroll_periods_lock_attendance AFTER UPDATE OF status ON payroll_periods FOR EACH ROW EXECUTE FUNCTION app.lock_attendance_on_payroll_lock() | supabase/migrations/0008_payroll.sql:319 |
| public.payroll_periods | payroll_periods_locked_guard | O | CREATE TRIGGER payroll_periods_locked_guard BEFORE DELETE OR UPDATE ON payroll_periods FOR EACH ROW EXECUTE FUNCTION app.guard_payroll_period_mutation() | supabase/migrations/0008_payroll.sql:299 |
| public.payroll_periods | payroll_periods_touch_updated_at | O | CREATE TRIGGER payroll_periods_touch_updated_at BEFORE UPDATE ON payroll_periods FOR EACH ROW EXECUTE FUNCTION app.payroll_touch_updated_at() | supabase/migrations/0008_payroll.sql:267 |
| public.payslip_lines | audit_payslip_lines | O | CREATE TRIGGER audit_payslip_lines AFTER INSERT OR DELETE OR UPDATE ON payslip_lines FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0008_payroll.sql:418 |
| public.payslip_lines | payslip_lines_locked_guard | O | CREATE TRIGGER payslip_lines_locked_guard BEFORE INSERT OR DELETE OR UPDATE ON payslip_lines FOR EACH ROW EXECUTE FUNCTION app.guard_locked_payroll_child() | supabase/migrations/0008_payroll.sql:349 |
| public.payslips | audit_payslips | O | CREATE TRIGGER audit_payslips AFTER INSERT OR DELETE OR UPDATE ON payslips FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0008_payroll.sql:414 |
| public.payslips | payslips_locked_guard | O | CREATE TRIGGER payslips_locked_guard BEFORE INSERT OR DELETE OR UPDATE ON payslips FOR EACH ROW EXECUTE FUNCTION app.guard_locked_payroll_child() | supabase/migrations/0008_payroll.sql:345 |
| public.payslips | payslips_touch_updated_at | O | CREATE TRIGGER payslips_touch_updated_at BEFORE UPDATE ON payslips FOR EACH ROW EXECUTE FUNCTION app.payroll_touch_updated_at() | supabase/migrations/0008_payroll.sql:271 |
| public.po_lines | audit_po_lines | O | CREATE TRIGGER audit_po_lines AFTER INSERT OR DELETE OR UPDATE ON po_lines FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:230 |
| public.profiles | audit_profiles | O | CREATE TRIGGER audit_profiles AFTER INSERT OR DELETE OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0001_foundation.sql:171 |
| public.profiles | profiles_protect_last_admin | O | CREATE TRIGGER profiles_protect_last_admin BEFORE DELETE OR UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION app.prevent_last_active_admin_loss() | supabase/migrations/0015_admin_users_and_branches.sql:114 |
| public.purchase_orders | audit_purchase_orders | O | CREATE TRIGGER audit_purchase_orders AFTER INSERT OR DELETE OR UPDATE ON purchase_orders FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:211 |
| public.purchase_orders | purchase_orders_set_updated_at | O | CREATE TRIGGER purchase_orders_set_updated_at BEFORE UPDATE ON purchase_orders FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0007_inventory.sql:207 |
| public.recipe_lines | audit_recipe_lines | O | CREATE TRIGGER audit_recipe_lines AFTER INSERT OR DELETE OR UPDATE ON recipe_lines FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:185 |
| public.recipe_lines | recipe_lines_validate_branch | O | CREATE TRIGGER recipe_lines_validate_branch BEFORE INSERT OR UPDATE OF recipe_id, item_id ON recipe_lines FOR EACH ROW EXECUTE FUNCTION app.validate_recipe_line_branch() | supabase/migrations/0007_inventory.sql:181 |
| public.recipes | audit_recipes | O | CREATE TRIGGER audit_recipes AFTER INSERT OR DELETE OR UPDATE ON recipes FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:150 |
| public.recipes | recipes_set_updated_at | O | CREATE TRIGGER recipes_set_updated_at BEFORE UPDATE ON recipes FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0007_inventory.sql:146 |
| public.recipes | recipes_validate_branch | O | CREATE TRIGGER recipes_validate_branch BEFORE INSERT OR UPDATE OF menu_item_id, branch_id ON recipes FOR EACH ROW EXECUTE FUNCTION app.validate_recipe_menu_branch() | supabase/migrations/0007_inventory.sql:142 |
| public.report_refresh_log | report_refresh_log_immutable | O | CREATE TRIGGER report_refresh_log_immutable BEFORE DELETE OR UPDATE ON report_refresh_log FOR EACH ROW EXECUTE FUNCTION app.deny_mutation() | supabase/migrations/0009_reports.sql:359 |
| public.shift_swaps | audit_shift_swaps | O | CREATE TRIGGER audit_shift_swaps AFTER INSERT OR DELETE OR UPDATE ON shift_swaps FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0006_scheduling.sql:201 |
| public.shift_swaps | shift_swaps_set_updated_at | O | CREATE TRIGGER shift_swaps_set_updated_at BEFORE UPDATE ON shift_swaps FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0006_scheduling.sql:153 |
| public.shift_templates | audit_shift_templates | O | CREATE TRIGGER audit_shift_templates AFTER INSERT OR DELETE OR UPDATE ON shift_templates FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0006_scheduling.sql:185 |
| public.shift_templates | shift_templates_set_updated_at | O | CREATE TRIGGER shift_templates_set_updated_at BEFORE UPDATE ON shift_templates FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0006_scheduling.sql:137 |
| public.shifts | audit_shifts | O | CREATE TRIGGER audit_shifts AFTER INSERT OR DELETE OR UPDATE ON shifts FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0006_scheduling.sql:189 |
| public.shifts | shifts_published_mutation_guard | O | CREATE TRIGGER shifts_published_mutation_guard BEFORE DELETE OR UPDATE ON shifts FOR EACH ROW EXECUTE FUNCTION app.guard_published_shift_mutation() | supabase/migrations/0006_scheduling.sql:181 |
| public.shifts | shifts_set_updated_at | O | CREATE TRIGGER shifts_set_updated_at BEFORE UPDATE ON shifts FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0006_scheduling.sql:141 |
| public.stock_levels | audit_stock_levels | O | CREATE TRIGGER audit_stock_levels AFTER INSERT OR DELETE OR UPDATE ON stock_levels FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:274 |
| public.stock_movements | audit_stock_movements | O | CREATE TRIGGER audit_stock_movements AFTER INSERT ON stock_movements FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:306 |
| public.stock_movements | stock_movements_immutable | O | CREATE TRIGGER stock_movements_immutable BEFORE DELETE OR UPDATE ON stock_movements FOR EACH ROW EXECUTE FUNCTION app.deny_mutation() | supabase/migrations/0007_inventory.sql:302 |
| public.stock_shortages | audit_stock_shortages | O | CREATE TRIGGER audit_stock_shortages AFTER INSERT OR DELETE OR UPDATE ON stock_shortages FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:45 |
| public.stock_shortages | stock_shortages_set_updated_at | O | CREATE TRIGGER stock_shortages_set_updated_at BEFORE UPDATE ON stock_shortages FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:41 |
| public.stocktake_lines | audit_stocktake_lines | O | CREATE TRIGGER audit_stocktake_lines AFTER INSERT OR DELETE OR UPDATE ON stocktake_lines FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:371 |
| public.stocktakes | audit_stocktakes | O | CREATE TRIGGER audit_stocktakes AFTER INSERT OR DELETE OR UPDATE ON stocktakes FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:350 |
| public.stocktakes | stocktakes_immutable_final | O | CREATE TRIGGER stocktakes_immutable_final BEFORE DELETE OR UPDATE ON stocktakes FOR EACH ROW EXECUTE FUNCTION app.guard_stocktake_immutability() | supabase/migrations/0007_inventory.sql:342 |
| public.stocktakes | stocktakes_set_updated_at | O | CREATE TRIGGER stocktakes_set_updated_at BEFORE UPDATE ON stocktakes FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0007_inventory.sql:346 |
| public.suppliers | audit_suppliers | O | CREATE TRIGGER audit_suppliers AFTER INSERT OR DELETE OR UPDATE ON suppliers FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:112 |
| public.suppliers | suppliers_set_updated_at | O | CREATE TRIGGER suppliers_set_updated_at BEFORE UPDATE ON suppliers FOR EACH ROW EXECUTE FUNCTION app.set_updated_at() | supabase/migrations/0007_inventory.sql:108 |
| public.unit_conversions | audit_unit_conversions | O | CREATE TRIGGER audit_unit_conversions AFTER INSERT OR DELETE OR UPDATE ON unit_conversions FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0007_inventory.sql:88 |
| public.unit_conversions | unit_conversions_validate_branch | O | CREATE TRIGGER unit_conversions_validate_branch BEFORE INSERT OR UPDATE OF item_id, branch_id ON unit_conversions FOR EACH ROW EXECUTE FUNCTION app.validate_unit_conversion_branch() | supabase/migrations/0007_inventory.sql:84 |
| public.user_invites | audit_user_invites | O | CREATE TRIGGER audit_user_invites AFTER INSERT OR DELETE OR UPDATE ON user_invites FOR EACH ROW EXECUTE FUNCTION app.audit() | supabase/migrations/0016_admin_complete_g1_g6.sql:122 |

### 3.3 Policies (68)

| Bảng | Policy | Command / roles | USING | WITH CHECK | Khai báo cuối |
|---|---|---|---|---|---|
| public.advances | advances_admin_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | NULL | supabase/migrations/0008_payroll.sql:518 |
| public.alerts | alerts_read | SELECT / {authenticated} | (((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0005_attendance.sql:1177 |
| public.app_settings | app_settings_admin_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2) AND (key <> 'default_new_user_password_enc'::text)) | NULL | supabase/migrations/0016_admin_complete_g1_g6.sql:24 |
| public.attendance_corrections | attendance_corrections_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0005_attendance.sql:1169 |
| public.attendance_days | attendance_days_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0005_attendance.sql:1161 |
| public.attendance_punches | attendance_punches_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0005_attendance.sql:1153 |
| public.audit_log | audit_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | NULL | supabase/migrations/0003_p1_fixes.sql:6 |
| public.availability | availability_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0006_scheduling.sql:251 |
| public.availability | availability_write | ALL / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (branch_id = ( SELECT app.user_branch() AS user_branch)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | (((user_id = ( SELECT auth.uid() AS uid)) AND (branch_id = ( SELECT app.user_branch() AS user_branch)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | supabase/migrations/0006_scheduling.sql:258 |
| public.batches | batches_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1495 |
| public.branches | branches_read | SELECT / {authenticated} | ((id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0001_foundation.sql:191 |
| public.cash_shifts | cash_shifts_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0004_order_kds_payments.sql:727 |
| public.consents | consents_insert_self | INSERT / {authenticated} | NULL | ((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) | supabase/migrations/0002_system_legal_mfa.sql:177 |
| public.consents | consents_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2))) | NULL | supabase/migrations/0003_p1_fixes.sql:10 |
| public.data_requests | data_requests_admin_update | UPDATE / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2) AND (handled_by = ( SELECT auth.uid() AS uid))) | supabase/migrations/0003_p1_fixes.sql:94 |
| public.data_requests | data_requests_insert_self | INSERT / {authenticated} | NULL | ((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL) AND (status = 'pending'::data_request_status) AND (resolution_note IS NULL) AND (handled_by IS NULL) AND (handled_at IS NULL)) | supabase/migrations/0003_p1_fixes.sql:79 |
| public.data_requests | data_requests_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2))) | NULL | supabase/migrations/0003_p1_fixes.sql:17 |
| public.data_retention_runs | data_retention_runs_admin_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | NULL | supabase/migrations/0010_p9_hardening_legal.sql:71 |
| public.deductions | deductions_admin_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | NULL | supabase/migrations/0008_payroll.sql:522 |
| public.devices | devices_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0005_attendance.sql:1145 |
| public.employee_sensitive_profiles | employee_sensitive_profiles_admin_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | NULL | supabase/migrations/0015_admin_users_and_branches.sql:39 |
| public.employment_contracts | employment_contracts_admin_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | NULL | supabase/migrations/0008_payroll.sql:471 |
| public.inventory_items | inventory_items_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1438 |
| public.inventory_items | inventory_items_write | ALL / {authenticated} | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | supabase/migrations/0007_inventory.sql:1440 |
| public.invoices | invoices_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0004_order_kds_payments.sql:739 |
| public.leave_requests | leave_requests_read | SELECT / {authenticated} | (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0006_scheduling.sql:273 |
| public.legal_params | legal_params_admin_insert | INSERT / {authenticated} | NULL | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | supabase/migrations/0002_system_legal_mfa.sql:164 |
| public.legal_params | legal_params_admin_update | UPDATE / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | supabase/migrations/0002_system_legal_mfa.sql:166 |
| public.legal_params | legal_params_read | SELECT / {authenticated} | (( SELECT app.user_role() AS user_role) IS NOT NULL) | NULL | supabase/migrations/0002_system_legal_mfa.sql:162 |
| public.manager_action_requests | manager_action_requests_read | SELECT / {authenticated} | (((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch)))) | NULL | supabase/migrations/0016_admin_complete_g1_g6.sql:150 |
| public.menu_categories | menu_categories_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0004_order_kds_payments.sql:711 |
| public.menu_categories | menu_categories_write | ALL / {authenticated} | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | supabase/migrations/0004_order_kds_payments.sql:717 |
| public.menu_items | menu_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0001_foundation.sql:204 |
| public.menu_items | menu_write | ALL / {authenticated} | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | supabase/migrations/0001_foundation.sql:206 |
| public.order_items | order_items_insert | INSERT / {authenticated} | NULL | (EXISTS ( SELECT 1    FROM orders o   WHERE ((o.id = order_items.order_id) AND (o.branch_id = ( SELECT app.user_branch() AS user_branch)) AND (o.status = 'open'::order_status)))) | supabase/migrations/0001_foundation.sql:219 |
| public.order_items | order_items_read | SELECT / {authenticated} | (EXISTS ( SELECT 1    FROM orders o   WHERE ((o.id = order_items.order_id) AND ((o.branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))))) | NULL | supabase/migrations/0001_foundation.sql:216 |
| public.orders | orders_insert | INSERT / {authenticated} | NULL | ((branch_id = ( SELECT app.user_branch() AS user_branch)) AND (created_by = ( SELECT auth.uid() AS uid)) AND (status = 'open'::order_status)) | supabase/migrations/0001_foundation.sql:212 |
| public.orders | orders_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0001_foundation.sql:210 |
| public.payments | payments_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0004_order_kds_payments.sql:733 |
| public.payroll_periods | payroll_periods_read | SELECT / {authenticated} | (((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR ((( SELECT app.user_role() AS user_role) = 'staff'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch)) AND (status = 'locked'::payroll_status))) | NULL | supabase/migrations/0008_payroll.sql:477 |
| public.payslip_lines | payslip_lines_read | SELECT / {authenticated} | (((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) OR ((( SELECT app.user_role() AS user_role) = 'staff'::app_role) AND (user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1    FROM payroll_periods pp   WHERE ((pp.id = payslip_lines.period_id) AND (pp.status = 'locked'::payroll_status)))))) | NULL | supabase/migrations/0008_payroll.sql:502 |
| public.payslips | payslips_read | SELECT / {authenticated} | (((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) OR ((( SELECT app.user_role() AS user_role) = 'staff'::app_role) AND (user_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1    FROM payroll_periods pp   WHERE ((pp.id = payslips.period_id) AND (pp.status = 'locked'::payroll_status)))))) | NULL | supabase/migrations/0008_payroll.sql:486 |
| public.po_lines | po_lines_read | SELECT / {authenticated} | (EXISTS ( SELECT 1    FROM purchase_orders po   WHERE ((po.id = po_lines.po_id) AND ((po.branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))))) | NULL | supabase/migrations/0007_inventory.sql:1488 |
| public.profiles | profiles_read | SELECT / {authenticated} | (((id = ( SELECT auth.uid() AS uid)) AND (deleted_at IS NULL)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch)) AND (deleted_at IS NULL))) | NULL | supabase/migrations/0015_admin_users_and_branches.sql:69 |
| public.profiles | profiles_update_self | UPDATE / {authenticated} | ((id = ( SELECT auth.uid() AS uid)) AND is_active) | ((id = ( SELECT auth.uid() AS uid)) AND is_active) | supabase/migrations/0003_p1_fixes.sql:33 |
| public.purchase_orders | purchase_orders_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1485 |
| public.recipe_lines | recipe_lines_read | SELECT / {authenticated} | (EXISTS ( SELECT 1    FROM recipes r   WHERE ((r.id = recipe_lines.recipe_id) AND ((r.branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))))) | NULL | supabase/migrations/0007_inventory.sql:1466 |
| public.recipe_lines | recipe_lines_write | ALL / {authenticated} | (( SELECT app.is_manager_up() AS is_manager_up) AND (EXISTS ( SELECT 1    FROM recipes r   WHERE ((r.id = recipe_lines.recipe_id) AND ((r.branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)))))) | (( SELECT app.is_manager_up() AS is_manager_up) AND (EXISTS ( SELECT 1    FROM recipes r   WHERE ((r.id = recipe_lines.recipe_id) AND ((r.branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)))))) | supabase/migrations/0007_inventory.sql:1472 |
| public.recipes | recipes_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1459 |
| public.recipes | recipes_write | ALL / {authenticated} | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | supabase/migrations/0007_inventory.sql:1461 |
| public.report_refresh_log | report_refresh_log_admin_read | SELECT / {authenticated} | (( SELECT app.user_role() AS user_role) = 'admin'::app_role) | NULL | supabase/migrations/0009_reports.sql:368 |
| public.report_refresh_log | report_refresh_log_manager_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND ((branch_id IS NULL) OR (branch_id = ( SELECT app.user_branch() AS user_branch)))) | NULL | supabase/migrations/0009_reports.sql:372 |
| public.shift_swaps | shift_swaps_read | SELECT / {authenticated} | ((((requester_id = ( SELECT auth.uid() AS uid)) OR (target_user_id = ( SELECT auth.uid() AS uid))) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0006_scheduling.sql:283 |
| public.shift_templates | shift_templates_read | SELECT / {authenticated} | (((( SELECT app.user_role() AS user_role) IS NOT NULL) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0006_scheduling.sql:218 |
| public.shift_templates | shift_templates_write | ALL / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch)))) | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch)))) | supabase/migrations/0006_scheduling.sql:224 |
| public.shifts | shifts_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch))) OR ((( SELECT app.user_role() AS user_role) = 'staff'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch)) AND (status = 'published'::shift_status))) | NULL | supabase/migrations/0006_scheduling.sql:237 |
| public.stock_levels | stock_levels_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1498 |
| public.stock_movements | stock_movements_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1501 |
| public.stock_shortages | stock_shortages_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (branch_id = ( SELECT app.user_branch() AS user_branch)))) | NULL | supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:54 |
| public.stocktake_lines | stocktake_lines_read | SELECT / {authenticated} | (EXISTS ( SELECT 1    FROM stocktakes st   WHERE ((st.id = stocktake_lines.stocktake_id) AND ((st.branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))))) | NULL | supabase/migrations/0007_inventory.sql:1507 |
| public.stocktakes | stocktakes_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1504 |
| public.suppliers | suppliers_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1452 |
| public.suppliers | suppliers_write | ALL / {authenticated} | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | supabase/migrations/0007_inventory.sql:1454 |
| public.unit_conversions | unit_conversions_read | SELECT / {authenticated} | ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role)) | NULL | supabase/migrations/0007_inventory.sql:1445 |
| public.unit_conversions | unit_conversions_write | ALL / {authenticated} | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | (( SELECT app.is_manager_up() AS is_manager_up) AND ((branch_id = ( SELECT app.user_branch() AS user_branch)) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | supabase/migrations/0007_inventory.sql:1447 |
| public.user_invites | user_invites_admin_read | SELECT / {authenticated} | ((( SELECT app.user_role() AS user_role) = 'admin'::app_role) AND ( SELECT app.require_aal2() AS require_aal2)) | NULL | supabase/migrations/0016_admin_complete_g1_g6.sql:116 |
| storage.objects | attendance_selfies_read | SELECT / {authenticated} | ((bucket_id = 'attendance-selfies'::text) AND (((name ~~ ((((( SELECT app.user_branch() AS user_branch))::text \|\| '/'::text) \|\| (( SELECT auth.uid() AS uid))::text) \|\| '/%'::text)) AND (( SELECT app.user_role() AS user_role) IS NOT NULL)) OR ((( SELECT app.user_role() AS user_role) = 'manager'::app_role) AND (name ~~ ((( SELECT app.user_branch() AS user_branch))::text \|\| '/%'::text))) OR (( SELECT app.user_role() AS user_role) = 'admin'::app_role))) | NULL | supabase/migrations/0005_attendance.sql:1222 |
| storage.objects | attendance_selfies_upload_own | INSERT / {authenticated} | NULL | ((bucket_id = 'attendance-selfies'::text) AND (( SELECT app.user_role() AS user_role) IS NOT NULL) AND (name ~~ ((((( SELECT app.user_branch() AS user_branch))::text \|\| '/'::text) \|\| (( SELECT auth.uid() AS uid))::text) \|\| '/%'::text)) AND (EXISTS ( SELECT 1    FROM consents c   WHERE ((c.user_id = ( SELECT auth.uid() AS uid)) AND (c.purpose = 'attendance_selfie'::text))))) | supabase/migrations/0005_attendance.sql:1205 |

## 4. Nút / thao tác ghi theo màn hình

Mỗi hàng là ý định ghi; GET tạo audit cũng được ghi nhận. Capability chỉ có trong client không được coi là nút đã hoạt động. Các thao tác local giỏ hàng, mục tiêu báo cáo/localStorage, cache/offline queue IndexedDB, print/download được phân biệt với ghi DB. Không chạy bất kỳ nút/RPC nào trong khảo sát.

| Màn hình | Thao tác | Đường ghi | Client file:dòng | UI file:dòng / tình trạng |
|---|---|---|---|---|
| POS | Gửi đơn và gửi lại đơn offline | RPC submit_order | apps/web/src/features/operations/supabase-operations-client.ts:334 | apps/web/src/pages/OrderPage.tsx:144 |
| KDS | Chuyển preparing/ready/served; hủy có lý do | RPC advance_order | apps/web/src/features/operations/supabase-operations-client.ts:375 | apps/web/src/pages/KdsPage.tsx:151 |
| Thu ngân | Thanh toán tiền mặt/chuyển khoản | RPC pay_and_complete_order | apps/web/src/features/operations/supabase-operations-client.ts:424 | apps/web/src/pages/CashierPage.tsx:171 |
| Thu ngân | Hủy đơn có lý do | RPC advance_order(to=void) | apps/web/src/features/operations/supabase-operations-client.ts:375 | apps/web/src/pages/CashierPage.tsx:265 |
| Thu ngân | Ghi kết quả hóa đơn sau thanh toán | RPC save_invoice_result | apps/web/src/features/operations/supabase-operations-client.ts:522 | apps/web/src/pages/CashierPage.tsx:191 |
| Ca két | Mở ca | RPC open_cash_shift | apps/web/src/features/operations/supabase-operations-client.ts:495 | apps/web/src/pages/CashierPage.tsx:223 |
| Ca két | Đóng ca / tiền đếm | RPC close_cash_shift | apps/web/src/features/operations/supabase-operations-client.ts:503 | apps/web/src/pages/CashierPage.tsx:236 |
| Ca két | Duyệt chênh lệch ca | RPC approve_cash_shift | apps/web/src/features/operations/supabase-operations-client.ts:513 | apps/web/src/pages/CashierPage.tsx:255 |
| Menu | Thêm danh mục | PostgREST INSERT/UPDATE | apps/web/src/features/operations/supabase-operations-client.ts:192 | apps/web/src/pages/MenuManagePage.tsx:76 |
| Menu | Sửa/ẩn danh mục | PostgREST INSERT/UPDATE | apps/web/src/features/operations/supabase-operations-client.ts:207 | apps/web/src/pages/MenuManagePage.tsx:88 |
| Menu | Thêm món | PostgREST INSERT/UPDATE | apps/web/src/features/operations/supabase-operations-client.ts:240 | apps/web/src/pages/MenuManagePage.tsx:113 |
| Menu | Sửa giá/thông tin/ẩn món | PostgREST INSERT/UPDATE | apps/web/src/features/operations/supabase-operations-client.ts:259 | apps/web/src/pages/MenuManagePage.tsx:105 |
| Menu | Ký upload và upload ảnh | POST /media/cloudinary-signature + Cloudinary upload | apps/web/src/features/operations/supabase-operations-client.ts:279 | apps/web/src/pages/MenuManagePage.tsx:173 |
| Kho | createPurchaseOrder | RPC create_purchase_order | apps/web/src/features/inventory/supabase-inventory-client.ts:261 | apps/web/src/pages/InventoryPage.tsx:226 |
| Kho | receiveGoods | RPC receive_goods | apps/web/src/features/inventory/supabase-inventory-client.ts:277 | apps/web/src/pages/InventoryPage.tsx:188 |
| Kho | recordWaste | RPC record_waste | apps/web/src/features/inventory/supabase-inventory-client.ts:292 | apps/web/src/pages/InventoryPage.tsx:264 |
| Kho | createStocktake | RPC create_stocktake | apps/web/src/features/inventory/supabase-inventory-client.ts:318 | apps/web/src/pages/InventoryPage.tsx:291 |
| Kho | approveStocktake | RPC approve_stocktake | apps/web/src/features/inventory/supabase-inventory-client.ts:331 | apps/web/src/pages/InventoryPage.tsx:316 |
| Kho | resolveStockShortage | RPC resolve_stock_shortage | apps/web/src/features/inventory/supabase-inventory-client.ts:340 | Chưa có UI gọi; chỉ client capability |
| Kho | transferStock | RPC transfer | apps/web/src/features/inventory/supabase-inventory-client.ts:307 | Chưa có UI gọi; chỉ client capability |
| Chấm công | registerDevice | RPC register_device | apps/web/src/features/attendance/supabase-attendance-client.ts:150 | apps/web/src/pages/StaffAttendancePage.tsx:174 |
| Chấm công | punch | RPC punch | apps/web/src/features/attendance/supabase-attendance-client.ts:171 | apps/web/src/pages/StaffAttendancePage.tsx:225 |
| Chấm công | requestCorrection | RPC request_attendance_correction | apps/web/src/features/attendance/supabase-attendance-client.ts:224 | apps/web/src/pages/StaffAttendancePage.tsx:289 |
| Chấm công | reviewDevice | RPC review_device_change | apps/web/src/features/attendance/supabase-attendance-client.ts:160 | apps/web/src/pages/ManagerAttendancePage.tsx:169 |
| Chấm công | reviewCorrection | RPC review_attendance_correction | apps/web/src/features/attendance/supabase-attendance-client.ts:237 | apps/web/src/pages/ManagerAttendancePage.tsx:145 |
| Chấm công | resolveAlert | RPC resolve_alert | apps/web/src/features/attendance/supabase-attendance-client.ts:257 | apps/web/src/pages/ManagerAttendancePage.tsx:122 |
| Chấm công | Đồng ý selfie | INSERT consents | apps/web/src/features/attendance/supabase-attendance-client.ts:288 | apps/web/src/pages/StaffAttendancePage.tsx:204 |
| Chấm công | Upload selfie | Storage upload private attendance-selfies | apps/web/src/features/attendance/supabase-attendance-client.ts:316 | apps/web/src/pages/StaffAttendancePage.tsx:225 |
| Xếp lịch | saveShift | RPC save_shift | apps/web/src/features/scheduling/supabase-scheduling-client.ts:177 | apps/web/src/pages/ManagerSchedulePage.tsx:299 |
| Xếp lịch | cancelShift | RPC cancel_shift | apps/web/src/features/scheduling/supabase-scheduling-client.ts:193 | apps/web/src/pages/ManagerSchedulePage.tsx:335 |
| Xếp lịch | deleteDraftShift | RPC delete_draft_shift | apps/web/src/features/scheduling/supabase-scheduling-client.ts:202 | apps/web/src/pages/ManagerSchedulePage.tsx:326 |
| Xếp lịch | publishWeek | RPC publish_week_shifts | apps/web/src/features/scheduling/supabase-scheduling-client.ts:207 | apps/web/src/pages/ManagerSchedulePage.tsx:425 |
| Xếp lịch | copyPreviousWeek | RPC copy_previous_week_shifts | apps/web/src/features/scheduling/supabase-scheduling-client.ts:216 | apps/web/src/pages/ManagerSchedulePage.tsx:411 |
| Xếp lịch | requestLeave | RPC request_leave | apps/web/src/features/scheduling/supabase-scheduling-client.ts:272 | apps/web/src/pages/StaffShiftsPage.tsx:175 |
| Xếp lịch | cancelLeaveRequest | RPC cancel_leave_request | apps/web/src/features/scheduling/supabase-scheduling-client.ts:283 | apps/web/src/pages/StaffShiftsPage.tsx:432 |
| Xếp lịch | reviewLeaveRequest | RPC review_leave_request | apps/web/src/features/scheduling/supabase-scheduling-client.ts:289 | apps/web/src/pages/ManagerSchedulePage.tsx:472 |
| Xếp lịch | requestShiftSwap | RPC request_shift_swap | apps/web/src/features/scheduling/supabase-scheduling-client.ts:313 | apps/web/src/pages/StaffShiftsPage.tsx:206 |
| Xếp lịch | cancelShiftSwap | RPC cancel_shift_swap | apps/web/src/features/scheduling/supabase-scheduling-client.ts:324 | Chưa có UI gọi; chỉ client capability |
| Xếp lịch | reviewShiftSwap | RPC review_shift_swap | apps/web/src/features/scheduling/supabase-scheduling-client.ts:330 | apps/web/src/pages/ManagerSchedulePage.tsx:486 |
| Xếp lịch | createTemplate | PostgREST INSERT/DELETE | apps/web/src/features/scheduling/supabase-scheduling-client.ts:140 | apps/web/src/pages/ManagerSchedulePage.tsx:450 |
| Xếp lịch | deleteTemplate | PostgREST INSERT/DELETE | apps/web/src/features/scheduling/supabase-scheduling-client.ts:156 | apps/web/src/pages/ManagerSchedulePage.tsx:357 |
| Xếp lịch | saveAvailability | PostgREST INSERT/DELETE | apps/web/src/features/scheduling/supabase-scheduling-client.ts:237 | apps/web/src/pages/StaffShiftsPage.tsx:239 |
| Xếp lịch | deleteAvailability | PostgREST INSERT/DELETE | apps/web/src/features/scheduling/supabase-scheduling-client.ts:255 | apps/web/src/pages/StaffShiftsPage.tsx:262 |
| Quyền riêng tư | acceptConsent | INSERT consents | apps/web/src/features/privacy/supabase-privacy-client.ts:68 | apps/web/src/pages/PrivacyPage.tsx:71 |
| Quyền riêng tư | createDataRequest | INSERT data_requests | apps/web/src/features/privacy/supabase-privacy-client.ts:101 | apps/web/src/pages/PrivacyPage.tsx:92 |
| Quyền riêng tư | resolveDataRequest | PATCH data_requests | apps/web/src/features/privacy/supabase-privacy-client.ts:111 | apps/web/src/pages/AdminPrivacyPage.tsx:65 |
| Quyền riêng tư | runRetentionJob | RPC run_data_retention_job dry-run/thực thi | apps/web/src/features/privacy/supabase-privacy-client.ts:139 | apps/web/src/pages/AdminPrivacyPage.tsx:84 |

### 4.1 Toàn bộ HTTP route ghi và AAL2 còn giữ

Mỗi route ghi admin/manager có dòng riêng và lý do để người dùng quyết định. Đây là guard MFA của phiên, độc lập với điều kiện mật khẩu 5 phút đã bỏ. API dùng service credentials nên không được suy ra RLS sẽ tự bù khi bỏ MFA ở API. Capability không có nút hiện hành được đánh dấu riêng. Không sửa guard nào ở OPT-P0. DELETE /admin/users/:id có hai chế độ soft/hard (?hard=true + confirm_email), cùng guard Admin AAL2; nhân sự và chi nhánh có ConfirmDeleteDialog.

| Route | Vai trò | AAL2 thực tế | Lý do hiện giữ | Route file:dòng | UI/capability |
|---|---|---|---|---|---|
| POST /admin/branches | Admin | Có: Admin | Chi nhánh/vùng lương/geofence/phạm vi dữ liệu; xóa có dependency guard | apps/api/src/routes/admin-branches.ts:118 | AdminBranchesPage |
| PATCH /admin/branches/:id | Admin | Có: Admin | Chi nhánh/vùng lương/geofence/phạm vi dữ liệu; xóa có dependency guard | apps/api/src/routes/admin-branches.ts:138 | AdminBranchesPage |
| DELETE /admin/branches/:id | Admin | Có: Admin | Chi nhánh/vùng lương/geofence/phạm vi dữ liệu; xóa có dependency guard | apps/api/src/routes/admin-branches.ts:168 | AdminBranchesPage |
| PATCH /admin/settings | Admin | Có: Admin | Đổi cấu hình/mật khẩu mặc định và hạn mức manager | apps/api/src/routes/admin-settings.ts:127 | AdminSettingsPage |
| POST /admin/settings/reveal-default-password | Admin | Có: Admin | Tiết lộ mật khẩu mặc định có audit | apps/api/src/routes/admin-settings.ts:153 | AdminSettingsPage |
| POST /auth/check-new-password | Active session | Không yêu cầu tại API | Chỉ so sánh mật khẩu mới với mặc định, không đổi mật khẩu | apps/api/src/routes/admin-settings.ts:169 | AccountPage |
| GET /admin/audit | Admin | Có: Admin | CSV xuất audit ghi audit | apps/api/src/routes/admin-settings.ts:198 | AdminAuditPage |
| POST /admin/users/action-requests/:id/resolve | Admin | Có: Admin | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:541 | Có endpoint; cần xác minh UI resolve ở OPT-P6 |
| POST /admin/users/import | Admin/manager theo G1 | Có: Admin/manager theo G1 | PII, role/branch, hợp đồng hoặc import | apps/api/src/routes/admin-users.ts:574 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users | Admin/manager theo G1 | Có: Admin/manager theo G1 | PII, role/branch, hợp đồng hoặc import | apps/api/src/routes/admin-users.ts:653 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| PATCH /admin/users/:id | Admin/manager theo G1 | Có: Admin/manager theo G1 | PII, role/branch, hợp đồng hoặc import | apps/api/src/routes/admin-users.ts:704 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/approve | Admin | Có: Admin | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:794 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/reject | Admin | Có: Admin | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:817 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/request-action | Admin/manager theo G1 | Có: Admin/manager theo G1 | PII, role/branch, hợp đồng hoặc import | apps/api/src/routes/admin-users.ts:842 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/resend-invite | Admin/manager theo G1 | Có: Admin/manager theo G1 | Gửi lời mời truy cập | apps/api/src/routes/admin-users.ts:878 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/suspend | Admin/manager theo G1 | Có: Admin/manager theo G1 | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:902 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/lock | Admin | Có: Admin | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:944 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/unlock | Admin | Có: Admin | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:972 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/reset-password | Admin | Có: Admin | Đổi bí mật/MFA của tài khoản | apps/api/src/routes/admin-users.ts:996 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/force-logout | Admin | Có: Admin | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:1025 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/reset-mfa | Admin | Có: Admin | Đổi bí mật/MFA của tài khoản | apps/api/src/routes/admin-users.ts:1049 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /admin/users/:id/offboard | Admin | Có: Admin | Thay đổi trạng thái/quyền/phiên nhân sự | apps/api/src/routes/admin-users.ts:1076 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| DELETE /admin/users/:id | Admin | Có: Admin | Xóa nhân sự, last-admin/self-lockout guard | apps/api/src/routes/admin-users.ts:1104 | AdminUsersPage/EmployeeDetailPanel/BulkImportPanel |
| POST /media/cloudinary-signature | Admin/manager theo branch | Không yêu cầu tại API | Chữ ký upload ảnh menu; không kiểm AAL2 tại API | apps/api/src/routes/media.ts:88 | MenuManagePage |
| POST /payroll/contracts | Admin | Có: Admin | Hợp đồng/số tiền/tính/duyệt/khóa lương | apps/api/src/routes/payroll.ts:245 | Endpoint có sẵn; kiểm đối chiếu UI theo OPT-P6 |
| POST /payroll/periods | Admin | Có: Admin | Hợp đồng/số tiền/tính/duyệt/khóa lương | apps/api/src/routes/payroll.ts:288 | AdminPayrollPage |
| POST /payroll/periods/:id/review | Manager chi nhánh / Admin | Admin cần AAL2; Manager KHÔNG bị kiểm AAL2 tại API | Rà giờ công, không số tiền; helper chỉ kiểm role admin | apps/api/src/routes/payroll.ts:328 | Endpoint có sẵn; kiểm đối chiếu UI theo OPT-P6 |
| POST /payroll/periods/:id/advances | Admin | Có: Admin | Hợp đồng/số tiền/tính/duyệt/khóa lương | apps/api/src/routes/payroll.ts:348 | Endpoint có sẵn; kiểm đối chiếu UI theo OPT-P6 |
| POST /payroll/periods/:id/deductions | Admin | Có: Admin | Hợp đồng/số tiền/tính/duyệt/khóa lương | apps/api/src/routes/payroll.ts:367 | Endpoint có sẵn; kiểm đối chiếu UI theo OPT-P6 |
| POST /payroll/periods/:id/calculate | Admin | Có: Admin | Hợp đồng/số tiền/tính/duyệt/khóa lương | apps/api/src/routes/payroll.ts:387 | AdminPayrollPage |
| POST /payroll/periods/:id/approve | Admin | Có: Admin | Hợp đồng/số tiền/tính/duyệt/khóa lương | apps/api/src/routes/payroll.ts:406 | AdminPayrollPage |
| POST /payroll/periods/:id/lock | Admin | Có: Admin | Hợp đồng/số tiền/tính/duyệt/khóa lương | apps/api/src/routes/payroll.ts:426 | AdminPayrollPage |
| POST /reports/refresh | Admin/manager theo branch | Không: requireAal2=false | Refresh MV/log, không thay đổi thanh toán | apps/api/src/routes/reports.ts:202 | ReportsDashboardPage |
| GET /reports/export | Admin/manager theo branch | Có: cả admin/manager | Xuất số liệu doanh thu ra CSV/XLSX; ghi audit | apps/api/src/routes/reports.ts:228 | ReportsDashboardPage |

Các GET còn MFA: GET /admin/users, /admin/users/:id, /admin/users/action-requests và /admin/branches (cả admin/manager); /admin/users/export, /admin/settings, /admin/audit (Admin); /payroll/contracts, /payroll/periods/:id/payslips (Admin). GET /payroll/periods và /payroll/periods/:id/hours chỉ buộc MFA với Admin, không Manager. Payslip me/detail/PDF buộc Admin AAL2, staff chỉ phiếu của mình, Manager bị cấm.

Cần chú ý: POST /payroll/periods/:id/review gọi requireManagerOrAdminAal2 nhưng code apps/api/src/routes/payroll.ts:152 chỉ kiểm AAL2 khi actor.role === admin. Không mô tả nhầm là cả hai role đã được bảo vệ bằng MFA. POST /media/cloudinary-signature và POST /reports/refresh cũng không buộc AAL2 tại API. GET /admin/users/export comment nói audit nhưng handler hiện chưa gọi hàm ghi audit; không coi comment là bằng chứng.

Ngoài API: PATCH data_requests (0003), INSERT/UPDATE legal_params (0002), RPC lock_attendance_period (0005), run_data_retention_job/offboard_employee (0010), admin_reset_user_mfa (0015) còn guard Admin AAL2 tại DB hoặc service context. Chính sách lương, CCCD, settings, invites còn USING/WITH CHECK AAL2 ở mục 3. Không bỏ các guard này.

Auth/session cũng có ghi: apps/web/src/auth/supabase-auth-client.ts:60 signInWithPassword; :73 signOut; :137 enrollTotp; :183 challengeAndVerify; :191 updatePassword. Hydrate :79 gọi sync_my_suspension_status; đổi mật khẩu :194 gọi clear_must_change_password. App không có UI chỉnh legal_params; đây là capability DB có RLS, không phải một nút đã triển khai.

## 5. Đề xuất xóa/gộp để người dùng duyệt

**0 bảng/MV đạt bằng chứng an toàn để xóa/gộp ngay**. Không có bảng tạm/test/backup hiện hữu trong public/reporting/app live. Có **33/169 index idx_scan=0**, không có nhóm index trùng hoàn toàn khi chuẩn hóa tên trong pg_get_indexdef; không suy ra đủ điều kiện DROP từ số 0.

| Mục xét | Bằng chứng | Đề xuất / trạng thái |
|---|---|---|
| record_payment(...) legacy | 0 consumer production trong apps; vẫn CREATE ở 0004/0012, revoke/test/guard scripts/no-legacy-payment.test.mjs; ACL live chỉ postgres EXECUTE | CẦN NGƯỜI DUYỆT; chỉ là candidate function, không đủ bằng chứng không còn refs toàn repo/ngoài repo |
| Tất cả bảng/MV hiện tại | Còn RPC/trigger/view/policy/consumer hoặc test; số liệu và toàn bộ refs ở mục 2/A/C | Giữ; không gộp audit/event/detail với bảng tổng hợp |
| audit_log_entity_at_idx; report_refresh_log_refreshed_at_idx | idx_scan=0 nhưng vừa có 0018; consumer audit/reports vẫn ORDER BY tương ứng | Giữ; muốn bỏ phải CẦN NGƯỜI DUYỆT + EXPLAIN/workload đại diện |
| payments_branch_paid_idx / payments_branch_status_paid_idx | Khác thứ tự cột; (branch,paid_at) không tương đương (branch,status,paid_at) | CẦN NGƯỜI DUYỆT sau EXPLAIN các truy vấn không lọc status |
| PK/UNIQUE idx_scan=0 | Vẫn thi hành toàn vẹn/chống trùng và hỗ trợ refresh MV concurrently | Giữ; không DROP theo idx_scan |
| stock_levels_branch_item_idx | 0018 hiện hữu đã bỏ; UNIQUE stock_levels_branch_id_item_id_key vẫn tồn tại, idx_scan=51 | Đã xử lý trước OPT-P0; không làm lại |
| 21 bảng Realtime | Còn consumer ở realtime/domain-tables.ts/query-map; bảng không dùng Realtime không đồng nghĩa không dùng dữ liệu | CẦN NGƯỜI DUYỆT giảm stream ở OPT-P2/P4; chốt giữ orders và cân nhắc cash_shifts/stock_shortages/alerts, có fallback trước khi gỡ |
| Retention/gộp audit_log/report_refresh_log/data_retention_runs | Khác mục đích, trigger bất biến; retention phải theo legal_params và xác minh pháp lý | Giữ; CẦN NGƯỜI DUYỆT chính sách retention, không tự chọn 90 ngày |

Không mục nào đạt điều kiện “không còn tham chiếu” trên cả code, SQL/RPC/trigger/view/policy/test/seed và consumer ngoài repo. Nếu duyệt một candidate, bước sau phải kiểm pg_depend/consumer ngoài repo, backup dữ liệu hoặc định nghĩa/ACL, migration mới idempotent có rollback, không sửa migration cũ.

Giữ nguyên bắt buộc: **legal_params**, **audit_log**, employment_contracts/payroll_periods/payslips/payslip_lines/advances/deductions cùng save_payroll_calculation; **pay_and_complete_order** nguyên tử và idempotency/khóa ca; **FEFO/BQGQ** qua batches/stock_levels/stock_movements/recipes và stock_shortages. Không gộp mất lịch sử hoặc đổi invariant tồn không âm/cách ghi thiếu hụt.

## 6. Giai đoạn 1: test mới hay sửa test cũ?

**2 test case mới, đều web; 0 test API mới**. Web 174 → 176; API vẫn 96 vì sửa kỳ vọng trong case cũ, không thêm it. Working tree baseline đã có reports.test.ts chưa commit từ PERF-LOADTEST; không tính hai case đó thành test mới của 24a452e.

| Loại | Tên test | File |
|---|---|---|
| Mới | requires an explicit choice and calls only the selected action | apps/web/src/components/ui/ConfirmDeleteDialog.test.tsx:6 |
| Mới | requires explicit cancel or confirm before deleting a branch | apps/web/src/pages/admin-users-branches.test.tsx:217 |
| Sửa cũ | allows admin AAL2 writes when password auth is older than 5 minutes or absent | admin-users.test.ts:329 thay case REAUTH_REQUIRED |
| Sửa cũ | enforces workflow draft -> reviewed (manager) -> approved (admin+aal2) -> locked and blocks locked edits | payroll.test.ts:343, không tăng 3 cases |
| Sửa cũ | approves a reviewed period without password or TOTP re-authentication | payroll-pages.test.tsx:89, không tăng 6 cases |
| Đổi tên cũ | creates user and records audit when admin has aal2; updates role/branch/is_active and records audit when admin has aal2 | admin-users.test.ts:390,417; bỏ recent reauth trong tên |
| Sửa kỳ vọng cũ | Giới hạn ảnh 20MB | media.test.ts / operations-utils.test.ts; không thêm case |

Bằng chứng git diff --stat commit^ commit -- "*.test.ts" và mở rộng .test.tsx để không bỏ sót React tests:

```text
24a452e *.test.ts
apps/api/src/routes/admin-users.test.ts            | 23 +++++++++-----------
 apps/api/src/routes/media.test.ts                  |  4 ++--
 apps/api/src/routes/payroll.test.ts                | 25 +++++++---------------
 .../features/operations/operations-utils.test.ts   |  4 ++--
 4 files changed, 22 insertions(+), 34 deletions(-)
24a452e *.test.tsx
.../src/components/ui/ConfirmDeleteDialog.test.tsx | 28 +++++++++++++++++++
 .../src/features/payroll/payroll-pages.test.tsx    | 12 ++------
 apps/web/src/pages/admin-users-branches.test.tsx   | 32 ++++++++++++++++++++++
 3 files changed, 63 insertions(+), 9 deletions(-)
d460493 *.test.ts
(no test changes)
d460493 *.test.tsx
(no test changes)
96acd0b *.test.ts
(no test changes)
96acd0b *.test.tsx
(no test changes)
```

Chưa có test mới riêng manager stale-session, e2e thật cho mọi màn xóa hoặc nhiều browser cùng xóa. Không coi 96/96 là bằng chứng toàn bộ yêu cầu concurrency/E2E đã hoàn tất.

## 7. Xác minh và điểm dừng

**npm run ci: ALL CHECKS PASSED (exit 0)**. Lint/typecheck, web 176/176, API 96/96, scripts 69/69, 12 bộ SQL với 553 assertion + kiểm tra kho hai session đồng thời, RLS 49/49, npm audit 0 vulnerabilities, gitleaks, build và bundle đều PASS. Hai lỗi baseline phát hiện: test k6 P10 tìm 500ms trong khi script Free-tier đã dùng 1500ms; bundle 301,0KB >300KB. Đã sửa duy nhất test cấu hình và cấu hình build, không sửa business code/schema/RPC.

scripts/deploy-config.test.ts kiểm mã sau bỏ comment: executor, stage 5/10/20/50/100 hiện hữu, threshold 1500ms, lỗi <1%, submit_order. Không chạy k6 hay đổi script tải. apps/web/vite.config.ts chỉ gộp widget báo cáo vào chunk route báo cáo, giữ lazy route và budget; đo build: initial JS 188,6KB, route nặng nhất 247,6KB, toàn app 299,8KB. Ngưỡng 50/100 VUs vẫn thuộc baseline hiện hữu và chưa được chạy lại; mục tiêu OPT-P3 sẽ cần thay bằng 5→10→20 sau khi được phép bắt đầu.

DB CI dùng container tạm **coffee-opt-p0-postgres**, cách ly mạng, auth stub/dữ liệu giả và database test tách biệt; không lấy LIVE_DATABASE_URL cho runner CI, không bypass test/gitleaks. Tạo/xóa database test là hành vi runner local, không phải migration DROP trên dev. Mọi thay đổi migration/code nghiệp vụ đã tồn tại trong working tree từ trước được giữ ngoài các commit OPT-P0.

**DỪNG sau OPT-P0**, chờ người dùng duyệt mục 5 và từng route MFA mục 4. Không tự chạy OPT-P2/3/4/5/6; không viết migration DROP nào.

## Phụ lục A. Mọi tham chiếu bảng/MV (file:dòng)

Các số sau cùng một file là dòng riêng lẻ. Không có literal match không chứng minh không có consumer động. Phụ thuộc live FK/MV ở phụ lục C.

### public.advances

- Code: `apps/api/src/routes/payroll.ts:349`; `apps/api/src/services/payroll-calculator.ts:91,378,432,433`; `apps/api/src/services/payroll.ts:858,938,1038`; `apps/web/src/realtime/query-keys.ts:12`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0008_payroll.sql:225,236,354,423,435,443,453,464,517,518`; `supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:6,7,56,72`; `supabase/migrations/0017_realtime_sync.sql:4`
- Test: `apps/api/src/services/payroll.test.ts:192`; `apps/web/src/features/operations/order-kds-e2e.test.tsx:302,343`; `scripts/realtime-migration.test.mjs:17`; `supabase/tests/rls_aud001_003_shortages.sql:206`; `supabase/tests/rls_payroll.sql:89,155,157,158,186,199,200,223,226,253,256`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:382,403,404,607,615`

### public.alerts

- Code: `apps/web/src/components/reports/ActionRequiredList.tsx:9,15,20,31,39,56`; `apps/web/src/features/attendance/supabase-attendance-client.ts:248`; `apps/web/src/features/reports/report-metrics.ts:671,672,673,722,727,741,756,771,785,807,822,839,857,871,895,909,923,925,926,967,980,995,1011`; `apps/web/src/pages/InventoryPage.tsx:140,388,392,395,405,409,412`; `apps/web/src/pages/ManagerAttendancePage.tsx:55,95,114,115,237,241`; `apps/web/src/pages/ReportsDashboardPage.tsx:354,361,927`; `apps/web/src/realtime/query-keys.ts:25`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0005_attendance.sql:126,140,141,161,458,642,670,698,753,1035,1040,1046,1056,1065,1136,1139,1142,1176,1177`; `supabase/migrations/0017_realtime_sync.sql:27`
- Test: `apps/web/src/components/reports/shortage-dashboard.test.tsx:108`; `apps/web/src/features/attendance/attendance-pages.test.tsx:356`; `apps/web/src/features/inventory/inventory-rules.test.ts:92`; `apps/web/src/features/reports/report-metrics.test.ts:69,91,94,107,136,157,165,176,177,310,311,312,313,706,719,759,780,1038,1056`; `scripts/deploy-config.test.ts:91,94,99,100,101,102,103,104`; `supabase/tests/rls_attendance.sql:3,259,260,268,279,280,283,285,294,301,302,305,327,328,580,604,630,632`; `supabase/tests/rls_idor_hardening.sql:45`; `tests/e2e-live/run-realtime-e2e.mjs:775,783`; `tests/perf/run-stepped-load.mjs:14,403`
- Seed/tooling/deploy/template: `deploy/monitoring/docker-compose.monitoring.yml:84`; `scripts/cleanup-e2e.mjs:322,325,326,593`

### public.app_settings

- Code: `apps/api/src/services/app-settings.ts:85,87,177,180,189,208`; `apps/web/src/realtime/query-keys.ts:14`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0016_admin_complete_g1_g6.sql:2,10,11,18,19,20,21,23,25,33,52,61,64`; `supabase/migrations/0017_realtime_sync.sql:4`
- Test: `apps/api/src/routes/admin-settings.test.ts:84`; `scripts/realtime-migration.test.mjs:19`; `tests/rls_admin_complete_g1_g6.sql:2,42,54,57,58,60,66,69,70`
- Seed/tooling/deploy/template: không có literal match

### public.attendance_corrections

- Code: `apps/web/src/features/attendance/supabase-attendance-client.ts:215`; `apps/web/src/pages/ManagerAttendancePage.tsx:95`; `apps/web/src/pages/StaffAttendancePage.tsx:151`; `apps/web/src/realtime/query-keys.ts:25,41`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0005_attendance.sql:106,123,124,157,853,861,908,924,930,946,1012,1022,1135,1139,1142,1168,1169`; `supabase/migrations/0017_realtime_sync.sql:25`
- Test: `supabase/tests/rls_attendance.sql:3,330,333,336,339,341,361,379,380,385,386,401,433,579,604,630,632`; `supabase/tests/rls_idor_hardening.sql:42`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:322,332,333,594`

### public.attendance_days

- Code: `apps/api/src/services/payroll.ts:759,765,932`; `apps/web/src/features/attendance/supabase-attendance-client.ts:205`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0005_attendance.sql:69,92,103,111,153,246,299,311,314,332,337,396,795,802,808,831,858,889,931,974,979,999,1094,1134,1138,1141,1160,1161`; `supabase/migrations/0008_payroll.sql:303,308`; `supabase/migrations/0009_reports.sql:296`
- Test: `apps/api/src/services/payroll.test.ts:178`; `supabase/tests/rls_attendance.sql:3,251,252,399,413,414,418,505,509,512,514,578,604,630,632`; `supabase/tests/rls_idor_hardening.sql:39`; `supabase/tests/rls_payroll.sql:56,57,125,128,129`; `supabase/tests/rls_reports.sql:65`; `tests/perf/run-stepped-load.mjs:13,712`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:322,346,347,595`

### public.attendance_punches

- Code: `apps/api/src/services/admin-users.ts:1454`; `apps/web/src/features/attendance/supabase-attendance-client.ts:195`; `apps/web/src/pages/ManagerAttendancePage.tsx:95`; `apps/web/src/realtime/query-keys.ts:25`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0005_attendance.sql:43,61,62,63,66,112,149,343,586,595,618,772,882,1133,1138,1141,1152,1153`; `supabase/migrations/0010_p9_hardening_legal.sql:300,312`; `supabase/migrations/0017_realtime_sync.sql:24`
- Test: `supabase/tests/rls_attendance.sql:3,153,154,159,162,165,167,212,216,217,219,225,226,228,247,248,265,266,271,272,297,298,323,324,570,571,577,604,630,632`; `supabase/tests/rls_p9_legal_offboard.sql:189,195,199`; `tests/e2e-live/run-live-e2e.mjs:327,633,642`; `tests/e2e-live/run-realtime-e2e.mjs:80,738,775,783`; `tests/perf/run-stepped-load.mjs:13`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:322,339,340`; `scripts/diagnose-live.mjs:252`

### public.audit_log

- Code: `apps/api/src/routes/payroll.ts:478,497`; `apps/api/src/services/admin-branches.ts:68`; `apps/api/src/services/admin-users-extended.ts:44,471`; `apps/api/src/services/admin-users.ts:494,754,1068`; `apps/api/src/services/app-settings.ts:184,203,224,237,247,252`; `apps/api/src/services/payroll.ts:342`; `apps/api/src/services/payslip-pdf.ts:102`; `apps/api/src/services/reports.ts:440`; `apps/web/src/pages/AdminPrivacyPage.tsx:125`; `apps/web/src/realtime/query-keys.ts:16`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0001_foundation.sql:54,69,78,178,186,201`; `supabase/migrations/0003_p1_fixes.sql:5,6,123,160`; `supabase/migrations/0010_p9_hardening_legal.sql:255`; `supabase/migrations/0015_admin_users_and_branches.sql:145`; `supabase/migrations/0016_admin_complete_g1_g6.sql:47`; `supabase/migrations/0017_realtime_sync.sql:5`; `supabase/migrations/0018_performance_indexes.sql:3,11,14`
- Test: `apps/api/src/services/payroll.test.ts:200`; `scripts/check-rls-audit.test.mjs:78,94`; `scripts/create-first-admin.test.mjs:107,178,261,263,271`; `scripts/realtime-migration.test.mjs:21`; `scripts/seed-dev-users.test.mjs:82`; `supabase/tests/rls_attendance.sql:630,631`; `supabase/tests/rls_foundation.sql:52,69,72,73`; `supabase/tests/rls_inventory.sql:802,803`; `supabase/tests/rls_order_payments.sql:462,468,469`; `supabase/tests/rls_p1_fixes.sql:39,44,52,308,309,320,326,336,337`; `supabase/tests/rls_p9_legal_offboard.sql:178,179`; `supabase/tests/rls_payroll.sql:185,186`; `supabase/tests/rls_scheduling.sql:666,692,693,695,696,698,699,701,702,704,705`; `supabase/tests/rls_system_legal_mfa.sql:106,107`; `tests/e2e-live/run-live-e2e.mjs:327,973,1090,1105,1111,1112,1235,1238,1242,1243`; `tests/e2e-live/run-realtime-e2e.mjs:769,783`; `tests/perf/run-stepped-load.mjs:404`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:498,499`; `scripts/create-first-admin.mjs:204`; `scripts/seed-dev-users.mjs:123`

### public.availability

- Code: `apps/web/src/features/scheduling/supabase-scheduling-client.ts:227,239,256`; `apps/web/src/pages/ReportsDashboardPage.tsx:937`; `apps/web/src/pages/StaffShiftsPage.tsx:59,582,584`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0006_scheduling.sql:80,93,94,146,194,208,212,248,249,251,258`
- Test: `supabase/tests/rls_scheduling.sql:4,44,339,341,346,347,349,352,354,356,360,363,364,366,367,370,371,373,376,377,631,658,660,662,672,698,699,734,735,737`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:442,443,613`

### public.batches

- Code: `apps/web/src/features/inventory/inventory-context.tsx:20`; `apps/web/src/features/inventory/inventory-rules.ts:44,68`; `apps/web/src/features/inventory/supabase-inventory-client.ts:159,253`; `apps/web/src/features/inventory/types.ts:151`; `apps/web/src/features/reports/report-metrics.ts:609,836`; `apps/web/src/pages/InventoryPage.tsx:29,141,142,438`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:2,235,250,254,258,282,414,428,501,513,1334,1396,1410,1430,1495`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:261`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:3,131,143,537`
- Test: `apps/web/src/features/reports/report-metrics.test.ts:284,292,909`; `apps/web/src/pages/InventoryPage.test.tsx:111`; `apps/web/src/pages/reports-dashboard-edge-cases.test.tsx:67`; `apps/web/src/realtime/realtime-manager.test.ts:127`; `supabase/tests/rls_inventory.sql:46,204,206,208,461,489,508,550,635,809,822,823,853,886`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,270,271,587`

### public.branches

- Code: `apps/api/src/app.ts:7,25`; `apps/api/src/routes/admin-branches.ts:8,105,113,114,119,139,169`; `apps/api/src/services/admin-branches.ts:73,86,97,104,138,159,192,229`; `apps/api/src/services/admin-users.ts:892,1047`; `apps/api/src/services/payroll.ts:402,403`; `apps/web/src/App.tsx:145`; `apps/web/src/components/admin/EmployeeDetailPanel.tsx:74,84,538`; `apps/web/src/features/admin-users/api-admin-users-client.ts:396,397,400,409,417,425`; `apps/web/src/features/attendance/supabase-attendance-client.ts:121`; `apps/web/src/features/reports/api-reports-client.ts:90`; `apps/web/src/layouts/navigation.ts:64`; `apps/web/src/pages/AdminAuditPage.tsx:113`; `apps/web/src/pages/AdminBranchesPage.tsx:32,372,380,386`; `apps/web/src/pages/AdminPayrollPage.tsx:18,115`; `apps/web/src/pages/AdminUsersPage.tsx:85,518,745,861,928`; `apps/web/src/pages/ReportsDashboardPage.tsx:153,227,752`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0001_foundation.sql:15,27,87,98,176,185,191`; `supabase/migrations/0004_order_kds_payments.sql:8,57,113,175`; `supabase/migrations/0005_attendance.sql:20,27,46,72,109,128,580,611,691`; `supabase/migrations/0006_scheduling.sql:37,51,83,99,117`; `supabase/migrations/0007_inventory.sql:36,62,94,119,192,237,263,280,313,865,870`; `supabase/migrations/0008_payroll.sql:10,129,157,182,228,241`; `supabase/migrations/0009_reports.sql:349`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:11`; `supabase/migrations/0015_admin_users_and_branches.sql:225,226,247,249,252,254`; `supabase/migrations/0016_admin_complete_g1_g6.sql:129`
- Test: `apps/api/src/routes/admin-branches.test.ts:9,106,116,126,135,152,173`; `apps/api/src/services/payroll.test.ts:99,254`; `apps/web/src/features/reports/report-metrics.test.ts:647`; `apps/web/src/pages/reports-dashboard-edge-cases.test.tsx:546`; `apps/web/src/pages/reports-dashboard.test.tsx:219`; `scripts/create-first-admin.test.mjs:13,77,85,99,198,199,232,241`; `scripts/seed-dev-users.test.mjs:11,42,46,56`; `supabase/tests/rls_attendance.sql:21,34,36,37,519`; `supabase/tests/rls_aud001_003_shortages.sql:14`; `supabase/tests/rls_foundation.sql:11`; `supabase/tests/rls_idor_hardening.sql:7,15`; `supabase/tests/rls_inventory.sql:18`; `supabase/tests/rls_order_payments.sql:17`; `supabase/tests/rls_p1_fixes.sql:15`; `supabase/tests/rls_p9_legal_offboard.sql:24`; `supabase/tests/rls_payroll.sql:17`; `supabase/tests/rls_reports.sql:16`; `supabase/tests/rls_scheduling.sql:19`; `supabase/tests/rls_system_legal_mfa.sql:15`; `tests/e2e-live/run-realtime-e2e.mjs:74,81`; `tests/perf/run-stepped-load.mjs:264,395,396,397,398,399,400,401,402,403,406,425`; `tests/rls_admin_complete_g1_g6.sql:23`; `tests/rls_admin_users_branches.sql:23,24,92,100`
- Seed/tooling/deploy/template: `.github/workflows/ci.yml:5,7`; `.github/workflows/security.yml:5,7`; `scripts/cleanup-e2e.mjs:41,42,43,46,515,516,649,651,654,660,690,700`; `scripts/create-first-admin.mjs:81,87,95`; `scripts/lib/e2e-fixtures.mjs:35,48`; `scripts/test-backup-restore.mjs:150,171`; `scripts/test-inventory-concurrency.mjs:9`

### public.cash_shifts

- Code: `apps/web/src/features/operations/supabase-operations-client.ts:473,485`; `apps/web/src/pages/ReportsDashboardPage.tsx:416`; `apps/web/src/realtime/query-keys.ts:23,54,60`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0004_order_kds_payments.sql:1,52,55,76,80,86,95,99,103,114,329,410,415,429,444,447,460,479,501,504,512,520,582,591,701,705,708,709,727`; `supabase/migrations/0009_reports.sql:442,445,458,477`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:25,89`; `supabase/migrations/0012_aud002_cash_shift_lock_and_require.sql:2,16,55`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:273,350`; `supabase/migrations/0017_realtime_sync.sql:15`
- Test: `apps/web/src/realtime/realtime-manager.test.ts:183`; `supabase/tests/rls_aud001_003_shortages.sql:65`; `supabase/tests/rls_idor_hardening.sql:33`; `supabase/tests/rls_inventory.sql:439`; `supabase/tests/rls_order_payments.sql:3,164,167,170,172,174,222,244,310,319,333,347,355,442,445,448,451,462,466,468,470,479,480`; `supabase/tests/rls_p1_fixes.sql:144`; `supabase/tests/rls_reports.sql:103`; `tests/e2e-live/run-live-e2e.mjs:1259`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:141,193,194`; `scripts/test-inventory-concurrency.mjs:117`

### public.consents

- Code: `apps/web/src/features/attendance/supabase-attendance-client.ts:268,287`; `apps/web/src/features/privacy/supabase-privacy-client.ts:51,60,70`; `apps/web/src/pages/AdminPrivacyPage.tsx:19,222,225,229`; `apps/web/src/pages/PrivacyPage.tsx:33,67,189,195`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0002_system_legal_mfa.sql:97,98,109,111,149,154,158,170,171,172,177`; `supabase/migrations/0003_p1_fixes.sql:9,10,61,62,63,74`; `supabase/migrations/0005_attendance.sql:731,1212`
- Test: `apps/web/src/features/attendance/attendance-pages.test.tsx:250`; `apps/web/src/pages/privacy-pages.test.tsx:15,32,33`; `supabase/tests/rls_attendance.sql:539,541,546`; `supabase/tests/rls_idor_hardening.sql:66,182`; `supabase/tests/rls_p1_fixes.sql:29,40,45,48,53,185,190,192,194,197,199,201,205,207,208,212,216`; `supabase/tests/rls_system_legal_mfa.sql:2,68,69,115,131,132,136,141,143,173,179,200,202,205,206`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:458,459,617`

### public.data_requests

- Code: `apps/web/src/features/privacy/supabase-privacy-client.ts:84,93,103,114`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0002_system_legal_mfa.sql:114,118,130,131,150,155,158,180,181,182,187,195`; `supabase/migrations/0003_p1_fixes.sql:16,17,77,78,79,89,91,93,94,106,119`
- Test: `supabase/tests/rls_idor_hardening.sql:69,186,195`; `supabase/tests/rls_p1_fixes.sql:32,41,46,48,54,218,223,235,247,253,265,271,283,294,298,299`; `supabase/tests/rls_system_legal_mfa.sql:2,70,71,115,147,149,153,158,167,174,180,186,189,190,192,198,199`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:463,464,618`

### public.data_retention_runs

- Code: `apps/web/src/features/privacy/supabase-privacy-client.ts:131`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0010_p9_hardening_legal.sql:45,46,57,60,64,67,68,69,71,79,93,178`
- Test: `supabase/tests/rls_p9_legal_offboard.sql:50,54,55,56,132,133,135,137,138,141,142,181,184,185,186`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:468,469`; `scripts/diagnose-live.mjs:257`

### public.deductions

- Code: `apps/api/src/routes/payroll.ts:347,368`; `apps/api/src/services/payroll-calculator.ts:92,377,379,436,437`; `apps/api/src/services/payroll.ts:890,942,1043`; `apps/web/src/realtime/query-keys.ts:13`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0008_payroll.sql:238,253,358,427,436,444,454,465,517,522`; `supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:6,7,56,78`; `supabase/migrations/0017_realtime_sync.sql:4`
- Test: `apps/api/src/services/payroll.test.ts:193`; `scripts/realtime-migration.test.mjs:18`; `supabase/tests/rls_payroll.sql:92,161,162,163,186,201,202,223,227,253,257`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:382,410,411,608,616`

### public.devices

- Code: `apps/web/src/features/attendance/supabase-attendance-client.ts:141`; `apps/web/src/pages/ManagerAttendancePage.tsx:57,95,110,111`; `apps/web/src/pages/StaffAttendancePage.tsx:97,150,156,157,160,161`; `apps/web/src/realtime/query-keys.ts:25,34`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0005_attendance.sql:24,39,40,41,54,145,419,425,428,444,453,468,476,481,488,495,506,512,518,533,541,548,556,584,637,665,1132,1138,1141,1144,1145`; `supabase/migrations/0010_p9_hardening_legal.sql:242`; `supabase/migrations/0017_realtime_sync.sql:26`
- Test: `apps/api/src/routes/admin-users.test.ts:621`; `supabase/tests/rls_attendance.sql:3,43,46,48,50,72,86,87,89,97,114,127,255,256,576,604,630,632`; `supabase/tests/rls_idor_hardening.sql:36`; `supabase/tests/rls_p9_legal_offboard.sql:35,144,175,176`; `tests/e2e-live/run-realtime-e2e.mjs:775,783`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:435,436,612`

### public.employee_sensitive_profiles

- Code: `apps/api/src/services/admin-users.ts:801,896,1052`; `apps/web/src/realtime/query-keys.ts:8`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0015_admin_users_and_branches.sql:3,26,33,34,35,36,38,40`; `supabase/migrations/0017_realtime_sync.sql:3`
- Test: `scripts/realtime-migration.test.mjs:13`; `tests/e2e-live/run-realtime-e2e.mjs:768,783`; `tests/rls_admin_complete_g1_g6.sql:94,98`; `tests/rls_admin_users_branches.sql:48,102,108,110,115,117,123,125,141,143`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:488,489`

### public.employment_contracts

- Code: `apps/api/src/services/admin-branches.ts:207`; `apps/api/src/services/admin-users.ts:824,830,900,1059,1457`; `apps/api/src/services/payroll.ts:564,615,653,926`; `apps/web/src/realtime/query-keys.ts:11`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0008_payroll.sql:126,151,152,184,264,402,407,431,439,449,460,470,471`; `supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:64`; `supabase/migrations/0015_admin_users_and_branches.sql:44,45,236`; `supabase/migrations/0017_realtime_sync.sql:4`
- Test: `apps/api/src/services/payroll.test.ts:154`; `scripts/realtime-migration.test.mjs:16`; `supabase/tests/rls_idor_hardening.sql:72,171,172,190`; `supabase/tests/rls_payroll.sql:63,73,166,172,175,181,186,191,192,223,225,253,255,281,282`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:382,424,425,614`

### public.idempotency_keys

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0002_system_legal_mfa.sql:133,134,144,145,156,158,199`; `supabase/migrations/0010_p9_hardening_legal.sql:147,164`
- Test: `scripts/check-rls-audit.test.mjs:32`; `supabase/tests/rls_p9_legal_offboard.sql:41`; `supabase/tests/rls_system_legal_mfa.sql:2,72,73,115,162,163,164`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:473,474`

### public.inventory_items

- Code: `apps/api/src/services/admin-branches.ts:209`; `apps/web/src/features/inventory/supabase-inventory-client.ts:154`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:33,34,49,52,56,61,76,157,172,218,238,264,281,357,589,631,812,854,881,890,897,903,1025,1389,1403,1419,1437,1438,1440`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:12`; `supabase/migrations/0015_admin_users_and_branches.sql:238`
- Test: `supabase/tests/rls_aud001_003_shortages.sql:50`; `supabase/tests/rls_idor_hardening.sql:54`; `supabase/tests/rls_inventory.sql:44,50,54,72,73,87,90,92,94,120,126,127,148,149,153,155,157,753,754,805,844,885`; `supabase/tests/rls_reports.sql:51`; `tests/e2e-live/run-live-e2e.mjs:719`; `tests/e2e-live/run-realtime-e2e.mjs:340`; `tests/perf/run-stepped-load.mjs:12,307,402,705`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:211,240,251,265,273,284,300,307,316,317,592`; `scripts/test-inventory-concurrency.mjs:22`

### public.invoices

- Code: `apps/web/src/features/operations/supabase-operations-client.ts:538`; `apps/web/src/pages/CashierPage.tsx:84,101`; `apps/web/src/realtime/query-keys.ts:23,55,60`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0004_order_kds_payments.sql:1,169,172,189,190,196,215,219,223,298,633,637,638,661,666,680,703,705,708,709,739`; `supabase/migrations/0007_inventory.sql:1296`; `supabase/migrations/0009_reports.sql:15,322,792`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:4,164,225`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:491`; `supabase/migrations/0017_realtime_sync.sql:16,95`
- Test: `apps/web/src/features/operations/cashier-menu.test.tsx:109,246,257,261,265,305,343`; `apps/web/src/features/operations/order-kds-e2e.test.tsx:55`; `supabase/tests/rls_order_payments.sql:3,267,270,272,274,442,446,448,452,462,467,468,470,481,482`; `supabase/tests/rls_reports.sql:96,333`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:141,143,144`

### public.leave_requests

- Code: `apps/web/src/features/scheduling/supabase-scheduling-client.ts:262,353,356`; `apps/web/src/features/scheduling/types.ts:77`; `apps/web/src/pages/ManagerSchedulePage.tsx:176`; `apps/web/src/pages/StaffShiftsPage.tsx:124`; `apps/web/src/realtime/query-keys.ts:24`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0006_scheduling.sql:96,112,113,150,198,209,213,270,271,273,608,614,626,636,641,647,666,672,673,680,691,947`
- Test: `supabase/tests/rls_idor_hardening.sql:51`; `supabase/tests/rls_scheduling.sql:4,44,379,382,385,388,390,395,427,433,448,632,673,701,702,740,741,743`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:322,360,361,597`

### public.legal_params

- Code: `apps/api/src/services/payroll-calculator.ts:405,406,407,408,427,428,429,430`; `apps/api/src/services/payroll.ts:358,365`; `apps/web/src/features/scheduling/supabase-scheduling-client.ts:112`; `apps/web/src/pages/AdminPrivacyPage.tsx:180`; `apps/web/src/pages/PrivacyPage.tsx:161`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0002_system_legal_mfa.sql:23,24,36,39,148,153,158,160,161,162,164,166`; `supabase/migrations/0003_p1_fixes.sql:106,115`; `supabase/migrations/0006_scheduling.sql:7,14`; `supabase/migrations/0008_payroll.sql:13,14`; `supabase/migrations/0010_p9_hardening_legal.sql:9,10,75,103,111,119,127`
- Test: `apps/api/src/routes/payroll.test.ts:156`; `apps/api/src/services/payroll.test.ts:104`; `apps/web/src/features/scheduling/schedule-rules.test.ts:101,120,146,236,237`; `supabase/tests/rls_p1_fixes.sql:283,284,288,289`; `supabase/tests/rls_p9_legal_offboard.sql:46,47`; `supabase/tests/rls_payroll.sql:32,36,37,44,45,53,54`; `supabase/tests/rls_scheduling.sql:35,47,48`; `supabase/tests/rls_system_legal_mfa.sql:2,28,36,46,56,60,66,67,86,87,91,93,94,97,99,101,103,104,106,107,110,111,112,115,120,124,126,127,215`
- Seed/tooling/deploy/template: `scripts/diagnose-live.mjs:249`

### public.manager_action_requests

- Code: `apps/api/src/services/admin-users-extended.ts:359,374,385,407,424,433`; `apps/web/src/pages/AdminUsersPage.tsx:175`; `apps/web/src/realtime/query-keys.ts:26,61`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0016_admin_complete_g1_g6.sql:6,126,127,142,144,145,146,147,149,151,158,160`; `supabase/migrations/0017_realtime_sync.sql:30`
- Test: `tests/rls_admin_complete_g1_g6.sql:3,49,73`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:483,484`

### public.menu_categories

- Code: `apps/web/src/features/operations/supabase-operations-client.ts:182,194,214`; `apps/web/src/realtime/query-keys.ts:23,57`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0004_order_kds_payments.sql:1,5,6,18,21,31,45,49,700,705,707,711,717`; `supabase/migrations/0009_reports.sql:90,124`; `supabase/migrations/0017_realtime_sync.sql:18,54`
- Test: `scripts/realtime-migration.test.mjs:46`; `supabase/tests/rls_order_payments.sql:3,29,34,37,38,42,43,45,56,70,73,74,78,79,81,85,87,88,90,92,93,468,470,475,476`; `supabase/tests/rls_reports.sql:40`; `tests/e2e-live/run-realtime-e2e.mjs:87,313`; `tests/perf/run-stepped-load.mjs:8,275,400`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:201,234,235,581`

### public.menu_items

- Code: `apps/web/src/features/operations/supabase-operations-client.ts:52,170,226,242,269,360`; `apps/web/src/realtime/query-keys.ts:23,56`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0001_foundation.sql:85,112,124,172,179,185,188,204,206`; `supabase/migrations/0004_order_kds_payments.sql:5,20,24,41,392`; `supabase/migrations/0007_inventory.sql:120,134`; `supabase/migrations/0009_reports.sql:89,123`; `supabase/migrations/0017_realtime_sync.sql:17,53`
- Test: `scripts/realtime-migration.test.mjs:45`; `supabase/tests/rls_aud001_003_shortages.sql:26`; `supabase/tests/rls_foundation.sql:18`; `supabase/tests/rls_idor_hardening.sql:27`; `supabase/tests/rls_inventory.sql:30`; `supabase/tests/rls_order_payments.sql:50,62`; `supabase/tests/rls_p1_fixes.sql:26`; `supabase/tests/rls_reports.sql:45`; `tests/e2e-live/run-live-e2e.mjs:368,373,383,396,403,410,411,416,420,422`; `tests/e2e-live/run-realtime-e2e.mjs:87,320`; `tests/perf/order-load.js:75`; `tests/perf/run-stepped-load.mjs:8,10,301,399,640,674`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:177,201,207,219,226,227,573,580,670`; `scripts/test-inventory-concurrency.mjs:16`

### public.order_items

- Code: `apps/web/src/features/operations/supabase-operations-client.ts:65,66,170,360`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0001_foundation.sql:109,117,130,138,143,181,185,187,216,219`; `supabase/migrations/0004_order_kds_payments.sql:393`; `supabase/migrations/0007_inventory.sql:1264`; `supabase/migrations/0009_reports.sql:88,122`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:122`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:383`
- Test: `supabase/tests/rls_foundation.sql:34,38,57`; `supabase/tests/rls_order_payments.sql:117,119,120`; `supabase/tests/rls_p1_fixes.sql:128`; `supabase/tests/rls_reports.sql:84`; `tests/perf/run-stepped-load.mjs:10,395,674`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:141,168,169`

### public.orders

- Code: `apps/api/src/services/admin-branches.ts:204,206,215`; `apps/api/src/services/admin-users.ts:1452,1453,1461`; `apps/web/src/features/operations/supabase-operations-client.ts:168,358,393,399`; `apps/web/src/pages/CashierPage.tsx:72,99,106,107,108`; `apps/web/src/pages/KdsPage.tsx:62,64,89,169,210,222`; `apps/web/src/realtime/query-keys.ts:23,52,53,60`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0001_foundation.sql:95,106,111,125,137,148,150,152,164,173,180,185,187,210,212,214,217,220,226`; `supabase/migrations/0003_p1_fixes.sql:37,38,39,41,54`; `supabase/migrations/0004_order_kds_payments.sql:112,174,226,227,239,242,250,304,313,335,340,359,373,377,397,545,555,636,647`; `supabase/migrations/0007_inventory.sql:1205,1208,1223,1363,1372`; `supabase/migrations/0009_reports.sql:18,39,57,77,109,145,216`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:24,36,144,170,173,186,290,301`; `supabase/migrations/0012_aud002_cash_shift_lock_and_require.sql:15,25`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:272,286,414,436,439,452,566,577`; `supabase/migrations/0015_admin_users_and_branches.sql:235`; `supabase/migrations/0017_realtime_sync.sql:51,94`
- Test: `apps/api/src/routes/admin-branches.test.ts:160,166`; `apps/web/src/features/operations/cashier-menu.test.tsx:55,160,163,171,253,265`; `apps/web/src/features/operations/operations-utils.test.ts:73`; `apps/web/src/features/operations/order-kds-e2e.test.tsx:52,124,164,170,176,354,357,382,411,418,419,458,461,462,465`; `apps/web/src/realtime/realtime-manager.test.ts:143,156,160,161,318,332,336`; `scripts/realtime-migration.test.mjs:35,43`; `supabase/tests/rls_aud001_003_shortages.sql:76,117`; `supabase/tests/rls_foundation.sql:32,35,40,43,46,49,56,61,63,79`; `supabase/tests/rls_idor_hardening.sql:30`; `supabase/tests/rls_inventory.sql:412,466,481`; `supabase/tests/rls_order_payments.sql:113,114,121,196,197,198,204,211,218,240,252,265,271,281,293,383,398,407,418,419,420,421,424,431,439`; `supabase/tests/rls_p1_fixes.sql:75,78,80,82,85,87,89,92,94,96,101,105,111,118,122,129,131,135,136,137,138,140,148,154,334,335`; `supabase/tests/rls_reports.sql:78`; `tests/e2e-live/run-live-e2e.mjs:327,441,450,481,777,809,938,940`; `tests/e2e-live/run-realtime-e2e.mjs:76,87,428,436,491,501,543`; `tests/perf/order-load.js:54`; `tests/perf/run-stepped-load.mjs:10,14,16,395,398,426,464,470,674,697`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:141,147,160,171,184,185,675,694`; `scripts/diagnose-live.mjs:251`; `scripts/test-inventory-concurrency.mjs:64,113,204,211`

### public.payments

- Code: `apps/web/src/features/operations/supabase-operations-client.ts:459`; `apps/web/src/pages/CashierPage.tsx:78,100`; `apps/web/src/pages/ReportsDashboardPage.tsx:416`; `apps/web/src/realtime/query-keys.ts:23,53,60`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0003_p1_fixes.sql:59`; `supabase/migrations/0004_order_kds_payments.sql:1,106,110,133,134,135,141,156,162,166,278,282,291,324,469,542,549,567,597,607,702,705,708,709,733`; `supabase/migrations/0007_inventory.sql:1251,1255,1289,1383`; `supabase/migrations/0009_reports.sql:12,38,56,76,108,144,212,312,467,792`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:2,4,6,10,28,44,70,98,108,157,164,218`; `supabase/migrations/0012_aud002_cash_shift_lock_and_require.sql:1,3,12,19,37,64,74`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:276,293,332,359,369,484,590`; `supabase/migrations/0017_realtime_sync.sql:14,93`
- Test: `apps/web/src/features/operations/cashier-menu.test.tsx:107,176,191,196,227,265,340,341,342`; `apps/web/src/features/operations/order-kds-e2e.test.tsx:53`; `supabase/tests/rls_order_payments.sql:3,193,210,212,214,425,438,442,444,448,450,462,465,468,470,477,478`; `supabase/tests/rls_p1_fixes.sql:149,180,181`; `supabase/tests/rls_reports.sql:3,90,323,333`; `tests/e2e-live/run-live-e2e.mjs:327,915,938,946,950,965,1259`; `tests/e2e-live/run-realtime-e2e.mjs:77,353,548,566,592,601`; `tests/perf/order-load.js:6`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:141,155,156`

### public.payroll_periods

- Code: `apps/api/src/services/admin-branches.ts:210`; `apps/api/src/services/payroll.ts:461,484,689,710,735,820,837,1131,1195,1217,1241,1257`; `apps/web/src/pages/AdminPayrollPage.tsx:50`; `apps/web/src/realtime/query-keys.ts:26,61`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0005_attendance.sql:256,257,260`; `supabase/migrations/0008_payroll.sql:155,176,181,211,227,240,249,268,300,320,329,336,370,411,432,440,450,461,475,477,494,510`; `supabase/migrations/0009_reports.sql:202`; `supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:18,37,193`; `supabase/migrations/0015_admin_users_and_branches.sql:239`; `supabase/migrations/0017_realtime_sync.sql:32`
- Test: `apps/api/src/services/payroll.test.ts:75,229`; `apps/web/src/realtime/realtime-manager.test.ts:273`; `supabase/tests/rls_aud001_003_shortages.sql:199,229,231`; `supabase/tests/rls_payroll.sql:84,113,121,122,123,135,136,137,140,141,142,186,193,194,221,245,267,286,287,288`; `supabase/tests/rls_reports.sql:70`; `tests/e2e-live/run-live-e2e.mjs:848,882,903,906`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:382,417,418,600,609`; `scripts/diagnose-live.mjs:255`

### public.payslip_lines

- Code: `apps/api/src/services/payroll.ts:486`; `apps/web/src/realtime/query-keys.ts:10`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0008_payroll.sql:208,221,222,350,419,434,442,452,463,501,502,511`; `supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:1,57,163,168`; `supabase/migrations/0017_realtime_sync.sql:3`
- Test: `apps/api/src/services/payroll.test.ts:194`; `scripts/realtime-migration.test.mjs:15`; `supabase/tests/rls_payroll.sql:104,150,151,152,197,198,216,217,250,251`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:382,385,386,604`

### public.payslips

- Code: `apps/api/src/routes/payroll.ts:386,444,446,455,456,463,465,470,471,480,499`; `apps/api/src/services/admin-users.ts:1452,1455,1463`; `apps/api/src/services/payroll.ts:192,916,1147,1169,1173,1270,1274,1283,1287,1298,1320,1342,1366`; `apps/web/src/App.tsx:127`; `apps/web/src/features/payroll/api-payroll-client.ts:33,36,54,57`; `apps/web/src/layouts/navigation.ts:32`; `apps/web/src/realtime/query-keys.ts:9`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0008_payroll.sql:179,205,206,210,272,346,369,415,433,441,451,462,485,486,495`; `supabase/migrations/0009_reports.sql:203`; `supabase/migrations/0013_aud003_atomic_payroll_calculate.sql:1,5,8,15,53,59,85,98,200,240`; `supabase/migrations/0016_admin_complete_g1_g6.sql:197,198`; `supabase/migrations/0017_realtime_sync.sql:3`
- Test: `apps/api/src/routes/payroll.test.ts:111,278,296,298,301,310,417,424,431,438,454,457,461,462,467,476,487,494,502`; `apps/api/src/security-hardening.test.ts:178,185,197,232`; `apps/api/src/services/payroll.test.ts:222,260`; `apps/web/src/features/payroll/payroll-pages.test.tsx:65`; `apps/web/src/realtime/realtime-manager.test.ts:279`; `scripts/realtime-migration.test.mjs:14`; `supabase/tests/rls_aud001_003_shortages.sql:203,221,225`; `supabase/tests/rls_payroll.sql:95,145,146,147,186,195,196,213,232,234,235,247,248,274,275,278,279,298,299,302,303`; `supabase/tests/rls_reports.sql:73`; `tests/e2e-live/run-live-e2e.mjs:327,861,888,894,897,898`; `tests/e2e-live/run-realtime-e2e.mjs:886`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:382,388,396,397,603,605`

### public.po_lines

- Code: `apps/web/src/features/inventory/supabase-inventory-client.ts:168`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:189,215,227,228,231,659,684,719,722,739,762,764,768,1395,1409,1429,1488`
- Test: `supabase/tests/rls_aud001_003_shortages.sql:68`; `supabase/tests/rls_inventory.sql:46,292,293,309,310,809,830,831,852,886`; `tests/e2e-live/run-live-e2e.mjs:769`; `tests/e2e-live/run-realtime-e2e.mjs:636`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,277,278,586`; `scripts/test-inventory-concurrency.mjs:48`

### public.profiles

- Code: `apps/api/src/services/admin-branches.ts:204,205,214`; `apps/api/src/services/admin-users-extended.ts:150,155,182,231,241,271,284,307,316,325,339,446,495,608`; `apps/api/src/services/admin-users.ts:508,533,590,606,640,667,692,718,766,779,870,906,1027,1070,1156,1170,1186,1209,1231,1249,1265,1282,1313,1330,1340,1359,1377,1414,1429,1485`; `apps/api/src/services/payroll.ts:414,417`; `apps/web/src/auth/supabase-auth-client.ts:86,93`; `apps/web/src/pages/AdminAuditPage.tsx:113`; `apps/web/src/pages/AdminUsersPage.tsx:175`; `apps/web/src/realtime/query-keys.ts:26,33,69`; `apps/web/src/realtime/realtime-manager.ts:434`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0001_foundation.sql:25,38,43,101,171,177,185,189,194,198`; `supabase/migrations/0002_system_legal_mfa.sql:9,100,120,125,137`; `supabase/migrations/0003_p1_fixes.sql:24,25,32,33,122,139`; `supabase/migrations/0004_order_kds_payments.sql:58,61,68,121,123,181,229`; `supabase/migrations/0005_attendance.sql:26,32,45,71,108,117,129,135,423,430,440,579,597,807,818,857,863`; `supabase/migrations/0006_scheduling.sql:52,60,62,82,98,105,118,120,124,322,370,572,747,854,857`; `supabase/migrations/0007_inventory.sql:198,290,318,320`; `supabase/migrations/0008_payroll.sql:128,142,162,165,168,171,183,212,229,233,242,250`; `supabase/migrations/0009_reports.sql:351`; `supabase/migrations/0010_p9_hardening_legal.sql:4,5,49,140,151,212,227,235,269`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:23,25`; `supabase/migrations/0015_admin_users_and_branches.sql:6,7,22,23,27,49,53,62,68,69,93,113,115,130,156,159,182,234`; `supabase/migrations/0016_admin_complete_g1_g6.sql:4,14,73,74,77,78,87,89,94,96,130,131,135,169,184,203,245`; `supabase/migrations/0017_realtime_sync.sql:29`
- Test: `apps/api/src/routes/admin-users-lifecycle.test.ts:142`; `apps/api/src/routes/admin-users.test.ts:60,98,558,607,654`; `apps/api/src/services/payroll.test.ts:195`; `apps/web/src/pages/admin-users-branches.test.tsx:66`; `apps/web/src/realtime/RealtimeProvider.test.tsx:146`; `scripts/check-rls-audit.test.mjs:21,77,83`; `scripts/create-first-admin.test.mjs:45,219,246,254`; `scripts/seed-dev-users.test.mjs:64`; `supabase/tests/rls_attendance.sql:25`; `supabase/tests/rls_aud001_003_shortages.sql:18`; `supabase/tests/rls_foundation.sql:13,24,27,77`; `supabase/tests/rls_idor_hardening.sql:19`; `supabase/tests/rls_inventory.sql:22`; `supabase/tests/rls_order_payments.sql:21`; `supabase/tests/rls_p1_fixes.sql:19,60,61,65,70,73,301,308,309,312,321,327,332,333`; `supabase/tests/rls_p9_legal_offboard.sql:28,167,170`; `supabase/tests/rls_payroll.sql:22,293`; `supabase/tests/rls_reports.sql:21`; `supabase/tests/rls_scheduling.sql:23`; `supabase/tests/rls_system_legal_mfa.sql:20,210`; `tests/e2e-live/run-live-e2e.mjs:327,337,341,346,356,359,362,365,977,1018,1038,1051,1062,1074,1098,1107,1183,1202`; `tests/e2e-live/run-realtime-e2e.mjs:75,82`; `tests/perf/run-stepped-load.mjs:338,405,427`; `tests/rls_admin_complete_g1_g6.sql:31,36,39,78,86`; `tests/rls_admin_users_branches.sql:34,35,42,45,54,60,70,80,120,128,133,148,153,156,158`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:67,503,504,511,665,691`; `scripts/create-first-admin.mjs:114,155,191,209`; `scripts/diagnose-live.mjs:167,174,182,188,194,226,248,307,321,323,327`; `scripts/lib/e2e-fixtures.mjs:80`; `scripts/seed-dev-users.mjs:110,128`; `scripts/test-inventory-concurrency.mjs:12`

### public.purchase_orders

- Code: `apps/web/src/features/inventory/supabase-inventory-client.ts:164`; `apps/web/src/pages/InventoryPage.tsx:125`; `apps/web/src/realtime/query-keys.ts:25,61`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:189,190,205,208,212,217,239,581,587,614,677,682,697,771,1394,1408,1428,1485,1490`; `supabase/migrations/0017_realtime_sync.sql:22`
- Test: `supabase/tests/rls_aud001_003_shortages.sql:65`; `supabase/tests/rls_idor_hardening.sql:60`; `supabase/tests/rls_inventory.sql:46,214,216,218,279,348,368,805,809,826,827,851,886`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,280,288,289,585,588`; `scripts/test-inventory-concurrency.mjs:35`

### public.recipe_lines

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:116,154,163,164,182,186,1269,1393,1407,1423,1465,1466,1472`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:127`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:388`
- Test: `supabase/tests/rls_aud001_003_shortages.sql:61`; `supabase/tests/rls_inventory.sql:45,50,68,84,85,142,143,848,885`; `tests/e2e-live/run-live-e2e.mjs:754`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:201,203,204,577`; `scripts/test-inventory-concurrency.mjs:31`

### public.recipes

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:116,117,128,143,147,151,156,171,1261,1265,1392,1406,1422,1458,1459,1461,1468,1474,1479`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:123`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:384`
- Test: `supabase/tests/rls_aud001_003_shortages.sql:46,57`; `supabase/tests/rls_inventory.sql:45,50,65,81,82,87,110,138,139,173,175,177,805,847,885`; `tests/e2e-live/run-live-e2e.mjs:744`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:201,206,215,216,576,578`; `scripts/test-inventory-concurrency.mjs:28`

### public.report_refresh_log

- Code: `apps/api/src/services/reports.ts:351`; `apps/web/src/pages/ReportsDashboardPage.tsx:404`; `apps/web/src/realtime/query-keys.ts:46,61`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:347,357,360,363,365,366,368,372,384,389,407,418`; `supabase/migrations/0017_realtime_sync.sql:31,65,72,81,89,101,118,131,136,144,156,170,175,195,206`; `supabase/migrations/0018_performance_indexes.sql:5,17`
- Test: `supabase/tests/rls_reports.sql:31,34,108,112,113,115,126,133,134,135,239,240,256,302,303,336,339,340,342`; `tests/e2e-live/run-realtime-e2e.mjs:592,601`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:449,450`; `scripts/diagnose-live.mjs:256`

### public.shift_swaps

- Code: `apps/web/src/features/scheduling/supabase-scheduling-client.ts:301,364,367`; `apps/web/src/features/scheduling/types.ts:77`; `apps/web/src/pages/ManagerSchedulePage.tsx:176`; `apps/web/src/pages/StaffShiftsPage.tsx:124`; `apps/web/src/realtime/query-keys.ts:24`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0006_scheduling.sql:115,132,133,134,154,202,210,213,280,281,283,718,726,768,783,788,794,813,819,822,830,842,902,948`
- Test: `apps/web/src/features/scheduling/scheduling-pages.test.tsx:451`; `supabase/tests/rls_scheduling.sql:4,44,461,484,490,493,495,525,542,555,558,559,574,607,633,674,704,705,746,747,749`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:322,353,354,596`

### public.shift_templates

- Code: `apps/web/src/features/scheduling/supabase-scheduling-client.ts:130,142,157`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0006_scheduling.sql:35,47,53,138,186,206,212,215,216,218,224,379`
- Test: `supabase/tests/rls_scheduling.sql:4,44,51,55,60,61,66,76,80,81,87,91,93,95,629,670,692,693,722,723,725`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:322,376,377,599`

### public.shifts

- Code: `apps/api/src/services/admin-branches.ts:204,208,217`; `apps/api/src/services/admin-users.ts:1452,1456,1464`; `apps/web/src/App.tsx:124`; `apps/web/src/features/attendance/attendance-calc.ts:98`; `apps/web/src/features/scheduling/schedule-rules.ts:121,123,155,169`; `apps/web/src/features/scheduling/supabase-scheduling-client.ts:163,344,346`; `apps/web/src/features/scheduling/types.ts:77`; `apps/web/src/layouts/navigation.ts:30`; `apps/web/src/pages/CashierPage.tsx:90,102,109,110,550,553`; `apps/web/src/pages/ManagerSchedulePage.tsx:97,176,194,195,210,218,231`; `apps/web/src/pages/StaffShiftsPage.tsx:58,124,142,143`; `apps/web/src/realtime/query-keys.ts:24,54`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0005_attendance.sql:279,280,283,795`; `supabase/migrations/0006_scheduling.sql:49,76,77,78,119,121,142,182,190,207,212,234,235,237,339,346,347,386,397,414,432,437,438,445,456,473,479,490,523,571,583,588,700,724,725,738,743,759,820,821,865,870,876,887,893,946`; `supabase/migrations/0015_admin_users_and_branches.sql:237`; `supabase/migrations/0016_admin_complete_g1_g6.sql:197,198,216,220,224,228`; `supabase/migrations/0017_realtime_sync.sql:52`
- Test: `apps/web/src/features/operations/cashier-menu.test.tsx:108,199,202,206,222,226,238,265,283`; `apps/web/src/features/operations/order-kds-e2e.test.tsx:54`; `apps/web/src/features/scheduling/schedule-rules.test.ts:47,57,69,76,91,103,107,122,133,161,165,181,193,207,223,250,259`; `apps/web/src/realtime/realtime-manager.test.ts:156,182`; `scripts/realtime-migration.test.mjs:44`; `supabase/tests/rls_idor_hardening.sql:48`; `supabase/tests/rls_scheduling.sql:4,44,99,100,103,106,108,132,208,213,214,234,240,243,244,278,299,305,309,317,453,464,580,581,596,630,671,677,695,696,707,728,729,731`; `tests/e2e-live/run-live-e2e.mjs:680`; `tests/e2e-live/run-realtime-e2e.mjs:87,884`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:322,367,368,598`; `scripts/diagnose-live.mjs:253`

### public.stock_levels

- Code: `apps/web/src/features/inventory/supabase-inventory-client.ts:157`; `apps/web/src/pages/InventoryPage.tsx:124`; `apps/web/src/realtime/query-keys.ts:23`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:2,261,272,275,379,382,384,389,410,413,453,475,488,557,709,859,914,915,920,1033,1081,1113,1140,1214,1306,1308,1354,1397,1411,1431,1498`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:177,235,281`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:3,88,113,187,443,511,557`; `supabase/migrations/0017_realtime_sync.sql:20`
- Test: `supabase/tests/rls_inventory.sql:45,184,186,188,232,236,238,240,387,393,397,401,402,404,427,445,451,485,498,629,693,748,756,757,759,763,764,790,793,794,796,806,809,814,815,850,886`; `tests/e2e-live/run-live-e2e.mjs:327,716,826,828,840`; `tests/e2e-live/run-realtime-e2e.mjs:78,652,654,686,694`; `tests/perf/run-stepped-load.mjs:12,320,401,705`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,297,298,589`; `scripts/diagnose-live.mjs:254`; `scripts/test-inventory-concurrency.mjs:212`

### public.stock_movements

- Code: `apps/web/src/features/inventory/supabase-inventory-client.ts:176`; `apps/web/src/realtime/query-keys.ts:17`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:2,278,295,298,303,307,438,517,539,1303,1312,1323,1339,1398,1412,1432,1501`; `supabase/migrations/0009_reports.sql:21,159,263`; `supabase/migrations/0011_aud001_atomic_pay_and_complete_order.sql:231,239,250,266`; `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:5,147,169,201,507,515,526,542`; `supabase/migrations/0017_realtime_sync.sql:5,96`
- Test: `scripts/realtime-migration.test.mjs:22`; `supabase/tests/rls_inventory.sql:45,194,196,198,232,246,248,250,514,525,759,763,767,771,774,775,777,783,784,786,806,809,818,819,849,886`; `supabase/tests/rls_reports.sql:54`; `tests/e2e-live/run-live-e2e.mjs:826,834`; `tests/perf/run-stepped-load.mjs:397`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,262,263`; `scripts/test-inventory-concurrency.mjs:213`

### public.stock_shortages

- Code: `apps/web/src/features/inventory/supabase-inventory-client.ts:181`; `apps/web/src/pages/InventoryPage.tsx:124`; `apps/web/src/pages/ReportsDashboardPage.tsx:407`; `apps/web/src/realtime/query-keys.ts:23`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0014_inventory_allow_shortage_on_sale.sql:4,9,33,36,39,42,46,49,51,52,54,66,222,312,380,430,496,597,600,613,630`; `supabase/migrations/0017_realtime_sync.sql:21`
- Test: `apps/web/src/features/reports/report-metrics.test.ts:1026`; `apps/web/src/realtime/realtime-manager.test.ts:317,320,328,332,335`; `supabase/tests/rls_aud001_003_shortages.sql:2,128,129,130,133,134,137,138,141,144,147,148,174`; `tests/e2e-live/run-live-e2e.mjs:809,811,816`; `tests/e2e-live/run-realtime-e2e.mjs:79,686,694`; `tests/perf/run-stepped-load.mjs:14,396,719`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:493,494`; `scripts/test-inventory-concurrency.mjs:214`

### public.stocktake_lines

- Code: `apps/web/src/features/inventory/supabase-inventory-client.ts:174`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:310,354,368,369,372,1042,1116,1135,1174,1400,1414,1434,1507`; `supabase/migrations/0009_reports.sql:254`
- Test: `supabase/tests/rls_inventory.sql:47,809,838,839,855,887`; `supabase/tests/rls_reports.sql:61`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,244,245,583`

### public.stocktakes

- Code: `apps/web/src/features/inventory/inventory-context.tsx:22`; `apps/web/src/features/inventory/supabase-inventory-client.ts:170,235,255`; `apps/web/src/features/inventory/types.ts:153`; `apps/web/src/pages/InventoryPage.tsx:31,125,834,838`; `apps/web/src/realtime/query-keys.ts:25,61`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:3,310,311,328,334,343,347,351,356,974,980,1003,1055,1074,1079,1093,1102,1182,1399,1413,1433,1504,1509`; `supabase/migrations/0009_reports.sql:24,253`; `supabase/migrations/0017_realtime_sync.sql:23`
- Test: `apps/web/src/features/reports/report-metrics.test.ts:307,911`; `apps/web/src/pages/InventoryPage.test.tsx:149`; `apps/web/src/pages/reports-dashboard-edge-cases.test.tsx:69`; `supabase/tests/rls_idor_hardening.sql:63`; `supabase/tests/rls_inventory.sql:47,224,226,228,642,681,709,736,806,809,834,835,854,887`; `supabase/tests/rls_reports.sql:58`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,247,255,256,582,584`

### public.suppliers

- Code: `apps/web/src/features/inventory/inventory-context.tsx:18`; `apps/web/src/features/inventory/supabase-inventory-client.ts:156,251`; `apps/web/src/features/inventory/types.ts:149`; `apps/web/src/pages/InventoryPage.tsx:27,99,136,137,610`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:33,92,106,109,113,193,603,1391,1405,1421,1451,1452,1454`
- Test: `apps/web/src/features/reports/report-metrics.test.ts:290,907`; `apps/web/src/pages/InventoryPage.test.tsx:83`; `apps/web/src/pages/reports-dashboard-edge-cases.test.tsx:65`; `supabase/tests/rls_aud001_003_shortages.sql:54`; `supabase/tests/rls_idor_hardening.sql:57`; `supabase/tests/rls_inventory.sql:44,50,62,78,79,87,100,102,104,122,134,135,163,165,167,846,885`; `tests/e2e-live/run-live-e2e.mjs:733`; `tests/e2e-live/run-realtime-e2e.mjs:333`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,311,312,591`; `scripts/test-inventory-concurrency.mjs:25`

### public.unit_conversions

- Code: `apps/web/src/features/inventory/supabase-inventory-client.ts:155`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0007_inventory.sql:33,59,70,85,89,651,1390,1404,1420,1444,1445,1447`
- Test: `supabase/tests/rls_inventory.sql:44,50,58,75,76,130,131,303,309,845,885`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:240,304,305,590`

### public.user_invites

- Code: `apps/api/src/services/admin-users-extended.ts:106,115,126`; `apps/web/src/realtime/query-keys.ts:15`
- SQL/RPC/trigger/view/policy: `supabase/migrations/0016_admin_complete_g1_g6.sql:3,91,92,107,108,110,111,112,113,115,117,121,123`; `supabase/migrations/0017_realtime_sync.sql:4`
- Test: `scripts/realtime-migration.test.mjs:20`; `tests/e2e-live/run-live-e2e.mjs:1194,1212,1215,1228`; `tests/rls_admin_complete_g1_g6.sql:3,46,63,64,66,71,72`
- Seed/tooling/deploy/template: `scripts/cleanup-e2e.mjs:478,479`

### reporting.mv_attendance_summary_daily

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:284,300,302,402,786`; `supabase/migrations/0017_realtime_sync.sql:152,190`
- Test: không có literal match
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_cogs_margin_daily

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:138,186,188,399,676`; `supabase/migrations/0017_realtime_sync.sql:113,187`
- Test: không có literal match
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_inventory_variance_daily

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:245,279,281,401,745`; `supabase/migrations/0017_realtime_sync.sql:151,189`
- Test: không có literal match
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_invoice_reconciliation_daily

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:305,339,341,403,833`; `supabase/migrations/0017_realtime_sync.sql:114,191`
- Test: không có literal match
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_labor_cost_monthly

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:191,240,242,400,717`; `supabase/migrations/0017_realtime_sync.sql:150,188`
- Test: `scripts/realtime-migration.test.mjs:51`
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_revenue_by_category

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:70,97,99,397,612`; `supabase/migrations/0017_realtime_sync.sql:111,185`
- Test: không có literal match
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_revenue_daily

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:30,44,46,395,557,820`; `supabase/migrations/0017_realtime_sync.sql:109,183`
- Test: `scripts/realtime-migration.test.mjs:50`; `supabase/tests/rls_reports.sql:139,140,142`
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_revenue_hourly

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:49,65,67,396,584`; `supabase/migrations/0017_realtime_sync.sql:110,184`
- Test: không có literal match
- Seed/tooling/deploy/template: không có literal match

### reporting.mv_top_items

- Code: không có literal match
- SQL/RPC/trigger/view/policy: `supabase/migrations/0009_reports.sql:102,133,135,398,647`; `supabase/migrations/0017_realtime_sync.sql:112,186`
- Test: không có literal match
- Seed/tooling/deploy/template: không có literal match

## Phụ lục B. Từng index / idx_scan (169)

| Relation | Index | idx_scan | PK/UNIQUE/valid | Bytes | DDL |
|---|---|---|---|---|---|
| public.advances | advances_period_user_idx | 44 | false/false/true | 16384 | CREATE INDEX advances_period_user_idx ON public.advances USING btree (period_id, user_id) |
| public.advances | advances_pkey | 4 | true/true/true | 16384 | CREATE UNIQUE INDEX advances_pkey ON public.advances USING btree (id) |
| public.alerts | alerts_branch_status_idx | 20 | false/false/true | 16384 | CREATE INDEX alerts_branch_status_idx ON public.alerts USING btree (branch_id, status, created_at DESC) |
| public.alerts | alerts_pkey | 6 | true/true/true | 16384 | CREATE UNIQUE INDEX alerts_pkey ON public.alerts USING btree (id) |
| public.alerts | alerts_user_created_idx | 40 | false/false/true | 16384 | CREATE INDEX alerts_user_created_idx ON public.alerts USING btree (user_id, created_at DESC) |
| public.app_settings | app_settings_pkey | 9 | true/true/true | 16384 | CREATE UNIQUE INDEX app_settings_pkey ON public.app_settings USING btree (key) |
| public.attendance_corrections | attendance_corrections_branch_status_idx | 16 | false/false/true | 8192 | CREATE INDEX attendance_corrections_branch_status_idx ON public.attendance_corrections USING btree (branch_id, status, created_at DESC) |
| public.attendance_corrections | attendance_corrections_pkey | 4 | true/true/true | 8192 | CREATE UNIQUE INDEX attendance_corrections_pkey ON public.attendance_corrections USING btree (id) |
| public.attendance_corrections | attendance_corrections_user_date_idx | 40 | false/false/true | 8192 | CREATE INDEX attendance_corrections_user_date_idx ON public.attendance_corrections USING btree (user_id, work_date DESC) |
| public.attendance_days | attendance_days_branch_date_idx | 767 | false/false/true | 16384 | CREATE INDEX attendance_days_branch_date_idx ON public.attendance_days USING btree (branch_id, work_date DESC) |
| public.attendance_days | attendance_days_pkey | 26 | true/true/true | 16384 | CREATE UNIQUE INDEX attendance_days_pkey ON public.attendance_days USING btree (id) |
| public.attendance_days | attendance_days_user_id_work_date_key | 169 | false/true/true | 16384 | CREATE UNIQUE INDEX attendance_days_user_id_work_date_key ON public.attendance_days USING btree (user_id, work_date) |
| public.attendance_punches | attendance_punches_branch_date_idx | 27 | false/false/true | 16384 | CREATE INDEX attendance_punches_branch_date_idx ON public.attendance_punches USING btree (branch_id, work_date DESC, server_at DESC) |
| public.attendance_punches | attendance_punches_pkey | 9 | true/true/true | 16384 | CREATE UNIQUE INDEX attendance_punches_pkey ON public.attendance_punches USING btree (id) |
| public.attendance_punches | attendance_punches_user_date_idx | 97 | false/false/true | 16384 | CREATE INDEX attendance_punches_user_date_idx ON public.attendance_punches USING btree (user_id, work_date) |
| public.attendance_punches | attendance_punches_user_server_idx | 70 | false/false/true | 16384 | CREATE INDEX attendance_punches_user_server_idx ON public.attendance_punches USING btree (user_id, server_at DESC) |
| public.audit_log | audit_log_at_idx | 6 | false/false/true | 49152 | CREATE INDEX audit_log_at_idx ON public.audit_log USING btree (at DESC) |
| public.audit_log | audit_log_entity_at_idx | 0 | false/false/true | 65536 | CREATE INDEX audit_log_entity_at_idx ON public.audit_log USING btree (entity, at DESC) |
| public.audit_log | audit_log_pkey | 5 | true/true/true | 73728 | CREATE UNIQUE INDEX audit_log_pkey ON public.audit_log USING btree (id) |
| public.availability | availability_branch_weekday_idx | 54 | false/false/true | 8192 | CREATE INDEX availability_branch_weekday_idx ON public.availability USING btree (branch_id, weekday, user_id) |
| public.availability | availability_pkey | 2 | true/true/true | 8192 | CREATE UNIQUE INDEX availability_pkey ON public.availability USING btree (id) |
| public.availability | availability_user_weekday_idx | 66 | false/false/true | 8192 | CREATE INDEX availability_user_weekday_idx ON public.availability USING btree (user_id, weekday) |
| public.batches | batches_branch_expiry_idx | 0 | false/false/true | 16384 | CREATE INDEX batches_branch_expiry_idx ON public.batches USING btree (branch_id, expiry_date) WHERE ((qty_remaining > (0)::numeric) AND (expiry_date IS NOT NULL)) |
| public.batches | batches_fefo_idx | 213 | false/false/true | 16384 | CREATE INDEX batches_fefo_idx ON public.batches USING btree (branch_id, item_id, expiry_date, received_at, id) WHERE (qty_remaining > (0)::numeric) |
| public.batches | batches_pkey | 82 | true/true/true | 16384 | CREATE UNIQUE INDEX batches_pkey ON public.batches USING btree (id) |
| public.branches | branches_pkey | 938 | true/true/true | 16384 | CREATE UNIQUE INDEX branches_pkey ON public.branches USING btree (id) |
| public.cash_shifts | cash_shifts_branch_opened_idx | 77 | false/false/true | 16384 | CREATE INDEX cash_shifts_branch_opened_idx ON public.cash_shifts USING btree (branch_id, opened_at DESC) |
| public.cash_shifts | cash_shifts_one_open_per_branch | 8 | false/true/true | 16384 | CREATE UNIQUE INDEX cash_shifts_one_open_per_branch ON public.cash_shifts USING btree (branch_id) WHERE (status = 'open'::cash_shift_status) |
| public.cash_shifts | cash_shifts_pkey | 64 | true/true/true | 16384 | CREATE UNIQUE INDEX cash_shifts_pkey ON public.cash_shifts USING btree (id) |
| public.consents | consents_pkey | 4 | true/true/true | 8192 | CREATE UNIQUE INDEX consents_pkey ON public.consents USING btree (id) |
| public.consents | consents_user_accepted_idx | 82 | false/false/true | 8192 | CREATE INDEX consents_user_accepted_idx ON public.consents USING btree (user_id, accepted_at DESC) |
| public.consents | consents_user_id_version_purpose_key | 47 | false/true/true | 8192 | CREATE UNIQUE INDEX consents_user_id_version_purpose_key ON public.consents USING btree (user_id, version, purpose) |
| public.data_requests | data_requests_pkey | 5 | true/true/true | 16384 | CREATE UNIQUE INDEX data_requests_pkey ON public.data_requests USING btree (id) |
| public.data_requests | data_requests_status_created_idx | 0 | false/false/true | 16384 | CREATE INDEX data_requests_status_created_idx ON public.data_requests USING btree (status, created_at DESC) |
| public.data_requests | data_requests_user_created_idx | 65 | false/false/true | 16384 | CREATE INDEX data_requests_user_created_idx ON public.data_requests USING btree (user_id, created_at DESC) |
| public.data_retention_runs | data_retention_runs_pkey | 1 | true/true/true | 16384 | CREATE UNIQUE INDEX data_retention_runs_pkey ON public.data_retention_runs USING btree (id) |
| public.data_retention_runs | data_retention_runs_ran_at_idx | 0 | false/false/true | 16384 | CREATE INDEX data_retention_runs_ran_at_idx ON public.data_retention_runs USING btree (ran_at DESC) |
| public.deductions | deductions_period_user_idx | 44 | false/false/true | 8192 | CREATE INDEX deductions_period_user_idx ON public.deductions USING btree (period_id, user_id) |
| public.deductions | deductions_pkey | 2 | true/true/true | 8192 | CREATE UNIQUE INDEX deductions_pkey ON public.deductions USING btree (id) |
| public.devices | devices_branch_status_idx | 9 | false/false/true | 16384 | CREATE INDEX devices_branch_status_idx ON public.devices USING btree (branch_id, status, requested_at DESC) |
| public.devices | devices_device_active_idx | 126 | false/false/true | 16384 | CREATE INDEX devices_device_active_idx ON public.devices USING btree (device_id) WHERE (status = 'active'::device_status) |
| public.devices | devices_pkey | 39 | true/true/true | 16384 | CREATE UNIQUE INDEX devices_pkey ON public.devices USING btree (id) |
| public.devices | devices_user_active_uidx | 14 | false/true/true | 16384 | CREATE UNIQUE INDEX devices_user_active_uidx ON public.devices USING btree (user_id) WHERE (status = 'active'::device_status) |
| public.employee_sensitive_profiles | employee_sensitive_profiles_pkey | 25 | true/true/true | 16384 | CREATE UNIQUE INDEX employee_sensitive_profiles_pkey ON public.employee_sensitive_profiles USING btree (user_id) |
| public.employment_contracts | employment_contracts_branch_eff_idx | 12 | false/false/true | 8192 | CREATE INDEX employment_contracts_branch_eff_idx ON public.employment_contracts USING btree (branch_id, effective_from DESC) |
| public.employment_contracts | employment_contracts_no_overlap | 40 | false/false/true | 8192 | CREATE INDEX employment_contracts_no_overlap ON public.employment_contracts USING gist (user_id, daterange(effective_from, COALESCE(effective_to, '9999-12-31'::date), '[]'::text)) |
| public.employment_contracts | employment_contracts_pkey | 3 | true/true/true | 8192 | CREATE UNIQUE INDEX employment_contracts_pkey ON public.employment_contracts USING btree (id) |
| public.employment_contracts | employment_contracts_user_eff_idx | 15 | false/false/true | 8192 | CREATE INDEX employment_contracts_user_eff_idx ON public.employment_contracts USING btree (user_id, effective_from DESC) |
| public.idempotency_keys | idempotency_keys_actor_idx | 73 | false/false/true | 8192 | CREATE INDEX idempotency_keys_actor_idx ON public.idempotency_keys USING btree (actor_id, created_at DESC) |
| public.idempotency_keys | idempotency_keys_expires_idx | 1 | false/false/true | 8192 | CREATE INDEX idempotency_keys_expires_idx ON public.idempotency_keys USING btree (expires_at) |
| public.idempotency_keys | idempotency_keys_pkey | 2 | true/true/true | 8192 | CREATE UNIQUE INDEX idempotency_keys_pkey ON public.idempotency_keys USING btree (key) |
| public.inventory_items | inventory_items_branch_active_idx | 245 | false/false/true | 16384 | CREATE INDEX inventory_items_branch_active_idx ON public.inventory_items USING btree (branch_id, is_active, name) |
| public.inventory_items | inventory_items_branch_id_name_key | 5 | false/true/true | 16384 | CREATE UNIQUE INDEX inventory_items_branch_id_name_key ON public.inventory_items USING btree (branch_id, name) |
| public.inventory_items | inventory_items_pkey | 659 | true/true/true | 16384 | CREATE UNIQUE INDEX inventory_items_pkey ON public.inventory_items USING btree (id) |
| public.invoices | invoices_branch_created_idx | 62 | false/false/true | 16384 | CREATE INDEX invoices_branch_created_idx ON public.invoices USING btree (branch_id, created_at DESC) |
| public.invoices | invoices_branch_status_issued_idx | 38 | false/false/true | 16384 | CREATE INDEX invoices_branch_status_issued_idx ON public.invoices USING btree (branch_id, status, issued_at DESC) |
| public.invoices | invoices_lookup_code_idx | 0 | false/false/true | 16384 | CREATE INDEX invoices_lookup_code_idx ON public.invoices USING btree (lookup_code) WHERE (lookup_code IS NOT NULL) |
| public.invoices | invoices_order_id_key | 49 | false/true/true | 16384 | CREATE UNIQUE INDEX invoices_order_id_key ON public.invoices USING btree (order_id) |
| public.invoices | invoices_pkey | 6 | true/true/true | 16384 | CREATE UNIQUE INDEX invoices_pkey ON public.invoices USING btree (id) |
| public.leave_requests | leave_requests_branch_status_idx | 86 | false/false/true | 16384 | CREATE INDEX leave_requests_branch_status_idx ON public.leave_requests USING btree (branch_id, status, start_at DESC) |
| public.leave_requests | leave_requests_pkey | 4 | true/true/true | 16384 | CREATE UNIQUE INDEX leave_requests_pkey ON public.leave_requests USING btree (id) |
| public.leave_requests | leave_requests_user_start_idx | 40 | false/false/true | 16384 | CREATE INDEX leave_requests_user_start_idx ON public.leave_requests USING btree (user_id, start_at DESC) |
| public.legal_params | legal_params_key_effective_from_key | 12 | false/true/true | 16384 | CREATE UNIQUE INDEX legal_params_key_effective_from_key ON public.legal_params USING btree (key, effective_from) |
| public.legal_params | legal_params_key_effective_idx | 44 | false/false/true | 16384 | CREATE INDEX legal_params_key_effective_idx ON public.legal_params USING btree (key, effective_from DESC) |
| public.legal_params | legal_params_pkey | 5 | true/true/true | 16384 | CREATE UNIQUE INDEX legal_params_pkey ON public.legal_params USING btree (id) |
| public.manager_action_requests | manager_action_requests_pkey | 0 | true/true/true | 16384 | CREATE UNIQUE INDEX manager_action_requests_pkey ON public.manager_action_requests USING btree (id) |
| public.manager_action_requests | manager_action_requests_status_idx | 0 | false/false/true | 16384 | CREATE INDEX manager_action_requests_status_idx ON public.manager_action_requests USING btree (status, created_at DESC) |
| public.menu_categories | menu_categories_branch_id_name_key | 6 | false/true/true | 16384 | CREATE UNIQUE INDEX menu_categories_branch_id_name_key ON public.menu_categories USING btree (branch_id, name) |
| public.menu_categories | menu_categories_branch_sort_idx | 157 | false/false/true | 16384 | CREATE INDEX menu_categories_branch_sort_idx ON public.menu_categories USING btree (branch_id, sort_order, name) |
| public.menu_categories | menu_categories_pkey | 366 | true/true/true | 16384 | CREATE UNIQUE INDEX menu_categories_pkey ON public.menu_categories USING btree (id) |
| public.menu_items | menu_items_branch_category_idx | 359 | false/false/true | 16384 | CREATE INDEX menu_items_branch_category_idx ON public.menu_items USING btree (branch_id, category_id, is_active) |
| public.menu_items | menu_items_pkey | 79188 | true/true/true | 16384 | CREATE UNIQUE INDEX menu_items_pkey ON public.menu_items USING btree (id) |
| public.order_items | order_items_order_idx | 78101 | false/false/true | 40960 | CREATE INDEX order_items_order_idx ON public.order_items USING btree (order_id) |
| public.order_items | order_items_pkey | 1 | true/true/true | 40960 | CREATE UNIQUE INDEX order_items_pkey ON public.order_items USING btree (id) |
| public.orders | orders_branch_open_idx | 91 | false/false/true | 49152 | CREATE INDEX orders_branch_open_idx ON public.orders USING btree (branch_id, created_at DESC) WHERE (status <> ALL (ARRAY['paid'::order_status, 'void'::order_status])) |
| public.orders | orders_branch_status_created_idx | 133 | false/false/true | 65536 | CREATE INDEX orders_branch_status_created_idx ON public.orders USING btree (branch_id, status, created_at DESC) |
| public.orders | orders_client_key_key | 425 | false/true/true | 40960 | CREATE UNIQUE INDEX orders_client_key_key ON public.orders USING btree (client_key) |
| public.orders | orders_pkey | 171406 | true/true/true | 40960 | CREATE UNIQUE INDEX orders_pkey ON public.orders USING btree (id) |
| public.payments | payments_branch_idempotency_key_uq | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX payments_branch_idempotency_key_uq ON public.payments USING btree (branch_id, idempotency_key) WHERE (idempotency_key IS NOT NULL) |
| public.payments | payments_branch_paid_idx | 0 | false/false/true | 16384 | CREATE INDEX payments_branch_paid_idx ON public.payments USING btree (branch_id, paid_at DESC) |
| public.payments | payments_branch_status_paid_idx | 114 | false/false/true | 16384 | CREATE INDEX payments_branch_status_paid_idx ON public.payments USING btree (branch_id, status, paid_at DESC) |
| public.payments | payments_order_idx | 249 | false/false/true | 16384 | CREATE INDEX payments_order_idx ON public.payments USING btree (order_id) |
| public.payments | payments_pkey | 2 | true/true/true | 16384 | CREATE UNIQUE INDEX payments_pkey ON public.payments USING btree (id) |
| public.payments | payments_shift_idx | 8 | false/false/true | 16384 | CREATE INDEX payments_shift_idx ON public.payments USING btree (cash_shift_id) WHERE (cash_shift_id IS NOT NULL) |
| public.payroll_periods | payroll_periods_branch_id_period_code_key | 98 | false/true/true | 16384 | CREATE UNIQUE INDEX payroll_periods_branch_id_period_code_key ON public.payroll_periods USING btree (branch_id, period_code) |
| public.payroll_periods | payroll_periods_branch_status_idx | 59 | false/false/true | 16384 | CREATE INDEX payroll_periods_branch_status_idx ON public.payroll_periods USING btree (branch_id, status, period_start DESC) |
| public.payroll_periods | payroll_periods_pkey | 81 | true/true/true | 16384 | CREATE UNIQUE INDEX payroll_periods_pkey ON public.payroll_periods USING btree (id) |
| public.payslip_lines | payslip_lines_payslip_idx | 5 | false/false/true | 16384 | CREATE INDEX payslip_lines_payslip_idx ON public.payslip_lines USING btree (payslip_id, sort_order) |
| public.payslip_lines | payslip_lines_period_user_idx | 34 | false/false/true | 16384 | CREATE INDEX payslip_lines_period_user_idx ON public.payslip_lines USING btree (period_id, user_id) |
| public.payslip_lines | payslip_lines_pkey | 6 | true/true/true | 16384 | CREATE UNIQUE INDEX payslip_lines_pkey ON public.payslip_lines USING btree (id) |
| public.payslips | payslips_period_id_user_id_key | 2 | false/true/true | 16384 | CREATE UNIQUE INDEX payslips_period_id_user_id_key ON public.payslips USING btree (period_id, user_id) |
| public.payslips | payslips_period_idx | 30 | false/false/true | 16384 | CREATE INDEX payslips_period_idx ON public.payslips USING btree (period_id) |
| public.payslips | payslips_pkey | 26 | true/true/true | 16384 | CREATE UNIQUE INDEX payslips_pkey ON public.payslips USING btree (id) |
| public.payslips | payslips_user_period_idx | 61 | false/false/true | 16384 | CREATE INDEX payslips_user_period_idx ON public.payslips USING btree (user_id, created_at DESC) |
| public.po_lines | po_lines_item_idx | 5 | false/false/true | 16384 | CREATE INDEX po_lines_item_idx ON public.po_lines USING btree (item_id) |
| public.po_lines | po_lines_pkey | 46 | true/true/true | 16384 | CREATE UNIQUE INDEX po_lines_pkey ON public.po_lines USING btree (id) |
| public.po_lines | po_lines_po_idx | 77 | false/false/true | 16384 | CREATE INDEX po_lines_po_idx ON public.po_lines USING btree (po_id) |
| public.profiles | profiles_approval_status_idx | 0 | false/false/true | 16384 | CREATE INDEX profiles_approval_status_idx ON public.profiles USING btree (approval_status) WHERE (deleted_at IS NULL) |
| public.profiles | profiles_branch_role_active_idx | 0 | false/false/true | 16384 | CREATE INDEX profiles_branch_role_active_idx ON public.profiles USING btree (branch_id, role, is_active) WHERE (deleted_at IS NULL) |
| public.profiles | profiles_created_by_created_at_idx | 0 | false/false/true | 16384 | CREATE INDEX profiles_created_by_created_at_idx ON public.profiles USING btree (created_by, created_at DESC) |
| public.profiles | profiles_deleted_at_idx | 0 | false/false/true | 16384 | CREATE INDEX profiles_deleted_at_idx ON public.profiles USING btree (deleted_at) WHERE (deleted_at IS NULL) |
| public.profiles | profiles_pkey | 2244 | true/true/true | 16384 | CREATE UNIQUE INDEX profiles_pkey ON public.profiles USING btree (id) |
| public.purchase_orders | purchase_orders_branch_status_idx | 168 | false/false/true | 16384 | CREATE INDEX purchase_orders_branch_status_idx ON public.purchase_orders USING btree (branch_id, status, created_at DESC) |
| public.purchase_orders | purchase_orders_pkey | 108 | true/true/true | 16384 | CREATE UNIQUE INDEX purchase_orders_pkey ON public.purchase_orders USING btree (id) |
| public.recipe_lines | recipe_lines_item_idx | 3 | false/false/true | 16384 | CREATE INDEX recipe_lines_item_idx ON public.recipe_lines USING btree (item_id) |
| public.recipe_lines | recipe_lines_pkey | 0 | true/true/true | 16384 | CREATE UNIQUE INDEX recipe_lines_pkey ON public.recipe_lines USING btree (id) |
| public.recipe_lines | recipe_lines_recipe_id_item_id_key | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX recipe_lines_recipe_id_item_id_key ON public.recipe_lines USING btree (recipe_id, item_id) |
| public.recipe_lines | recipe_lines_recipe_idx | 31 | false/false/true | 16384 | CREATE INDEX recipe_lines_recipe_idx ON public.recipe_lines USING btree (recipe_id) |
| public.recipes | recipes_branch_menu_idx | 59 | false/false/true | 16384 | CREATE INDEX recipes_branch_menu_idx ON public.recipes USING btree (branch_id, menu_item_id) |
| public.recipes | recipes_menu_item_id_key | 33 | false/true/true | 16384 | CREATE UNIQUE INDEX recipes_menu_item_id_key ON public.recipes USING btree (menu_item_id) |
| public.recipes | recipes_pkey | 55 | true/true/true | 16384 | CREATE UNIQUE INDEX recipes_pkey ON public.recipes USING btree (id) |
| public.report_refresh_log | report_refresh_log_branch_refreshed_idx | 7 | false/false/true | 16384 | CREATE INDEX report_refresh_log_branch_refreshed_idx ON public.report_refresh_log USING btree (branch_id, refreshed_at DESC) |
| public.report_refresh_log | report_refresh_log_pkey | 6 | true/true/true | 16384 | CREATE UNIQUE INDEX report_refresh_log_pkey ON public.report_refresh_log USING btree (id) |
| public.report_refresh_log | report_refresh_log_refreshed_at_idx | 0 | false/false/true | 16384 | CREATE INDEX report_refresh_log_refreshed_at_idx ON public.report_refresh_log USING btree (refreshed_at DESC) |
| public.shift_swaps | shift_swaps_branch_status_idx | 86 | false/false/true | 16384 | CREATE INDEX shift_swaps_branch_status_idx ON public.shift_swaps USING btree (branch_id, status, created_at DESC) |
| public.shift_swaps | shift_swaps_pkey | 2 | true/true/true | 16384 | CREATE UNIQUE INDEX shift_swaps_pkey ON public.shift_swaps USING btree (id) |
| public.shift_swaps | shift_swaps_requester_idx | 40 | false/false/true | 16384 | CREATE INDEX shift_swaps_requester_idx ON public.shift_swaps USING btree (requester_id, created_at DESC) |
| public.shift_swaps | shift_swaps_target_idx | 40 | false/false/true | 16384 | CREATE INDEX shift_swaps_target_idx ON public.shift_swaps USING btree (target_user_id, created_at DESC) |
| public.shift_templates | shift_templates_branch_active_idx | 73 | false/false/true | 16384 | CREATE INDEX shift_templates_branch_active_idx ON public.shift_templates USING btree (branch_id, is_active, start_time) |
| public.shift_templates | shift_templates_pkey | 2 | true/true/true | 16384 | CREATE UNIQUE INDEX shift_templates_pkey ON public.shift_templates USING btree (id) |
| public.shifts | shifts_branch_start_idx | 70 | false/false/true | 16384 | CREATE INDEX shifts_branch_start_idx ON public.shifts USING btree (branch_id, start_at) |
| public.shifts | shifts_branch_status_start_idx | 34 | false/false/true | 16384 | CREATE INDEX shifts_branch_status_start_idx ON public.shifts USING btree (branch_id, status, start_at) |
| public.shifts | shifts_no_overlap_per_user | 38 | false/false/true | 8192 | CREATE INDEX shifts_no_overlap_per_user ON public.shifts USING gist (user_id, tstzrange(start_at, end_at, '[)'::text)) WHERE (status <> 'cancelled'::shift_status) |
| public.shifts | shifts_pkey | 20 | true/true/true | 16384 | CREATE UNIQUE INDEX shifts_pkey ON public.shifts USING btree (id) |
| public.shifts | shifts_user_start_idx | 61 | false/false/true | 16384 | CREATE INDEX shifts_user_start_idx ON public.shifts USING btree (user_id, start_at) |
| public.stock_levels | stock_levels_branch_id_item_id_key | 51 | false/true/true | 16384 | CREATE UNIQUE INDEX stock_levels_branch_id_item_id_key ON public.stock_levels USING btree (branch_id, item_id) |
| public.stock_levels | stock_levels_pkey | 34 | true/true/true | 16384 | CREATE UNIQUE INDEX stock_levels_pkey ON public.stock_levels USING btree (id) |
| public.stock_movements | stock_movements_branch_item_created_idx | 8 | false/false/true | 16384 | CREATE INDEX stock_movements_branch_item_created_idx ON public.stock_movements USING btree (branch_id, item_id, created_at DESC) |
| public.stock_movements | stock_movements_branch_type_created_idx | 170 | false/false/true | 16384 | CREATE INDEX stock_movements_branch_type_created_idx ON public.stock_movements USING btree (branch_id, movement_type, created_at DESC) |
| public.stock_movements | stock_movements_pkey | 5 | true/true/true | 16384 | CREATE UNIQUE INDEX stock_movements_pkey ON public.stock_movements USING btree (id) |
| public.stock_movements | stock_movements_ref_idx | 0 | false/false/true | 16384 | CREATE INDEX stock_movements_ref_idx ON public.stock_movements USING btree (ref_type, ref_id) WHERE (ref_id IS NOT NULL) |
| public.stock_shortages | stock_shortages_branch_status_idx | 0 | false/false/true | 16384 | CREATE INDEX stock_shortages_branch_status_idx ON public.stock_shortages USING btree (branch_id, status, created_at DESC) |
| public.stock_shortages | stock_shortages_item_idx | 383 | false/false/true | 16384 | CREATE INDEX stock_shortages_item_idx ON public.stock_shortages USING btree (branch_id, item_id, created_at DESC) |
| public.stock_shortages | stock_shortages_pkey | 11 | true/true/true | 16384 | CREATE UNIQUE INDEX stock_shortages_pkey ON public.stock_shortages USING btree (id) |
| public.stock_shortages | stock_shortages_ref_idx | 6 | false/false/true | 16384 | CREATE INDEX stock_shortages_ref_idx ON public.stock_shortages USING btree (ref_type, ref_id) |
| public.stocktake_lines | stocktake_lines_item_idx | 2 | false/false/true | 16384 | CREATE INDEX stocktake_lines_item_idx ON public.stocktake_lines USING btree (item_id) |
| public.stocktake_lines | stocktake_lines_pkey | 4 | true/true/true | 16384 | CREATE UNIQUE INDEX stocktake_lines_pkey ON public.stocktake_lines USING btree (id) |
| public.stocktake_lines | stocktake_lines_st_idx | 5 | false/false/true | 16384 | CREATE INDEX stocktake_lines_st_idx ON public.stocktake_lines USING btree (stocktake_id) |
| public.stocktake_lines | stocktake_lines_stocktake_id_item_id_key | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX stocktake_lines_stocktake_id_item_id_key ON public.stocktake_lines USING btree (stocktake_id, item_id) |
| public.stocktakes | stocktakes_branch_approved_idx | 31 | false/false/true | 16384 | CREATE INDEX stocktakes_branch_approved_idx ON public.stocktakes USING btree (branch_id, approved_at DESC) WHERE (status = 'approved'::stocktake_status) |
| public.stocktakes | stocktakes_branch_status_idx | 165 | false/false/true | 16384 | CREATE INDEX stocktakes_branch_status_idx ON public.stocktakes USING btree (branch_id, status, created_at DESC) |
| public.stocktakes | stocktakes_pkey | 13 | true/true/true | 16384 | CREATE UNIQUE INDEX stocktakes_pkey ON public.stocktakes USING btree (id) |
| public.suppliers | suppliers_branch_active_idx | 170 | false/false/true | 16384 | CREATE INDEX suppliers_branch_active_idx ON public.suppliers USING btree (branch_id, is_active, name) |
| public.suppliers | suppliers_branch_id_name_key | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX suppliers_branch_id_name_key ON public.suppliers USING btree (branch_id, name) |
| public.suppliers | suppliers_pkey | 44 | true/true/true | 16384 | CREATE UNIQUE INDEX suppliers_pkey ON public.suppliers USING btree (id) |
| public.unit_conversions | unit_conversions_branch_item_idx | 141 | false/false/true | 16384 | CREATE INDEX unit_conversions_branch_item_idx ON public.unit_conversions USING btree (branch_id, item_id) |
| public.unit_conversions | unit_conversions_item_id_unit_name_key | 5 | false/true/true | 16384 | CREATE UNIQUE INDEX unit_conversions_item_id_unit_name_key ON public.unit_conversions USING btree (item_id, unit_name) |
| public.unit_conversions | unit_conversions_pkey | 1 | true/true/true | 16384 | CREATE UNIQUE INDEX unit_conversions_pkey ON public.unit_conversions USING btree (id) |
| public.user_invites | user_invites_inviter_sent_idx | 14 | false/false/true | 16384 | CREATE INDEX user_invites_inviter_sent_idx ON public.user_invites USING btree (invited_by, sent_at DESC) |
| public.user_invites | user_invites_pkey | 1 | true/true/true | 16384 | CREATE UNIQUE INDEX user_invites_pkey ON public.user_invites USING btree (id) |
| public.user_invites | user_invites_user_idx | 21 | false/false/true | 16384 | CREATE INDEX user_invites_user_idx ON public.user_invites USING btree (user_id, created_at DESC) |
| reporting.mv_attendance_summary_daily | mv_attendance_summary_daily_date_branch_idx | 217 | false/false/true | 8192 | CREATE INDEX mv_attendance_summary_daily_date_branch_idx ON reporting.mv_attendance_summary_daily USING btree (work_date, branch_id) |
| reporting.mv_attendance_summary_daily | mv_attendance_summary_daily_uidx | 164 | false/true/true | 8192 | CREATE UNIQUE INDEX mv_attendance_summary_daily_uidx ON reporting.mv_attendance_summary_daily USING btree (branch_id, work_date) |
| reporting.mv_cogs_margin_daily | mv_cogs_margin_daily_date_branch_idx | 0 | false/false/true | 16384 | CREATE INDEX mv_cogs_margin_daily_date_branch_idx ON reporting.mv_cogs_margin_daily USING btree (report_date, branch_id) |
| reporting.mv_cogs_margin_daily | mv_cogs_margin_daily_uidx | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX mv_cogs_margin_daily_uidx ON reporting.mv_cogs_margin_daily USING btree (branch_id, report_date) |
| reporting.mv_inventory_variance_daily | mv_inventory_variance_daily_date_branch_idx | 268 | false/false/true | 8192 | CREATE INDEX mv_inventory_variance_daily_date_branch_idx ON reporting.mv_inventory_variance_daily USING btree (report_date, branch_id) |
| reporting.mv_inventory_variance_daily | mv_inventory_variance_daily_uidx | 182 | false/true/true | 8192 | CREATE UNIQUE INDEX mv_inventory_variance_daily_uidx ON reporting.mv_inventory_variance_daily USING btree (branch_id, report_date) |
| reporting.mv_invoice_reconciliation_daily | mv_invoice_reconciliation_daily_date_branch_idx | 0 | false/false/true | 16384 | CREATE INDEX mv_invoice_reconciliation_daily_date_branch_idx ON reporting.mv_invoice_reconciliation_daily USING btree (report_date, branch_id) |
| reporting.mv_invoice_reconciliation_daily | mv_invoice_reconciliation_daily_uidx | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX mv_invoice_reconciliation_daily_uidx ON reporting.mv_invoice_reconciliation_daily USING btree (branch_id, report_date) |
| reporting.mv_labor_cost_monthly | mv_labor_cost_monthly_code_branch_idx | 0 | false/false/true | 8192 | CREATE INDEX mv_labor_cost_monthly_code_branch_idx ON reporting.mv_labor_cost_monthly USING btree (period_code, branch_id) |
| reporting.mv_labor_cost_monthly | mv_labor_cost_monthly_uidx | 218 | false/true/true | 8192 | CREATE UNIQUE INDEX mv_labor_cost_monthly_uidx ON reporting.mv_labor_cost_monthly USING btree (branch_id, period_id) |
| reporting.mv_revenue_by_category | mv_revenue_by_category_date_branch_idx | 0 | false/false/true | 16384 | CREATE INDEX mv_revenue_by_category_date_branch_idx ON reporting.mv_revenue_by_category USING btree (report_date, branch_id) |
| reporting.mv_revenue_by_category | mv_revenue_by_category_uidx | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX mv_revenue_by_category_uidx ON reporting.mv_revenue_by_category USING btree (branch_id, report_date, category_name) |
| reporting.mv_revenue_daily | mv_revenue_daily_date_branch_idx | 0 | false/false/true | 16384 | CREATE INDEX mv_revenue_daily_date_branch_idx ON reporting.mv_revenue_daily USING btree (report_date, branch_id) |
| reporting.mv_revenue_daily | mv_revenue_daily_uidx | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX mv_revenue_daily_uidx ON reporting.mv_revenue_daily USING btree (branch_id, report_date, method) |
| reporting.mv_revenue_hourly | mv_revenue_hourly_date_branch_idx | 0 | false/false/true | 16384 | CREATE INDEX mv_revenue_hourly_date_branch_idx ON reporting.mv_revenue_hourly USING btree (report_date, branch_id) |
| reporting.mv_revenue_hourly | mv_revenue_hourly_uidx | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX mv_revenue_hourly_uidx ON reporting.mv_revenue_hourly USING btree (branch_id, report_date, report_hour) |
| reporting.mv_top_items | mv_top_items_date_branch_rev_idx | 0 | false/false/true | 16384 | CREATE INDEX mv_top_items_date_branch_rev_idx ON reporting.mv_top_items USING btree (report_date, branch_id, revenue_vnd DESC) |
| reporting.mv_top_items | mv_top_items_uidx | 0 | false/true/true | 16384 | CREATE UNIQUE INDEX mv_top_items_uidx ON reporting.mv_top_items USING btree (branch_id, report_date, menu_item_id) |

## Phụ lục C. FK / định nghĩa materialized view

| FK | Nguồn | Đích | Definition |
|---|---|---|---|
| advances_branch_id_fkey | advances | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT |
| advances_created_by_fkey | advances | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| advances_period_id_fkey | advances | payroll_periods | FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE RESTRICT |
| advances_user_id_fkey | advances | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT |
| alerts_branch_id_fkey | alerts | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| alerts_resolved_by_fkey | alerts | profiles | FOREIGN KEY (resolved_by) REFERENCES profiles(id) |
| alerts_user_id_fkey | alerts | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) |
| app_settings_updated_by_fkey | app_settings | profiles | FOREIGN KEY (updated_by) REFERENCES profiles(id) |
| attendance_corrections_attendance_day_id_fkey | attendance_corrections | attendance_days | FOREIGN KEY (attendance_day_id) REFERENCES attendance_days(id) |
| attendance_corrections_branch_id_fkey | attendance_corrections | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| attendance_corrections_punch_id_fkey | attendance_corrections | attendance_punches | FOREIGN KEY (punch_id) REFERENCES attendance_punches(id) |
| attendance_corrections_reviewed_by_fkey | attendance_corrections | profiles | FOREIGN KEY (reviewed_by) REFERENCES profiles(id) |
| attendance_corrections_user_id_fkey | attendance_corrections | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) |
| attendance_days_branch_id_fkey | attendance_days | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| attendance_days_user_id_fkey | attendance_days | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) |
| attendance_punches_branch_id_fkey | attendance_punches | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| attendance_punches_device_row_id_fkey | attendance_punches | devices | FOREIGN KEY (device_row_id) REFERENCES devices(id) |
| attendance_punches_user_id_fkey | attendance_punches | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) |
| availability_branch_id_fkey | availability | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| availability_user_id_fkey | availability | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE |
| batches_branch_id_fkey | batches | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| batches_item_id_fkey | batches | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) |
| batches_po_id_fkey | batches | purchase_orders | FOREIGN KEY (po_id) REFERENCES purchase_orders(id) |
| cash_shifts_approved_by_fkey | cash_shifts | profiles | FOREIGN KEY (approved_by) REFERENCES profiles(id) |
| cash_shifts_branch_id_fkey | cash_shifts | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| cash_shifts_closed_by_fkey | cash_shifts | profiles | FOREIGN KEY (closed_by) REFERENCES profiles(id) |
| cash_shifts_opened_by_fkey | cash_shifts | profiles | FOREIGN KEY (opened_by) REFERENCES profiles(id) |
| consents_user_id_fkey | consents | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE |
| data_requests_handled_by_fkey | data_requests | profiles | FOREIGN KEY (handled_by) REFERENCES profiles(id) |
| data_requests_user_id_fkey | data_requests | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE |
| data_retention_runs_ran_by_fkey | data_retention_runs | profiles | FOREIGN KEY (ran_by) REFERENCES profiles(id) |
| deductions_branch_id_fkey | deductions | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT |
| deductions_created_by_fkey | deductions | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| deductions_period_id_fkey | deductions | payroll_periods | FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE RESTRICT |
| deductions_reference_period_id_fkey | deductions | payroll_periods | FOREIGN KEY (reference_period_id) REFERENCES payroll_periods(id) ON DELETE RESTRICT |
| deductions_user_id_fkey | deductions | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT |
| devices_approved_by_fkey | devices | profiles | FOREIGN KEY (approved_by) REFERENCES profiles(id) |
| devices_branch_id_fkey | devices | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| devices_user_id_fkey | devices | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE |
| employee_sensitive_profiles_user_id_fkey | employee_sensitive_profiles | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE |
| employment_contracts_branch_id_fkey | employment_contracts | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT |
| employment_contracts_created_by_fkey | employment_contracts | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| employment_contracts_user_id_fkey | employment_contracts | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT |
| idempotency_keys_actor_id_fkey | idempotency_keys | profiles | FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL |
| inventory_items_branch_id_fkey | inventory_items | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| invoices_branch_id_fkey | invoices | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| invoices_issued_by_fkey | invoices | profiles | FOREIGN KEY (issued_by) REFERENCES profiles(id) |
| invoices_order_id_fkey | invoices | orders | FOREIGN KEY (order_id) REFERENCES orders(id) |
| leave_requests_branch_id_fkey | leave_requests | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| leave_requests_reviewed_by_fkey | leave_requests | profiles | FOREIGN KEY (reviewed_by) REFERENCES profiles(id) |
| leave_requests_user_id_fkey | leave_requests | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE |
| manager_action_requests_branch_id_fkey | manager_action_requests | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE |
| manager_action_requests_requested_by_fkey | manager_action_requests | profiles | FOREIGN KEY (requested_by) REFERENCES profiles(id) |
| manager_action_requests_resolved_by_fkey | manager_action_requests | profiles | FOREIGN KEY (resolved_by) REFERENCES profiles(id) |
| manager_action_requests_target_user_id_fkey | manager_action_requests | profiles | FOREIGN KEY (target_user_id) REFERENCES profiles(id) ON DELETE CASCADE |
| menu_categories_branch_id_fkey | menu_categories | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| menu_items_branch_id_fkey | menu_items | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| menu_items_category_id_fkey | menu_items | menu_categories | FOREIGN KEY (category_id) REFERENCES menu_categories(id) ON DELETE SET NULL |
| order_items_menu_item_id_fkey | order_items | menu_items | FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) |
| order_items_order_id_fkey | order_items | orders | FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE |
| orders_branch_id_fkey | orders | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| orders_created_by_fkey | orders | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| orders_voided_by_fkey | orders | profiles | FOREIGN KEY (voided_by) REFERENCES profiles(id) |
| payments_branch_id_fkey | payments | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| payments_cash_shift_id_fkey | payments | cash_shifts | FOREIGN KEY (cash_shift_id) REFERENCES cash_shifts(id) |
| payments_order_id_fkey | payments | orders | FOREIGN KEY (order_id) REFERENCES orders(id) |
| payments_paid_by_fkey | payments | profiles | FOREIGN KEY (paid_by) REFERENCES profiles(id) |
| payments_refunded_by_fkey | payments | profiles | FOREIGN KEY (refunded_by) REFERENCES profiles(id) |
| payroll_periods_approved_by_fkey | payroll_periods | profiles | FOREIGN KEY (approved_by) REFERENCES profiles(id) |
| payroll_periods_branch_id_fkey | payroll_periods | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT |
| payroll_periods_created_by_fkey | payroll_periods | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| payroll_periods_locked_by_fkey | payroll_periods | profiles | FOREIGN KEY (locked_by) REFERENCES profiles(id) |
| payroll_periods_reviewed_by_fkey | payroll_periods | profiles | FOREIGN KEY (reviewed_by) REFERENCES profiles(id) |
| payslip_lines_payslip_id_fkey | payslip_lines | payslips | FOREIGN KEY (payslip_id) REFERENCES payslips(id) ON DELETE CASCADE |
| payslip_lines_period_id_fkey | payslip_lines | payroll_periods | FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE RESTRICT |
| payslip_lines_user_id_fkey | payslip_lines | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT |
| payslips_branch_id_fkey | payslips | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT |
| payslips_contract_id_fkey | payslips | employment_contracts | FOREIGN KEY (contract_id) REFERENCES employment_contracts(id) ON DELETE RESTRICT |
| payslips_period_id_fkey | payslips | payroll_periods | FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE RESTRICT |
| payslips_user_id_fkey | payslips | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE RESTRICT |
| po_lines_item_id_fkey | po_lines | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) |
| po_lines_po_id_fkey | po_lines | purchase_orders | FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE |
| profiles_approved_by_fkey | profiles | profiles | FOREIGN KEY (approved_by) REFERENCES profiles(id) |
| profiles_branch_id_fkey | profiles | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| profiles_created_by_fkey | profiles | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| profiles_id_fkey | profiles | auth.users | FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE |
| purchase_orders_branch_id_fkey | purchase_orders | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| purchase_orders_created_by_fkey | purchase_orders | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| purchase_orders_supplier_id_fkey | purchase_orders | suppliers | FOREIGN KEY (supplier_id) REFERENCES suppliers(id) |
| recipe_lines_item_id_fkey | recipe_lines | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) |
| recipe_lines_recipe_id_fkey | recipe_lines | recipes | FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE |
| recipes_branch_id_fkey | recipes | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| recipes_menu_item_id_fkey | recipes | menu_items | FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE |
| report_refresh_log_branch_id_fkey | report_refresh_log | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| report_refresh_log_triggered_by_fkey | report_refresh_log | profiles | FOREIGN KEY (triggered_by) REFERENCES profiles(id) |
| shift_swaps_branch_id_fkey | shift_swaps | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| shift_swaps_requester_id_fkey | shift_swaps | profiles | FOREIGN KEY (requester_id) REFERENCES profiles(id) |
| shift_swaps_requester_shift_id_fkey | shift_swaps | shifts | FOREIGN KEY (requester_shift_id) REFERENCES shifts(id) |
| shift_swaps_reviewed_by_fkey | shift_swaps | profiles | FOREIGN KEY (reviewed_by) REFERENCES profiles(id) |
| shift_swaps_target_shift_id_fkey | shift_swaps | shifts | FOREIGN KEY (target_shift_id) REFERENCES shifts(id) |
| shift_swaps_target_user_id_fkey | shift_swaps | profiles | FOREIGN KEY (target_user_id) REFERENCES profiles(id) |
| shift_templates_branch_id_fkey | shift_templates | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| shifts_branch_id_fkey | shifts | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| shifts_created_by_fkey | shifts | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| shifts_published_by_fkey | shifts | profiles | FOREIGN KEY (published_by) REFERENCES profiles(id) |
| shifts_template_id_fkey | shifts | shift_templates | FOREIGN KEY (template_id) REFERENCES shift_templates(id) ON DELETE SET NULL |
| shifts_user_id_fkey | shifts | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) |
| stock_levels_branch_id_fkey | stock_levels | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| stock_levels_item_id_fkey | stock_levels | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) |
| stock_movements_batch_id_fkey | stock_movements | batches | FOREIGN KEY (batch_id) REFERENCES batches(id) |
| stock_movements_branch_id_fkey | stock_movements | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| stock_movements_created_by_fkey | stock_movements | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| stock_movements_item_id_fkey | stock_movements | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) |
| stock_shortages_branch_id_fkey | stock_shortages | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| stock_shortages_created_by_fkey | stock_shortages | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| stock_shortages_item_id_fkey | stock_shortages | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) |
| stock_shortages_resolved_by_fkey | stock_shortages | profiles | FOREIGN KEY (resolved_by) REFERENCES profiles(id) |
| stocktake_lines_item_id_fkey | stocktake_lines | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) |
| stocktake_lines_stocktake_id_fkey | stocktake_lines | stocktakes | FOREIGN KEY (stocktake_id) REFERENCES stocktakes(id) ON DELETE CASCADE |
| stocktakes_approved_by_fkey | stocktakes | profiles | FOREIGN KEY (approved_by) REFERENCES profiles(id) |
| stocktakes_branch_id_fkey | stocktakes | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| stocktakes_created_by_fkey | stocktakes | profiles | FOREIGN KEY (created_by) REFERENCES profiles(id) |
| suppliers_branch_id_fkey | suppliers | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| unit_conversions_branch_id_fkey | unit_conversions | branches | FOREIGN KEY (branch_id) REFERENCES branches(id) |
| unit_conversions_item_id_fkey | unit_conversions | inventory_items | FOREIGN KEY (item_id) REFERENCES inventory_items(id) ON DELETE CASCADE |
| user_invites_invited_by_fkey | user_invites | profiles | FOREIGN KEY (invited_by) REFERENCES profiles(id) |
| user_invites_user_id_fkey | user_invites | profiles | FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE |

### reporting.mv_revenue_by_category

```sql
WITH paid_orders AS (
         SELECT p.order_id,
            p.branch_id,
            ((min(p.paid_at) AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date
           FROM (payments p
             JOIN orders o ON (((o.id = p.order_id) AND (o.status = 'paid'::order_status))))
          WHERE (p.status = 'completed'::payment_status)
          GROUP BY p.order_id, p.branch_id
        )
 SELECT po.branch_id,
    po.report_date,
    COALESCE(mc.name, NULLIF(btrim(mi.category), ''::text), 'Chưa phân loại'::text) AS category_name,
    (COALESCE(sum(oi.qty), (0)::bigint))::integer AS items_sold,
    (COALESCE(sum(((oi.qty)::bigint * (oi.unit_price_vnd)::bigint)), (0)::numeric))::bigint AS revenue_vnd
   FROM (((paid_orders po
     JOIN order_items oi ON ((oi.order_id = po.order_id)))
     JOIN menu_items mi ON ((mi.id = oi.menu_item_id)))
     LEFT JOIN menu_categories mc ON ((mc.id = mi.category_id)))
  GROUP BY po.branch_id, po.report_date, COALESCE(mc.name, NULLIF(btrim(mi.category), ''::text), 'Chưa phân loại'::text);
```

### reporting.mv_top_items

```sql
WITH paid_orders AS (
         SELECT p.order_id,
            p.branch_id,
            ((min(p.paid_at) AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date
           FROM (payments p
             JOIN orders o ON (((o.id = p.order_id) AND (o.status = 'paid'::order_status))))
          WHERE (p.status = 'completed'::payment_status)
          GROUP BY p.order_id, p.branch_id
        )
 SELECT po.branch_id,
    po.report_date,
    mi.id AS menu_item_id,
    mi.name AS menu_item_name,
    COALESCE(mc.name, NULLIF(btrim(mi.category), ''::text), 'Chưa phân loại'::text) AS category_name,
    (COALESCE(sum(oi.qty), (0)::bigint))::integer AS qty_sold,
    (COALESCE(sum(((oi.qty)::bigint * (oi.unit_price_vnd)::bigint)), (0)::numeric))::bigint AS revenue_vnd
   FROM (((paid_orders po
     JOIN order_items oi ON ((oi.order_id = po.order_id)))
     JOIN menu_items mi ON ((mi.id = oi.menu_item_id)))
     LEFT JOIN menu_categories mc ON ((mc.id = mi.category_id)))
  GROUP BY po.branch_id, po.report_date, mi.id, mi.name, COALESCE(mc.name, NULLIF(btrim(mi.category), ''::text), 'Chưa phân loại'::text);
```

### reporting.mv_cogs_margin_daily

```sql
WITH rev AS (
         SELECT p.branch_id,
            ((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
            COALESCE(sum(p.amount_vnd), (0)::bigint) AS revenue_vnd
           FROM (payments p
             JOIN orders o ON (((o.id = p.order_id) AND (o.status = 'paid'::order_status))))
          WHERE (p.status = 'completed'::payment_status)
          GROUP BY p.branch_id, (((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date)
        ), cogs AS (
         SELECT sm.branch_id,
            ((sm.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
            GREATEST((0)::bigint, (COALESCE(sum(
                CASE
                    WHEN (sm.movement_type = 'out_sale'::stock_movement_type) THEN (sm.total_cost_vnd)::bigint
                    WHEN (sm.movement_type = 'in_void'::stock_movement_type) THEN (- (sm.total_cost_vnd)::bigint)
                    ELSE (0)::bigint
                END), ((0)::bigint)::numeric))::bigint) AS cogs_vnd
           FROM stock_movements sm
          WHERE (sm.movement_type = ANY (ARRAY['out_sale'::stock_movement_type, 'in_void'::stock_movement_type]))
          GROUP BY sm.branch_id, (((sm.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date)
        ), combined AS (
         SELECT COALESCE(rev.branch_id, cogs.branch_id) AS branch_id,
            COALESCE(rev.report_date, cogs.report_date) AS report_date,
            COALESCE(rev.revenue_vnd, (0)::bigint) AS revenue_vnd,
            COALESCE(cogs.cogs_vnd, (0)::bigint) AS cogs_vnd
           FROM (rev
             FULL JOIN cogs ON (((rev.branch_id = cogs.branch_id) AND (rev.report_date = cogs.report_date))))
        )
 SELECT branch_id,
    report_date,
    revenue_vnd,
    cogs_vnd,
    (revenue_vnd - cogs_vnd) AS gross_profit_vnd,
        CASE
            WHEN (revenue_vnd > 0) THEN (round(((((revenue_vnd - cogs_vnd))::numeric * (10000)::numeric) / (revenue_vnd)::numeric)))::integer
            ELSE 0
        END AS gross_margin_bps
   FROM combined;
```

### reporting.mv_labor_cost_monthly

```sql
WITH labor AS (
         SELECT pp.id AS period_id,
            pp.branch_id,
            pp.period_code,
            pp.period_start,
            pp.period_end,
            pp.status AS period_status,
            (count(ps.id))::integer AS employee_count,
            (COALESCE(sum((ps.gross_vnd + ps.insurance_employer_vnd)), (0)::numeric))::bigint AS labor_cost_vnd
           FROM (payroll_periods pp
             LEFT JOIN payslips ps ON ((ps.period_id = pp.id)))
          WHERE (pp.status = ANY (ARRAY['approved'::payroll_status, 'locked'::payroll_status]))
          GROUP BY pp.id, pp.branch_id, pp.period_code, pp.period_start, pp.period_end, pp.status
        ), period_rev AS (
         SELECT l_1.period_id,
            COALESCE(sum(p.amount_vnd), (0)::bigint) AS revenue_vnd
           FROM ((labor l_1
             LEFT JOIN payments p ON (((p.branch_id = l_1.branch_id) AND (p.status = 'completed'::payment_status) AND ((((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date >= l_1.period_start) AND (((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date <= l_1.period_end)))))
             LEFT JOIN orders o ON (((o.id = p.order_id) AND (o.status = 'paid'::order_status))))
          WHERE ((p.id IS NULL) OR (o.id IS NOT NULL))
          GROUP BY l_1.period_id
        )
 SELECT l.period_id,
    l.branch_id,
    l.period_code,
    l.period_start,
    l.period_end,
    l.period_status,
    l.employee_count,
    l.labor_cost_vnd,
    COALESCE(pr.revenue_vnd, (0)::bigint) AS revenue_vnd,
        CASE
            WHEN (COALESCE(pr.revenue_vnd, (0)::bigint) > 0) THEN (round((((l.labor_cost_vnd)::numeric * (10000)::numeric) / (pr.revenue_vnd)::numeric)))::integer
            ELSE 0
        END AS labor_cost_bps
   FROM (labor l
     LEFT JOIN period_rev pr ON ((pr.period_id = l.period_id)));
```

### reporting.mv_inventory_variance_daily

```sql
WITH st AS (
         SELECT s.branch_id,
            ((COALESCE(s.approved_at, s.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
            (count(DISTINCT s.id))::integer AS stocktake_count,
            (COALESCE(sum(sl.variance_value_vnd), (0)::numeric))::bigint AS net_variance_vnd,
            (COALESCE(sum(abs(sl.variance_value_vnd)), (0)::numeric))::bigint AS abs_variance_vnd
           FROM (stocktakes s
             JOIN stocktake_lines sl ON ((sl.stocktake_id = s.id)))
          WHERE (s.status = 'approved'::stocktake_status)
          GROUP BY s.branch_id, (((COALESCE(s.approved_at, s.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date)
        ), wst AS (
         SELECT sm.branch_id,
            ((sm.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
            COALESCE(sum(sm.total_cost_vnd), (0)::bigint) AS waste_cost_vnd
           FROM stock_movements sm
          WHERE (sm.movement_type = 'waste'::stock_movement_type)
          GROUP BY sm.branch_id, (((sm.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date)
        )
 SELECT COALESCE(st.branch_id, wst.branch_id) AS branch_id,
    COALESCE(st.report_date, wst.report_date) AS report_date,
    COALESCE(st.stocktake_count, 0) AS stocktake_count,
    COALESCE(st.net_variance_vnd, (0)::bigint) AS net_variance_vnd,
    COALESCE(st.abs_variance_vnd, (0)::bigint) AS abs_variance_vnd,
    COALESCE(wst.waste_cost_vnd, (0)::bigint) AS waste_cost_vnd
   FROM (st
     FULL JOIN wst ON (((st.branch_id = wst.branch_id) AND (st.report_date = wst.report_date))));
```

### reporting.mv_attendance_summary_daily

```sql
SELECT branch_id,
    work_date,
    (count(DISTINCT user_id))::integer AS staff_count,
    (COALESCE(sum(worked_minutes), (0)::bigint))::integer AS total_worked_minutes,
    (COALESCE(sum(ot_minutes), (0)::bigint))::integer AS total_ot_minutes,
    (COALESCE(sum(night_minutes), (0)::bigint))::integer AS total_night_minutes,
    (count(*) FILTER (WHERE (late_minutes > 0)))::integer AS late_count,
    (COALESCE(sum(late_minutes), (0)::bigint))::integer AS total_late_minutes,
    (count(*) FILTER (WHERE (early_leave_minutes > 0)))::integer AS early_leave_count,
    (count(*) FILTER (WHERE missing_punch_out))::integer AS missing_punch_out_count
   FROM attendance_days ad
  GROUP BY branch_id, work_date;
```

### reporting.mv_revenue_hourly

```sql
SELECT p.branch_id,
    ((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
    (EXTRACT(hour FROM (p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::smallint AS report_hour,
    (count(DISTINCT p.order_id))::integer AS order_count,
    COALESCE(sum(p.amount_vnd), (0)::bigint) AS revenue_vnd
   FROM (payments p
     JOIN orders o ON (((o.id = p.order_id) AND (o.status = 'paid'::order_status))))
  WHERE (p.status = 'completed'::payment_status)
  GROUP BY p.branch_id, (((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date), ((EXTRACT(hour FROM (p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))::smallint);
```

### reporting.mv_revenue_daily

```sql
SELECT p.branch_id,
    ((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
    p.method,
    (count(DISTINCT p.order_id))::integer AS order_count,
    (count(*))::integer AS payment_count,
    COALESCE(sum(p.amount_vnd), (0)::bigint) AS revenue_vnd
   FROM (payments p
     JOIN orders o ON (((o.id = p.order_id) AND (o.status = 'paid'::order_status))))
  WHERE (p.status = 'completed'::payment_status)
  GROUP BY p.branch_id, (((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date), p.method;
```

### reporting.mv_invoice_reconciliation_daily

```sql
WITH pay AS (
         SELECT p.branch_id,
            ((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
            (count(*))::integer AS payment_count,
            COALESCE(sum(p.amount_vnd), (0)::bigint) AS payment_total_vnd
           FROM payments p
          WHERE (p.status = 'completed'::payment_status)
          GROUP BY p.branch_id, (((p.paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date)
        ), inv AS (
         SELECT i.branch_id,
            ((COALESCE(i.issued_at, i.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date AS report_date,
            (count(*))::integer AS invoice_count,
            COALESCE(sum(i.total_vnd), (0)::bigint) AS invoice_total_vnd
           FROM invoices i
          WHERE (i.status = 'issued'::invoice_status)
          GROUP BY i.branch_id, (((COALESCE(i.issued_at, i.created_at) AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date)
        )
 SELECT COALESCE(pay.branch_id, inv.branch_id) AS branch_id,
    COALESCE(pay.report_date, inv.report_date) AS report_date,
    COALESCE(pay.payment_count, 0) AS payment_count,
    COALESCE(pay.payment_total_vnd, (0)::bigint) AS payment_total_vnd,
    COALESCE(inv.invoice_count, 0) AS invoice_count,
    COALESCE(inv.invoice_total_vnd, (0)::bigint) AS invoice_total_vnd,
    (COALESCE(pay.payment_total_vnd, (0)::bigint) - COALESCE(inv.invoice_total_vnd, (0)::bigint)) AS diff_vnd
   FROM (pay
     FULL JOIN inv ON (((pay.branch_id = inv.branch_id) AND (pay.report_date = inv.report_date))));
```
