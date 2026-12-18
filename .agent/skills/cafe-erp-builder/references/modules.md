# Đặc tả module (đọc đúng mục của phase đang làm)

## §UI (P2)
- Chạy `ui-ux-pro-max` MỘT lần với mô tả "nội bộ quán cà phê, mobile-first, thao tác một tay, ánh sáng quán" + `--design-system --persist` → `design-system/MASTER.md`. Các màn sau chỉ đọc file này.
- Điều hướng theo vai trò: staff = thanh tab dưới (Order, Ca của tôi, Chấm công, Phiếu lương); manager/admin = thêm menu quản lý (desktop sidebar).
- Mục tiêu máy yếu: route lazy-load, danh sách ảo hóa khi >50 dòng, không animation nặng, tôn trọng `prefers-reduced-motion`, nút ≥44px, tương phản AA, font hệ thống/1 font subset.
- Route guard chỉ để UX; quyền thật nằm ở RLS/API.

## §Order (P3) — đường găng của quán
- Màn Order: lưới món theo nhóm (cache offline), giỏ, ghi chú món, chọn bàn/mang đi, gửi. Gửi ≤2 chạm sau khi chọn món.
- **Idempotency**: client sinh `client_key` (uuid) cho mỗi đơn; gửi lại không tạo trùng. Mất mạng → hàng đợi IndexedDB, đồng bộ khi có mạng, hiển thị trạng thái "chưa gửi".
- Màn Pha chế/Bếp (KDS): subscribe realtime `orders` theo chi nhánh; đơn mới chuông + đứng đầu; nút chuyển trạng thái → `advance_order`.
- Trạng thái: open → sent → preparing → ready → served → paid | void. Hủy/hoàn tiền: manager+, bắt buộc lý do, ghi audit.
- Thanh toán: tiền mặt (nhập tiền khách đưa, tính tiền thừa), chuyển khoản VietQR (đối soát thủ công hoặc webhook ngân hàng sau). **Không** lưu dữ liệu thẻ; thẻ chỉ qua cổng thanh toán.
- Ca két: `cash_shifts` mở/đóng, đếm tiền, chênh lệch → manager duyệt.
- In bill: CSS `@media print` khổ 58/80mm; QR/mã bill. Hóa đơn điện tử: giao diện `InvoiceProvider` (phát hành khi hoàn tất giao dịch) — xem legal-vn.md.
- Test: 2 thiết bị; mạng ngắt giữa chừng; gửi trùng; staff chi nhánh khác; sửa giá từ DevTools không có tác dụng.

## §Chấm công (P4)
- Dấu thời gian **do server** (`now()` trong RPC), không nhận giờ từ client.
- Xác thực vị trí: geofence quanh `branches.lat/lng` (+ allowlist IP/Wi-Fi quán nếu có) + gắn thiết bị (device_id đăng ký, đổi máy phải manager duyệt). Selfie là tùy chọn, lưu bucket private, bật khi chủ quán yêu cầu và đã có đồng ý (xem legal-vn.md: dữ liệu sinh trắc).
- Chống chấm hộ: 1 phiên đăng nhập/1 thiết bị, giới hạn tần suất, cảnh báo bất thường (cách xa quán, cùng thiết bị nhiều người, ngoài ca) vào audit + màn manager.
- Punch chỉ thêm. Sửa = `attendance_corrections` (nhân viên đề xuất, manager duyệt, lưu cả giá trị cũ/mới).
- Tổng hợp ngày: đối chiếu ca đã xếp → đi muộn, về sớm, giờ làm, OT, đêm (22:00–06:00). Hàm thuần có unit test.
- Kỳ lương đã khóa → không sửa được chấm công kỳ đó.

## §Lịch (P5)
- Lịch tuần dạng lưới (kéo-thả trên desktop, danh sách trên điện thoại). Mẫu ca, sao chép tuần trước.
- Kiểm tra khi xếp: trùng ca (exclusion constraint), nghỉ tối thiểu giữa ca, giới hạn giờ ngày/tuần/tháng, OT, ngày nghỉ hằng tuần (≥24h liên tục), người xin nghỉ. Giới hạn lấy từ `legal_params` (xem legal-vn.md).
- Nghỉ phép / đổi ca: yêu cầu → duyệt → cập nhật lịch → thông báo (realtime + push nếu có).
- Công bố lịch: trạng thái draft/published; sau khi publish, đổi ca cần lý do + lưu vết.

## §Kho (P6)
- Nguyên liệu có đơn vị gốc (g, ml, cái) + quy đổi (hộp→g). Công thức món (`recipes`): tiêu hao khi đơn `paid` (hoặc `preparing`, chọn 1 và ghi vào Quyết định đã chốt).
- Mọi thay đổi tồn = 1 dòng `stock_movements` (sổ cái bất biến) + cập nhật `stock_levels` trong cùng giao dịch, khóa dòng, không cho âm.
- Nhập hàng: PO → nhận hàng (số lượng thực, HSD, giá) → phiếu nhập; giá vốn bình quân gia quyền. Xuất: bán (tự động), hao hụt/đổ bỏ (lý do bắt buộc), chuyển kho.
- Kiểm kê: tạo phiếu → nhân viên đếm → chênh lệch → manager/admin duyệt (vượt ngưỡng cần admin) → bút toán điều chỉnh.
- Cảnh báo: dưới mức tối thiểu, sắp hết hạn (FEFO). Test: 2 đơn đồng thời cùng trừ 1 nguyên liệu không làm âm kho.

## §Lương (P7) — chỉ viết khi đã có `legal_params`
- Tính ở `apps/api`, hàm thuần tất định, **golden tests** (bộ ca mẫu kế toán xác nhận): lương giờ/tháng, OT 150/200/300%, ca đêm, phụ cấp, thưởng, ứng lương, khấu trừ, BHXH/BHYT/BHTN, thuế TNCN, làm tròn VND (quy tắc làm tròn ghi rõ).
- Quy trình kỳ lương: draft → manager rà giờ công → admin duyệt (MFA, nhập lại mật khẩu) → locked (bất biến; sai sót = điều chỉnh kỳ sau). Mọi chuyển trạng thái vào audit.
- Phiếu lương: nhân viên chỉ thấy của mình; xuất PDF; ghi nhật ký ai xem/xuất. Manager không thấy số tiền lương.
- Cấu hình hợp đồng theo ngày hiệu lực (đổi lương không ảnh hưởng kỳ cũ).
- Mọi tham số (lương tối thiểu vùng, mức đóng BH, giảm trừ gia cảnh, biểu thuế) đọc từ `legal_params` theo kỳ lương.

## §Báo cáo (P8)
- Doanh thu theo ngày/giờ/nhóm món/phương thức; top món; giá vốn & biên lợi nhuận; % chi phí nhân công; chênh lệch kho; tổng hợp chuyên cần.
- Truy vấn nặng → materialized view làm mới theo lịch/đóng ca; có index cho cột lọc. Xuất CSV/XLSX qua API: cần MFA, giới hạn tần suất, ghi audit (ai, khi nào, bộ lọc).
- Số liệu phải khớp dữ liệu gốc: viết test đối chiếu tổng báo cáo = tổng `payments`.
