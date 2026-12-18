# Pháp lý Việt Nam (cập nhật đến 12/2026) — KHÔNG phải tư vấn pháp lý

Mọi con số đưa vào bảng `legal_params` (key, value, effective_from, source_url), app đọc theo ngày hiệu lực. Không hard-code. Số liệu chưa kiểm chứng ghi `needs_verification = true` và để kế toán/luật sư xác nhận trước khi chạy lương thật.

## 1. Dữ liệu cá nhân (nhân viên + khách nếu có)
- **Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025/NĐ-CP, hiệu lực 1/1/2026, thay thế NĐ 13/2023** (nguồn: vcci.com.vn, ey.com/vi_vn).
- Việc app phải làm:
  - Màn đồng ý khi onboarding: mục đích, loại dữ liệu, thời hạn lưu, quyền của chủ thể; lưu bản ghi đồng ý có phiên bản (`consents`).
  - Chỉ thu dữ liệu cần thiết. Chấm công bằng ảnh/khuôn mặt = dữ liệu nhạy cảm → mặc định TẮT; nếu bật phải có đồng ý riêng, bucket private, thời hạn xóa ngắn.
  - Quyền truy cập/chỉnh sửa/xóa: màn "Yêu cầu dữ liệu" (`data_requests`), admin xử lý và ghi audit.
  - Xóa/ẩn danh dữ liệu khi chấm dứt hợp đồng, trừ phần luật bắt buộc lưu (chứng từ lương, thuế, bảo hiểm) — job lưu trữ/xóa theo `legal_params.retention_*`.
  - Thông báo khi lộ/mất dữ liệu: quy trình trong `docs/INCIDENT.md` (thời hạn và cơ quan nhận thông báo lấy từ Nghị định 356, xác nhận lại).
  - Chuyển dữ liệu ra nước ngoài: ưu tiên máy chủ tại VN. Dịch vụ nước ngoài (Cloudinary, Supabase Cloud, Cloudflare) chỉ chứa dữ liệu tối thiểu, không chứa ảnh/giấy tờ nhân sự; nếu vẫn chuyển → làm hồ sơ đánh giá theo quy định hiện hành.
  - Người phụ trách bảo vệ dữ liệu / đánh giá tác động: hộ kinh doanh và doanh nghiệp siêu nhỏ có thể được miễn một số nghĩa vụ, nhưng ngoại lệ không áp dụng khi xử lý dữ liệu nhạy cảm (nguồn: vcci.com.vn). Xác nhận với luật sư theo loại hình của quán.

## 2. Lao động – lương (Bộ luật Lao động 2019 và văn bản hướng dẫn)
- Lương tối thiểu tháng: **NĐ 293/2025/NĐ-CP (từ 1/1/2026)**: Vùng I 5.310.000; II 4.730.000; III 4.140.000; IV 3.700.000 đ. Theo giờ: 25.500 / 22.700 / 19.900 / 17.800 đ (nguồn: luatvietnam.vn). **Từ 1/1/2027: NĐ 399/2026/NĐ-CP**, Vùng I 5.700.000, II 5.080.000, III 4.450.000 (nguồn: vietnamplus.vn) — nhập đúng ngày hiệu lực; app cảnh báo nếu lương hợp đồng < tối thiểu vùng của chi nhánh (vùng xác định theo địa bàn hoạt động).
- Mặc định cần kế toán xác nhận (`needs_verification`): giờ làm chuẩn ≤8 giờ/ngày, ≤48 giờ/tuần; OT ≤50% giờ chuẩn/ngày, ≤40 giờ/tháng, ≤200 giờ/năm; nghỉ hằng tuần ≥24 giờ liên tục; trả OT ≥150% (ngày thường), 200% (ngày nghỉ tuần), 300% (lễ, chưa gồm lương ngày lễ); ca đêm (22:00–06:00) ≥ +30%.
- Bảo hiểm (BHXH/BHYT/BHTN), mức trần đóng, thuế TNCN (giảm trừ gia cảnh, biểu thuế), lương cơ sở: **tra văn bản hiện hành tại thời điểm làm P7**, ghi nguồn vào `legal_params`; không dùng số nhớ từ trước 2026.
- Phiếu lương: cung cấp bảng kê trả lương cho từng người; lưu lịch sử kỳ lương bất biến.
- Thời hạn lưu chứng từ/sổ sách kế toán: theo Luật Kế toán, xác nhận với kế toán (thường 5 hoặc 10 năm tùy loại) → `retention_*`.

## 3. Thuế & hóa đơn điện tử
- **Từ 1/7/2026 NĐ 254/2026/NĐ-CP về hóa đơn điện tử, chứng từ điện tử có hiệu lực và NĐ 70/2025 hết hiệu lực** (nguồn: thuvienphapluat.vn). Hộ kinh doanh doanh thu ≥1 tỷ đồng/năm bán trực tiếp cho người tiêu dùng phải dùng hóa đơn điện tử (nguồn: baomoi.com); thuế khoán đã bỏ từ 1/1/2026 theo NQ 198/2025/QH15 (nguồn: meinvoice.vn).
- App: POS phát hành hóa đơn **ngay khi hoàn tất giao dịch** qua nhà cung cấp HĐĐT hợp lệ (MISA, Viettel, VNPT…) bằng adapter `InvoiceProvider`; lưu số HĐ, mã tra cứu, trạng thái cho mỗi đơn. **Không tự dựng hóa đơn.** Chọn nhà cung cấp và xác nhận quy trình với kế toán thuế trước P8.
- Báo cáo doanh thu phải khớp dữ liệu hóa đơn; xuất được sổ sách cho kế toán.

## 4. An ninh mạng & hệ thống
- Tuân thủ Luật An ninh mạng 2018, Luật An toàn thông tin mạng 2015 ở mức doanh nghiệp nhỏ: bảo mật theo `security.md`, lưu nhật ký hệ thống (khuyến nghị ≥12 tháng — xác nhận), có quy trình sự cố. Nếu có yêu cầu phân loại cấp độ hệ thống thông tin, nhờ tư vấn xác nhận.

## 5. Checklist trước khi chạy thật
- [ ] Kế toán xác nhận toàn bộ `needs_verification` và golden tests lương
- [ ] Đã có hợp đồng lao động/biểu mẫu đồng ý xử lý dữ liệu cho từng nhân viên
- [ ] Đã chọn nhà cung cấp HĐĐT và thử phát hành thật 1 hóa đơn
- [ ] Có chính sách bảo mật nội bộ + quy trình sự cố + người phụ trách
