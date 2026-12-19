# Hướng dẫn nhanh — Vai trò Manager (Quản lý chi nhánh)

> Địa chỉ hệ thống: `https://DOMAIN_PLACEHOLDER` · Phạm vi: **chỉ quản lý chi nhánh được phân công** · Bắt buộc bật **MFA (TOTP)**.

## 1. Đăng nhập & đầu ca
- Đăng nhập bằng email, mật khẩu và mã MFA 6 số.
- Mở **Tổng quan chi nhánh** kiểm tra: nhân sự đã chấm vào ca, tồn kho nguyên liệu sắp hết / sắp hết hạn (FEFO), và danh sách đơn chờ duyệt.

## 2. Xếp lịch làm việc & duyệt nghỉ phép (`/schedule`)
- **Xếp ca tuần**: Kéo/chọn ca cho từng nhân viên. Hệ thống tự cảnh báo nếu **trùng ca**, **vượt quá giờ làm chuẩn**, hoặc **vượt trần OT** theo Bộ luật Lao động.
- **Duyệt đơn nghỉ / đổi ca**: Vào tab **Yêu cầu** → kiểm tra ca thay thế → bấm **Duyệt** hoặc **Từ chối** (kèm lý do).

## 3. Theo dõi chấm công (`/attendance`)
- Xem danh sách chấm vào/ra ca trong ngày theo giờ máy chủ (UTC+7).
- Kiểm tra các bản ghi có gắn cờ bất thường (ngoài bán kính GPS, đổi thiết bị) và xác nhận điều chỉnh công (mọi chỉnh sửa đều ghi `audit_log`).

## 4. Quản lý kho nguyên liệu (`/inventory`)
- **Nhập kho**: Ghi đúng nhà cung cấp, số lượng, đơn giá nhập (VND) và **hạn sử dụng** để hệ thống tự xuất theo thứ tự **FEFO** (hết hạn trước xuất trước).
- **Kiểm kê cuối ngày/tuần**: Nhập số đếm thực tế; hệ thống tự tính chênh lệch. Chênh lệch lớn (> 500.000đ) sẽ chuyển Admin duyệt.
- **Đối chiếu thiếu hụt tồn kho (`stock_shortages`)**: Khi bán hàng vượt tồn sổ sách, đơn vẫn thanh toán bình thường để không gián đoạn quầy, còn phần thiếu được ghi vào danh sách thiếu hụt trạng thái mở (`open`). **Sau khi nhập kho bù hoặc kiểm kê, quản lý bắt buộc phải đóng các thiếu hụt tương ứng** (kèm ghi chú 3–300 ký tự). **Cho tới lúc đó, tồn kho trên hệ thống có thể cao hơn thực tế** và giá vốn (Food cost) trên báo cáo có thể thấp hơn thực tế.
- Không tự ý xóa phiếu nhập/xuất cũ — nếu nhập sai hãy tạo phiếu điều chỉnh có ghi chú lý do.

## 5. Vận hành bán hàng & hủy đơn (`/orders`, `/kds`)
- Theo dõi màn hình pha chế (`/kds`) giờ cao điểm để điều phối nhân sự.
- **Hủy đơn**: Chỉ Manager/Admin mới được hủy đơn đã tạo; bắt buộc nhập lý do hủy (được lưu vào nhật ký kiểm toán).

## 6. Báo cáo cuối ngày (`/reports`)
- Kiểm tra doanh thu tiền mặt vs chuyển khoản (VietQR), số đơn hủy và hao hụt kho cuối ca.
- Xuất file CSV báo cáo ngày của chi nhánh khi cần gửi kế toán.
- Khi có nhân viên nghỉ việc hoặc mất điện thoại: báo **Admin** khóa tài khoản ngay lập tức.
