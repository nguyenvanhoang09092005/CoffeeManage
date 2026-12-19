# Kiểm kê màn hình Quản trị (ADMIN_AUDIT — Bản gộp G0–G7)

Ngày cập nhật: 2026-12-19 (sau hoàn tất Phase `ADMIN-COMPLETE` bản gộp G0–G7)

| Màn | Route | Trạng thái | Chi tiết triển khai |
|---|---|---|---|
| Tổng quan | `/admin/overview` | Hoàn chỉnh (`ReportsDashboardPage`) | Nối `/reports/summary`, KPI theo ngày/chi nhánh, biểu đồ, cảnh báo thiếu kho/food cost. |
| Nhân sự | `/admin/users`, `/manager/users` | Hoàn chỉnh (`AdminUsersPage` + `EmployeeDetailPanel` + `BulkImportPanel`) | Ma trận quyền G1 tập trung (Admin không giới hạn vai trò/chi nhánh, không cần nhập lại mật khẩu khi nâng admin; Manager chỉ tạo `staff` chi nhánh mình, trạng thái Chờ Admin duyệt, hạn mức 10/ngày & 30/tháng, không nhập/xem CCCD/lương). Đủ vòng đời (Sửa, Tạm dừng có hạn, Khóa/Mở, Reset MK, Force logout, Reset MFA, Nghỉ việc, Xóa mềm/vĩnh viễn, Duyệt/Từ chối, Đề nghị khóa/nghỉ việc, Gửi lại lời mời, Nhập CSV admin ≤2.000 / manager ≤20, Xuất CSV có audit, Dashboard nhân sự G6.9, Mẫu quyền `cashier`/`barista`/`shift_lead`, Phiếu hướng dẫn đăng nhập có QR). |
| Chi nhánh | `/admin/branches` | Hoàn chỉnh (`AdminBranchesPage`) | CRUD đầy đủ (tên, địa chỉ, vùng lương I–IV, lat/lng, geofence + nút lấy vị trí hiện tại, giờ mở cửa, trạng thái), chặn xóa khi còn dữ liệu (409 + trigger DB), có audit & test. |
| Cài đặt hệ thống | `/admin/settings` | Hoàn chỉnh (`AdminSettingsPage`) | Đổi & hiện (AAL2 + audit) mật khẩu mặc định mã hóa AES-256-GCM (khởi tạo từ `DEFAULT_NEW_USER_PASSWORD`), bật/tắt duyệt tài khoản Manager tạo, hạn mức Manager, thời hạn mật khẩu khởi tạo (7 ngày), tùy chọn in phiếu hướng dẫn. |
| Nhật ký Audit | `/admin/audit` | Hoàn chỉnh (`AdminAuditPage`) | Xem chỉ đọc `audit_log`, lọc theo đối tượng/hành động/ngày, xuất CSV có ghi audit. |
| Cài đặt PWA | `/install` | Hoàn chỉnh (`InstallPwaPage`) | Trang công khai (không lộ dữ liệu), mã QR + hướng dẫn iPhone/Safari & Android/Chrome. |
| Xác nhận Email | `/auth/confirm` | Hoàn chỉnh (`AuthConfirmPage`) | Xử lý link xác nhận email mời, báo rõ tiếng Việt khi hợp lệ/hết hạn/đã dùng. |
| Lương | `/admin/payroll` | Hoàn chỉnh (`AdminPayrollPage`) | Tạo kỳ lương mới, tính lương, duyệt/khóa (re-auth + TOTP), xem bảng lương, banner `legal_params_unverified`. |
| Báo cáo | `/admin/reports` | Hoàn chỉnh (`ReportsDashboardPage`) | `/reports/summary`, `/reports/export` (CSV/XLSX với AAL2 + audit), chỉ tiêu mục tiêu. |
| Chấm công | `/manager/attendance` | Hoàn chỉnh (`ManagerAttendancePage`) | Duyệt thiết bị, xem chấm công, duyệt sửa công, cảnh báo bất thường. |
| Thực đơn | `/manager/menu` | Hoàn chỉnh (`MenuManagePage`) | CRUD nhóm món, món, giá VND, ẩn/hiện, ảnh Cloudinary có chữ ký. |
| Lịch & Ca | `/manager/schedule` | Hoàn chỉnh (`ManagerSchedulePage`) | Lịch tuần realtime, mẫu ca, sao chép/công bố tuần, duyệt nghỉ phép & đổi ca. |
| Kho | `/manager/inventory` | Hoàn chỉnh (`InventoryPage`) | Tồn kho, nhập FEFO, hao hụt, kiểm kê & duyệt, xử lý thiếu hụt (`stock_shortages`). |
| Order / KDS / Thu ngân | `/staff/order`, `/staff/kds`, `/staff/cashier` | Hoàn chỉnh | Nối Supabase thật + `pay_and_complete_order` + mở/đóng ca két + VietQR + in hóa đơn. |
| Pháp lý & Quyền riêng tư | `/admin/privacy`, `/privacy` | Hoàn chỉnh | Xử lý yêu cầu dữ liệu, đồng ý (consents), tác vụ lưu trữ/ẩn danh. |

## Hạng mục G6 còn mở (đã ghi rõ, không làm nửa vời)
- **G6.2 (Phiên & thiết bị chi tiết theo IP/lịch sử đăng nhập)**: Đã có `force-logout` thu hồi toàn bộ phiên; giao diện xem từng phiên kèm IP che bớt & lịch sử đăng nhập thất bại cần bổ sung bảng/view đọc `auth.sessions` và hook auth.
- **G6.4 (Tài liệu đính kèm Storage private & nhắc sinh nhật)**: Chưa dựng bucket upload tài liệu nhân sự riêng và job nhắc sinh nhật/hết hạn hợp đồng 30 ngày.
- **G6.5 (Offboarding checklist nhiều bước)**: Đã có `offboard_employee` tự động thu hồi quyền/thiết bị/phiên; quy trình checklist nhiều bước bàn giao/chốt công kỳ cuối ghi vào backlog.
- **G6.6 (Thông báo nội bộ Realtime + chuông)**: Chưa dựng bảng `internal_notifications` & UI chuông thông báo.
