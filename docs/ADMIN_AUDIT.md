# Kiểm kê màn hình Quản trị (ADMIN_AUDIT)

Ngày kiểm kê & cập nhật: 2026-12-19 (sau hoàn tất Phase `ADMIN-COMPLETE`)
Phạm vi: Toàn bộ mục menu điều hướng của vai trò `admin` trong `apps/web/src/layouts/navigation.ts` và `apps/web/src/App.tsx` + đối chiếu `apps/api/src/routes/` và `supabase/migrations/`.

| Màn | Route | Trạng thái | Ghi chú thực tế |
|---|---|---|---|
| Tổng quan | `/admin/overview` | Hoàn chỉnh (`ReportsDashboardPage`) | Nối `/reports/summary`, KPI theo ngày/chi nhánh, biểu đồ, cảnh báo thiếu kho/food cost. |
| Nhân sự | `/admin/users` | Hoàn chỉnh (`AdminUsersPage` + `EmployeeDetailPanel`) | Đầy đủ mục 1: tìm kiếm (tên/email/SĐT), lọc vai trò/chi nhánh/trạng thái, phân trang, 5 trạng thái; form tạo đủ trường + hợp đồng lương + CCCD mã hóa/che + mật khẩu tạm ≥16 ký tự hiển thị 1 lần + buộc đổi khi đăng nhập đầu (`must_change_password`); đổi quyền (`admin` buộc nhập lại mật khẩu + AAL2), chặn hạ/khóa admin cuối cùng (API + trigger DB); vòng đời đủ (Sửa, Tạm dừng có hạn tự kích hoạt lại, Khóa/Mở khóa, Đặt lại MK, Buộc đăng xuất, Reset MFA, Nghỉ việc, Xóa mềm, Xóa vĩnh viễn xác nhận email); tab Lịch sử thay đổi từ `audit_log`; chế độ chỉ đọc theo chi nhánh cho Manager (`/manager/users`, không lương/không CCCD). |
| Chi nhánh | `/admin/branches` | Hoàn chỉnh (`AdminBranchesPage`) | CRUD đầy đủ: tên, địa chỉ, vùng lương I–IV, lat/lng, bán kính geofence + nút lấy vị trí hiện tại, giờ mở cửa, trạng thái; chặn xóa chi nhánh còn nhân viên/đơn hàng/dữ liệu vận hành (409 + trigger DB); có audit & test. |
| Lương | `/admin/payroll` | Hoàn chỉnh (`AdminPayrollPage`) | Đã nối API liệt kê kỳ lương, **tạo kỳ lương mới**, tính lương, duyệt/khóa (re-auth + TOTP), xem bảng lương, banner `legal_params_unverified`. |
| Báo cáo | `/admin/reports` | Hoàn chỉnh (`ReportsDashboardPage`) | Nối `/reports/summary`, `/reports/export` (CSV/XLSX với AAL2 + audit), mục tiêu chỉ tiêu. |
| Chấm công | `/manager/attendance` | Hoàn chỉnh (`ManagerAttendancePage`) | Duyệt thiết bị, xem chấm công, duyệt sửa công, cảnh báo bất thường. |
| Thực đơn | `/manager/menu` | Hoàn chỉnh (`MenuManagePage`) | CRUD nhóm món, món, giá VND, ẩn/hiện, ảnh Cloudinary có chữ ký. |
| Lịch & Ca | `/manager/schedule` | Hoàn chỉnh (`ManagerSchedulePage`) | Lịch tuần realtime, mẫu ca, sao chép/công bố tuần, duyệt nghỉ phép & đổi ca. |
| Kho | `/manager/inventory` | Hoàn chỉnh (`InventoryPage`) | Tồn kho, nhập hàng FEFO, hao hụt, kiểm kê & duyệt, xử lý thiếu hụt (`stock_shortages`). |
| Order | `/staff/order` | Hoàn chỉnh (`OrderPage`) | Tạo/sửa/gửi đơn theo bàn + hàng đợi offline. |
| Pha chế (KDS) | `/staff/kds` | Hoàn chỉnh (`KdsPage`) | Realtime KDS nhận đơn, chuyển trạng thái, hủy có lý do. |
| Thu ngân | `/staff/cashier` | Hoàn chỉnh (`CashierPage`) | Thanh toán `pay_and_complete_order`, mở/đóng ca két, VietQR, in hóa đơn, hoàn tiền. |
| Pháp lý dữ liệu | `/admin/privacy` | Hoàn chỉnh (`AdminPrivacyPage`) | Xử lý yêu cầu dữ liệu, xem đồng ý (consents), chạy tác vụ lưu trữ/ẩn danh (`run_data_retention_job`). |
| Quyền riêng tư | `/privacy` | Hoàn chỉnh (`PrivacyPage`) | Xem/chấp nhận đồng ý dữ liệu cá nhân, gửi và theo dõi yêu cầu dữ liệu. |

## Ghi chú dọn dẹp & kiểm thử
- Đã xóa file thừa `apps/web/src/pages/ModulePlaceholderPage.tsx`; không còn màn admin nào hiển thị chữ placeholder / "Kế hoạch P4–P5".
- Migration mới `supabase/migrations/0015_admin_users_and_branches.sql` và bài test RLS `tests/rls_admin_users_branches.sql` đã sẵn sàng; cần áp dụng lên Supabase Cloud (SQL Editor hoặc cập nhật `LIVE_DATABASE_URL` đúng pooler region) để kích hoạt các cột mới trên môi trường cloud thật.
