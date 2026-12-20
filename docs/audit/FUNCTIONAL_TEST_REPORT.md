# FUNCTIONAL TEST REPORT — CoffeeManage

Kiểm thử thực tế trên trình duyệt Chromium (Playwright) nối trực tiếp `http://localhost:5173` + `http://127.0.0.1:3001` + Supabase Cloud DEV (`ojvrbiixtejlqqpvhokl`) với 3 vai trò (`e2e_admin` AAL2, `e2e_manager` AAL2, `e2e_staff`) và dọn sạch 100% dữ liệu thử nghiệm (`Remaining e2e_ = 0`).

| Module | Route | Trang mở được | Tải dữ liệu | CRUD / Thao tác | Phân quyền | Kết quả |
|---|---|---|---|---|---|---|
| Đăng nhập & MFA | `/login`, `/mfa` | Có | Có | Đăng nhập email/MK + TOTP AAL2 | Bắt buộc AAL2 cho Admin/Manager | **PASS** |
| Dashboard Tổng quan | `/admin/overview`, `/manager/overview` | Có | Có (231.000₫, 6 đơn, Food cost 12,1%) | Preset (Hôm nay/7d/30d/Tháng này), lọc chi nhánh, so sánh | Admin/Manager; Staff bị chặn 403 | **PASS** |
| Báo cáo & Xuất file | `/admin/reports`, `/manager/reports` | Có | Có | Xuất CSV (`200`, 1.893 bytes) & XLSX (`200`, 6.401 bytes) | Yêu cầu AAL2 khi xuất file | **PASS** |
| Quản lý nhân sự | `/admin/users` | Có | Có (`GET /admin/users`) | Tạo tài khoản mới (`POST /admin/users`) & xác minh tồn tại sau reload | Chỉ Admin + AAL2; xóa có hộp thoại xác nhận | **PASS** |
| Quản lý lương (Admin) | `/admin/payroll` | Có | Có | Xem kỳ lương, hợp đồng, cảnh báo `legal_params` | Chỉ Admin | **PASS** |
| Phiếu lương cá nhân | `/staff/payslips` | Có | Có (không còn treo loading khi 403) | Xem phiếu lương, nút Thử lại khi lỗi | Staff (Manager nhận thông báo rõ ràng) | **PASS** |
| Quản lý thực đơn | `/manager/menu` | Có | Có (75 món, 10 danh mục) | Xem & quản lý danh mục/món | Manager/Admin | **PASS** |
| Chấm công | `/manager/attendance`, `/staff/attendance` | Có | Có | Cảnh báo, duyệt sửa công, thiết bị | Đúng vai trò | **PASS** |
| Lịch & Ca làm | `/manager/schedule`, `/staff/shifts` | Có | Có | Lưới lịch tuần, mẫu ca, nghỉ/đổi ca | Đúng vai trò | **PASS** |
| Quản lý kho | `/manager/inventory`, `/staff/inventory` | Có | Có | Tồn kho, PO, hao hụt, kiểm kê | Đúng vai trò | **PASS** |
| Order | `/staff/order` | Có | Có | Chọn món, giỏ hàng, gửi đơn | Staff/Manager/Admin | **PASS** |
| Pha chế (KDS) | `/staff/kds` | Có | Có | Màn hình pha chế realtime | Staff/Manager/Admin (truy cập qua Drawer) | **PASS** |
| Thu ngân | `/staff/cashier` | Có | Có | Ca két, thanh toán tiền mặt/VietQR | Staff/Manager/Admin (truy cập qua Drawer) | **PASS** |
| Pháp lý dữ liệu | `/admin/privacy` | Có | Có | Yêu cầu dữ liệu, retention job | Chỉ Admin | **PASS** |
| Quyền riêng tư | `/privacy` | Có | Có | Đồng ý dữ liệu, gửi yêu cầu dữ liệu | Tất cả vai trò | **PASS** |
| Tài khoản | `/account` | Có | Có | Đổi mật khẩu, thông tin phiên, đăng xuất | Tất cả vai trò | **PASS** |

## Kiểm thử Responsive & Console

- **Desktop 1920px:** `overflowPx = 0` — **PASS**
- **Laptop 1366px:** `overflowPx = 0` — **PASS**
- **Tablet 768px:** `overflowPx = 0` — **PASS**
- **Mobile 375px:** `overflowPx = 0`, nút drawer menu hoạt động đầy đủ cho Admin/Manager/Staff — **PASS**
- **Console errors (sau sửa):** `0`
- **Failed network requests (sau sửa):** `0`
