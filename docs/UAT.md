# Kịch bản nghiệm thu người dùng (UAT — Cafe ERP)

## 1. Dữ liệu thử nghiệm ẩn danh (Anonymized UAT Dataset)
> Không dùng thông tin thật của nhân viên/khách hàng trong môi trường UAT. Toàn bộ SĐT, email, CCCD, số tài khoản được ẩn danh hóa theo quy ước dưới đây:

| Vai trò | Tài khoản (email ẩn danh) | Mã NV | Chi nhánh | MFA (TOTP) |
|---|---|---|---|---|
| **Admin** | `uat.admin@example.invalid` | `NV-UAT-001` | Tất cả (`CN-A`, `CN-B`) | Bắt buộc (AAL2) |
| **Manager** | `uat.manager.a@example.invalid` | `NV-UAT-010` | `CN-A` (Quận 1 — giả lập) | Bắt buộc (AAL2) |
| **Staff (Phục vụ)** | `uat.staff.a1@example.invalid` | `NV-UAT-101` | `CN-A` | Tùy chọn |
| **Staff (Pha chế)** | `uat.barista.a2@example.invalid` | `NV-UAT-102` | `CN-A` | Tùy chọn |
| **Staff (Chi nhánh khác)** | `uat.staff.b1@example.invalid` | `NV-UAT-201` | `CN-B` | Tùy chọn |
| **Tài khoản bị khóa** | `uat.locked@example.invalid` | `NV-UAT-999` | `CN-A` (`active = false`) | — |

- Menu ẩn danh: `Cà phê sữa đá (35.000đ)`, `Trà đào cam sả (45.000đ)`, `Bánh croissant (39.000đ)`.
- Nguyên liệu ẩn danh: `Hạt cà phê rang (g)`, `Sữa đặc (ml)`, `Trà đen (ml)`, `Đào ngâm (g)` (định mức công thức có sẵn).

## 2. Kịch bản kiểm thử theo vai trò

### A. Vai trò Staff (Phục vụ / Pha chế)
1. **Đăng nhập & PWA**: Mở app trên điện thoại (4G), đăng nhập `uat.staff.a1`, cài lên màn hình chính (Add to Home Screen). Kỳ vọng: mở nhanh, không lỗi màn trắng.
2. **Đặt đơn → Màn pha chế Realtime (< 1 giây)**:
   - Máy 1 (`uat.staff.a1`) tạo đơn bàn `B03` (1 Cà phê sữa đá, ghi chú "Ít đá").
   - Máy 2 (`uat.barista.a2`) mở màn pha chế (`/kds`): đơn hiện tức thì (< 1s), đổi trạng thái `Đang làm` → `Xong`.
3. **Thanh toán**: Máy 1 thu tiền mặt / hiển thị mã VietQR đúng tổng tiền (VND nguyên), đánh dấu `Đã thanh toán`, kho tự trừ nguyên liệu theo công thức.
4. **Chấm công**: Chấm vào ca tại vị trí quán → thành công (giờ lấy từ server). Thử chấm công cách quán > 200m hoặc bấm liên tục > 10 lần/phút → hệ thống từ chối/cảnh báo.
5. **Xem lịch & xin nghỉ**: Xem ca tuần tới, gửi đơn xin nghỉ phép hoặc đề nghị đổi ca.
6. **Phiếu lương & quyền riêng tư**: Mở `/payroll` chỉ thấy phiếu lương của bản thân (không thấy đồng nghiệp); mở `/privacy` tải bản sao dữ liệu cá nhân.

### B. Vai trò Manager (Quản lý chi nhánh `CN-A`)
1. **Đăng nhập bắt buộc MFA**: Đăng nhập `uat.manager.a` → yêu cầu nhập mã TOTP (AAL2).
2. **Xếp lịch & duyệt nghỉ/đổi ca**: Xếp ca tuần cho `CN-A`; thử xếp chồng ca hoặc vượt trần giờ làm/OT → hệ thống cảnh báo vi phạm Bộ luật Lao động. Duyệt đơn xin nghỉ của `uat.staff.a1`.
3. **Quản lý kho**: Nhập kho lô mới (có hạn sử dụng FEFO), thực hiện kiểm kê lệch → ghi nhận biên bản (chênh lệch > 500.000đ yêu cầu Admin duyệt).
4. **Hủy đơn có lý do**: Hủy 1 đơn chưa thanh toán kèm lý do → ghi vào `audit_log`.
5. **Báo cáo chi nhánh**: Xem doanh thu/lãi gộp/giờ công ngày của `CN-A`, xuất CSV; xác nhận **không** xem được dữ liệu `CN-B` (cô lập chi nhánh).

### C. Vai trò Admin (Chủ quán / Kế toán)
1. **Quản lý tài khoản & phân quyền**: Tạo nhân viên mới (không có trang tự đăng ký công khai), đổi vai trò (yêu cầu AAL2; phiên đăng nhập lâu vẫn thao tác được), thử xóa và kiểm tra hộp thoại Hủy/Xóa.
2. **Chốt lương & phát phiếu**: Mở kỳ lương tháng, kiểm tra công thức BHXH/thuế TNCN/OT khớp bảng tính kế toán, duyệt chốt kỳ lương (AAL2), tải PDF phiếu lương.
3. **Báo cáo tổng hợp & hóa đơn điện tử**: Xem dashboard toàn chuỗi (`CN-A` + `CN-B`), xuất XLSX/CSV, kiểm tra tạo bản ghi hóa đơn điện tử (adapter).
4. **Thu hồi quyền khi nhân viên nghỉ việc**: Vào `/admin/privacy` chạy `offboard_employee` cho `uat.locked` → tài khoản bị khóa, thu hồi thiết bị, đăng xuất cưỡng bức mọi phiên; kiểm tra `uat.locked` không còn gọi được bất kỳ API/bảng nào.
5. **Kiểm tra nhật ký kiểm toán (`audit_log`)**: Xác nhận đầy đủ sự kiện đổi role, duyệt lương, hủy đơn, xuất báo cáo, offboarding; xác nhận không thể sửa/xóa bản ghi `audit_log`.

## 3. Biên bản ký duyệt Go-Live
| Hạng mục | Kết quả (Đạt / Không đạt) | Ghi chú |
|---|---|---|
| Kịch bản Staff (Order/KDS/Chấm công/Lương) | [ ] Đạt / [ ] Không đạt | |
| Kịch bản Manager (Lịch/Kho/Báo cáo CN) | [ ] Đạt / [ ] Không đạt | |
| Kịch bản Admin (MFA/Lương/Offboard/Audit) | [ ] Đạt / [ ] Không đạt | |
| Hiệu năng (Lighthouse mobile ≥ 90, k6 p95 < 500ms) | [ ] Đạt / [ ] Không đạt | |
| Diễn tập Backup & Restore thành công | [ ] Đạt / [ ] Không đạt | |

- **Đại diện Chủ quán / Admin**: _____________________ Ngày: ____/____/202__
- **Đại diện Quản lý chi nhánh**: ____________________ Ngày: ____/____/202__
- **Đại diện Kỹ thuật triển khai**: ___________________ Ngày: ____/____/202__
