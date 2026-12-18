# Hướng dẫn nhanh — Vai trò Admin (Chủ quán / Kế toán)

> Địa chỉ hệ thống: `https://DOMAIN_PLACEHOLDER` · Bắt buộc bật xác thực 2 bước **MFA (TOTP)**.

## 1. Đăng nhập & bảo mật tài khoản
- Mở trình duyệt, đăng nhập bằng email + mật khẩu (≥ 12 ký tự) và nhập mã 6 số từ ứng dụng Authenticator (Google Authenticator / 1Password / Bitwarden).
- Các thao tác nhạy cảm (**đổi quyền**, **duyệt chốt lương**, **xuất báo cáo tổng hợp**, **khóa nhân viên**) yêu cầu đã xác thực MFA (AAL2) và nhập lại mật khẩu trong vòng 5 phút.
- **Không chia sẻ tài khoản Admin**. Nhập sai mật khẩu 5 lần tài khoản sẽ tự khóa tạm để chống dò mật khẩu.

## 2. Quản lý nhân sự & thu hồi quyền khi nghỉ việc
- **Tạo tài khoản**: Vào **Quản trị → Nhân sự → Thêm nhân viên**, gán đúng chi nhánh và vai trò (`staff` / `manager`).
- **Thu hồi quyền khi nhân viên nghỉ việc** (làm ngay trong ngày nghỉ):
  1. Vào **Quản trị → Quyền riêng tư (`/admin/privacy`)**.
  2. Chọn nhân viên → bấm **Khóa & thu hồi phiên (Offboard)**.
  3. Hệ thống tự động khóa tài khoản, thu hồi thiết bị chấm công, đăng xuất mọi phiên đang mở và ghi nhật ký `audit_log`.

## 3. Chốt lương & phát phiếu lương (`/payroll`)
1. Chọn **Chi nhánh** và **Kỳ lương** → bấm **Tính lương nháp**.
2. Kiểm tra số giờ công, OT, thưởng/phạt, BHXH, thuế TNCN (tham số luật lấy từ bảng `legal_params`).
3. Bấm **Chốt & duyệt kỳ lương** (yêu cầu MFA + xác nhận mật khẩu) → hệ thống khóa kỳ lương và phát phiếu lương PDF cho từng nhân viên.

## 4. Báo cáo, kiểm kê & tham số pháp lý (`/reports`)
- Xem doanh thu, giá vốn (BQGQ), lãi gộp, chi phí nhân sự theo ngày/tháng toàn chuỗi hoặc từng chi nhánh; xuất **CSV / XLSX** cho kế toán.
- Duyệt các phiếu kiểm kê kho có chênh lệch lớn hơn ngưỡng cho phép (mặc định > 500.000đ).
- Kiểm tra mục **Nhật ký kiểm toán (`audit_log`)** định kỳ hằng tuần để phát hiện bất thường (hủy đơn nhiều, sửa kho, đăng nhập thất bại).

## 5. Xử lý sự cố & sao lưu
- Khi nhận cảnh báo Telegram/Email (hệ thống chậm, lỗi `/healthz`, ổ đĩa > 80%): báo ngay kỹ thuật vận hành theo quy trình `docs/INCIDENT.md`.
- **Nếu nghi ngờ lộ dữ liệu cá nhân**: cô lập tài khoản, đổi khóa và thực hiện thông báo trong vòng **72 giờ** theo `docs/INCIDENT.md`.
- Giữ an toàn file khóa giải mã sao lưu (`cafe-erp-backup.age.key`) ngoại tuyến; phối hợp diễn tập khôi phục mỗi tháng 1 lần.
