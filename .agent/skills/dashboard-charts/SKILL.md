---
name: dashboard-charts
description: Thiết kế dashboard quản trị CoffeeManage (React + Tailwind) đọc là hiểu tình trạng quán: KPI, biểu đồ, cảnh báo, bộ lọc, dark/light, bundle nhẹ. Dùng khi tạo/sửa trang báo cáo, KPI card, biểu đồ.
---

# Dashboard CoffeeManage - đọc 5 giây là biết quán đang ra sao

Áp dụng khi tạo hoặc sửa `ReportsDashboardPage`, `src/components/reports/`, bất kỳ KPI card / biểu đồ / bảng tóm tắt nào.
Kết hợp với skill `dataviz` (màu, mark, tooltip, accessibility): **gọi skill `dataviz` trước khi viết dòng code biểu đồ đầu tiên**, kiểm bảng màu light và dark bằng `node scripts/verify-reports-colors.mjs --strict` (và khi có skill `dataviz` thì chạy thêm `validate_palette.js` của nó). Skill này quyết định *hiện cái gì và ở đâu*; `dataviz` quyết định *vẽ thế nào*.

## 0. Nguyên tắc gốc: Bài kiểm tra 5 giây

Mở trang, trong 5 giây chủ quán phải trả lời được 3 câu:
1. **Quán đang ổn hay có vấn đề?** (dải trạng thái)
2. **Hôm nay / kỳ này so với mục tiêu và kỳ trước ra sao?** (KPI)
3. **Tôi cần làm gì ngay?** (danh sách hành động)

Thành phần nào không giúp trả lời 3 câu này hoặc một quyết định cụ thể thì **bỏ nó**.

### Cổng nhận widget (qua đủ 4 câu, rớt 1 câu là loại)
1. **Quyết định gì?** Nêu được một quyết định (nhập thêm hàng, đổi menu, xếp thêm người ca chiều...).
2. **So với cái gì?** Có mốc so sánh (kỳ trước, cùng thứ tuần trước, mục tiêu, ngưỡng). Số trần không mốc là vô nghĩa.
3. **Đọc ra con số không?** Nhìn vào suy ra được giá trị/trạng thái cụ thể, không phải "trông có vẻ tăng".
4. **Có hành động tiếp theo không?** Bấm vào đâu để xem chi tiết hoặc xử lý.

Ví dụ loại bỏ: biểu đồ tròn 9 lát, cột theo "ID đơn", bảng 50 dòng không sắp xếp, số liệu vanity (tổng đơn từ trước đến nay), gauge trang trí, biểu đồ 3D, 2 trục Y.

## 1. Bộ chỉ số quán cà phê (chọn đúng, đừng nhồi)

| Nhóm | Chỉ số | Hiển thị | Mốc so sánh |
|---|---|---|---|
| Doanh thu | Doanh thu, số đơn, giá trị đơn TB (AOV) | KPI card + sparkline | Mục tiêu ngày/tháng, **cùng thứ tuần trước** |
| Lợi nhuận | Biên lợi nhuận gộp, food cost % (giá vốn/doanh thu), chi phí nhân sự % | KPI card kèm trạng thái | Ngưỡng chủ quán đặt (VD food cost <= 35%) |
| Vận hành | Khung giờ cao điểm theo giờ (0-23; chiều theo thứ đang chờ API), thời gian pha chế TB, đơn hủy/hoàn % | Biểu đồ giờ cao điểm 4 bậc màu rời rạc (`--chart-heat-1..4`, không dùng opacity), KPI | Trung bình 4 tuần |
| Sản phẩm | Top món bán chạy, món lãi cao nhưng bán chậm, món ế | Thanh ngang xếp hạng | Kỳ trước |
| Kho | Nguyên liệu dưới mức tối thiểu, sắp hết hạn, hao hụt | Danh sách cảnh báo | Ngưỡng tồn tối thiểu |
| Chi nhánh | Doanh thu và biên theo chi nhánh | Thanh ngang | Mục tiêu từng chi nhánh |
| Thanh toán | Tiền mặt / chuyển khoản / ví | Thanh phần trăm xếp chồng trong thẻ KPI Doanh thu (không dùng donut) | Kỳ trước |

Luôn so **cùng thứ** (thứ Bảy so thứ Bảy), vì quán có chu kỳ tuần mạnh; so với "hôm qua" hay gây kết luận sai.
**Kỳ chưa kết thúc** (hôm nay, tháng này): so với kỳ trước *cùng thời điểm* (đến 09:30 so với 09:30) và ghi rõ "đến 09:30"; không so nửa ngày với cả ngày.

## 2. Bố cục theo tầng (F-pattern, quan trọng giảm dần)

**Tầng A - Dải trạng thái (cao ~56px, luôn trên cùng)**
Một câu tóm tắt tự sinh từ dữ liệu, ví dụ: `✓ Hôm nay ổn: doanh thu đạt 82% mục tiêu lúc 14:00` hoặc `⚠ 3 việc cần xử lý: 2 nguyên liệu sắp hết, food cost 38%`. Kèm nhãn **"Cập nhật HH:mm"** và nút làm mới. 3 trạng thái: Ổn / Cần chú ý / Khẩn cấp (màu + icon + chữ).

**Tầng B - KPI (3-4 thẻ, `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`, dùng `xl` thay vì `lg` vì sidebar chiếm chỗ ở 1024-1279px)**
Mỗi thẻ: nhãn nhỏ, số lớn (`whitespace-nowrap tabular-nums`), badge chênh lệch `↑ 12,4%` / `↓ 3,1%` kèm mốc ("so với T7 tuần trước"), thanh tiến độ tới mục tiêu hoặc sparkline 7 ngày. Cơ cấu thanh toán hiển thị bằng thanh phần trăm xếp chồng ngay trong thẻ KPI Doanh thu (không tách thành donut). Chỉ **1** thông điệp chính mỗi thẻ.

**Tầng C - Insight chính (`space-y-4`, 2 hàng)**
- Hàng 1 (toàn chiều rộng): `RevenueTrendChart` — xu hướng doanh thu (Area/Line, tối đa 2 đường: kỳ này + kỳ trước xám nhạt), đường mục tiêu ngày nét đứt. (Không tách thêm ô `col-span-1` bên cạnh vì cả tiến độ mục tiêu lẫn cơ cấu thanh toán dạng thanh phần trăm xếp chồng đều đã nằm trong thẻ KPI Doanh thu ở Tầng B.)
- Hàng 2 (`lg:grid-cols-2`): `PeakHoursChart` — Khung giờ cao điểm theo giờ (0-23, để xếp ca; chiều theo thứ đang chờ API; thang màu 4 bậc rời rạc bằng token `--chart-heat-1..4`, không dùng opacity) + `TopItemsRankingChart` — Top món bán chạy / Nhóm món.

**Tầng D - Hành động (bảng gọn 5-7 dòng + nút "Xem tất cả")**
- *Cần xử lý ngay*: tồn kho thấp, hết hạn, đơn hủy bất thường, chênh lệch quỹ ca.
- Mỗi dòng có trạng thái, giá trị so với ngưỡng, và nút hành động ("Tạo phiếu nhập").
- Sắp xếp theo mức độ nghiêm trọng, không theo thời gian.

Giới hạn: **tối đa ~8 widget ở màn hình đầu**. Nhiều hơn thì chuyển sang tab (Tổng quan / Sản phẩm / Kho / Nhân sự) thay vì kéo dài trang.

## 3. Ma trận chọn biểu đồ

- 1 con số quan trọng: **KPI card** (không chart).
- Xu hướng theo thời gian: **Line/Area**, <= 2 chuỗi.
- Xếp hạng/so sánh: **Thanh ngang** khi nhãn dài hoặc > 5 mục (sắp giảm dần, số ở cuối thanh); **thanh dọc** chỉ khi <= 7 cột nhãn ngắn. Trục bắt đầu từ 0.
- Cơ cấu tổng 100%: **Donut <= 5 phần** (phần còn lại gộp "Khác"); lớn hơn dùng thanh ngang.
- Mật độ 2 chiều: **Heatmap** một hue sáng-tối, có chú thích thang, tooltip có số đơn.
- Tiến độ mục tiêu: **Progress / Bullet** bằng CSS.
- **Cấm**: 2 trục Y, 3D, radar, gauge trang trí, pie > 5 phần, biểu đồ mà phải đoán giá trị.

## 4. Làm cho "đọc ra số liệu"

- **Gắn nhãn trực tiếp** giá trị quan trọng: điểm cuối đường, cột top 1-3, đỉnh/đáy; không in số lên mọi điểm.
- **Tooltip đầy đủ**: ngày + thứ, giá trị `2.450.000 ₫`, so với kỳ trước (`+8%`), số đơn. Vùng hover lớn hơn mark.
- **Chú thích gọn**: >= 2 chuỗi có legend; mỗi chart có tiêu đề dạng *câu kết luận khi có thể* ("Doanh thu tăng 12% nhờ khung 7-9h") và phụ đề ghi kỳ, đơn vị, mốc.
- **Đường tham chiếu**: mục tiêu (nét đứt), trung bình kỳ trước (xám), thay vì để người xem tự so.
- **Nút "Xem dạng bảng"** cho mỗi chart (accessibility và kiểm tra số).
- Bảng luôn có cột trạng thái và sort mặc định theo mức độ quan trọng; không cột thừa.

## 5. Màu và định dạng (theo `dataviz`)

- **Chuỗi chính**: 1 màu nhấn thương hiệu (amber/nâu CoffeeManage). **Kỳ trước/mục tiêu**: xám trung tính. Không dùng màu trang trí cho từng card.
- **Trạng thái** (xanh tốt / vàng chú ý / đỏ khẩn cấp) chỉ dành cho trạng thái và chênh lệch, **luôn kèm icon + chữ** (`↑ ↓ ✓ ⚠ ✕`), không bao giờ chỉ màu. Không tái dùng làm màu chuỗi.
- Nhiều chuỗi phân loại: gán hue theo thứ tự cố định, không xoay vòng; màu theo thực thể (chi nhánh A luôn cùng màu), không theo thứ hạng; tối đa 8, hơn thì gộp "Khác".
- Chữ dùng token chữ, không tô màu chuỗi lên chữ.
- **Dark/light**: chọn từng bước màu riêng cho dark, kiểm tự động bằng `node scripts/verify-reports-colors.mjs --strict` (script kiểm màu thực tế của repo); khi có skill `dataviz` thì chạy thêm `validate_palette.js` của nó cho cả 2 chế độ; WARN contrast thì bắt buộc có nhãn hiển thị hoặc bảng.
- **Số tiếng Việt**: trục rút gọn (`450k`, `2,4tr` hoặc `2.4M`, thống nhất một kiểu toàn app); tooltip đầy đủ `2.450.000 ₫`; dùng `Intl.NumberFormat('vi-VN')`; ngày `dd/MM`, múi giờ `Asia/Ho_Chi_Minh`.
- Gridline chỉ ngang, rất mờ (`stroke-dasharray="3 3"`); không viền đậm từng card, phân tách bằng khoảng trắng `gap-4/gap-6`. Mark mảnh, đường 2px, đầu cột bo 4px, khe 2px giữa các phần.

## 6. Tính năng nâng cao (bật khi có giá trị, đưa vào cài đặt dashboard)

1. **Bộ lọc một hàng phía trên**: kỳ (Hôm nay, 7 ngày, 30 ngày, Tháng này, Tùy chọn), chi nhánh, so sánh (kỳ trước / cùng kỳ tuần trước / không). Lưu trạng thái trong URL query; nhớ lựa chọn lần trước.
2. **Mục tiêu và ngưỡng cấu hình được**: mục tiêu doanh thu ngày/tháng, food cost tối đa, tồn kho tối thiểu; có giá trị mặc định hợp lý. Trạng thái và cảnh báo tính từ các ngưỡng này.
3. **Cảnh báo thông minh**: đánh dấu bất thường (doanh thu < 70% trung bình cùng thứ, đơn hủy tăng đột biến, chênh lệch quỹ); sắp theo mức độ; có nút "Đã xử lý / Nhắc lại sau".
4. **Theo vai trò**: Chủ quán (lợi nhuận, chi nhánh), Quản lý (ca, kho, nhân sự), Thu ngân (ca hiện tại, đơn đang chờ). Ẩn widget không thuộc vai trò.
5. **Thời gian thực cho "Hôm nay"**: polling 60 giây hoặc websocket, dừng khi tab ẩn (`visibilitychange`); luôn hiện giờ cập nhật; lỗi mạng hiện "Dữ liệu cũ từ HH:mm" thay vì số sai.
6. **Drill-down**: bấm cột/ô heatmap/KPI để mở danh sách chi tiết (đơn, món) đã lọc sẵn; breadcrumb quay lại.
7. **Xuất**: CSV cho bảng/biểu đồ, in/PDF cho báo cáo tuần/tháng (bản in dùng texture thay vì chỉ màu).
8. **Chế độ hiển thị**: mật độ gọn/thoáng, chế độ TV (chữ lớn, tự xoay tab) cho màn hình trong quán.
9. **Tùy chỉnh widget**: cho ẩn/hiện và sắp xếp lại widget tầng C-D (không cho thêm widget vô nghĩa).
10. **Báo cáo tự động** (nếu có backend): tóm tắt cuối ngày/tuần gửi email/Zalo với cùng bộ KPI.

## 7. Trạng thái giao diện (bắt buộc)

- **Loading**: skeleton đúng hình dạng widget (không spinner toàn trang).
- **Empty**: "Chưa có dữ liệu trong khoảng thời gian này" + gợi ý hành động (đổi kỳ, mở ca bán).
- **Error**: thông báo ngắn + nút thử lại; error boundary từng widget, không làm hỏng widget khác.
- **Dữ liệu ít**: dưới 3 điểm thì hiện số/bảng thay vì đường vô nghĩa.
- **Chưa có mục tiêu**: hiện lời mời đặt mục tiêu thay vì progress rỗng.

### Lỗi tải dữ liệu
- **Phân loại lỗi rõ ràng**: tách thành các nhóm lỗi mạng (mất kết nối/CORS/timeout), `401` (hết phiên đăng nhập), `403` (không đủ quyền), `5xx` (lỗi máy chủ), và dữ liệu trả về sai định dạng.
- **Thông điệp tiếng Việt thân thiện**: mọi lỗi phải được dịch sang câu tiếng Việt ngắn gọn, có gợi ý xử lý; tuyệt đối không để lọt chuỗi kỹ thuật thô (như `Failed to fetch`, `NetworkError`, stack trace hay JSON lỗi).
- **Dải trạng thái (Tầng A)**: khi không tải được dữ liệu, hiển thị `"Chưa tải được dữ liệu"` (tuyệt đối không hiện `Ổn` hoặc `✓`).
- **Giữ dữ liệu cũ khi làm mới lỗi**: nếu đã từng tải thành công trước đó, giữ nguyên dữ liệu cũ ở trạng thái mờ kèm nhãn `"Dữ liệu cũ từ HH:mm"` và nút thử lại, thay vì xóa trắng màn hình hoặc thay bằng số 0.

## 8. Ràng buộc kỹ thuật (`apps/web`)

- **Bundle <= 250 KB gzip cho từng route** (bao gồm `initial JS + CSS + shell + route lazy chunks + lazy child widgets`, đo trực tiếp từ Vite `manifest.json` qua `npm run check:bundle` chứ không chỉ đo tổng app): `React.lazy` cho route và widget nặng, import đúng component biểu đồ (không import nguyên bộ), kiểm tra bằng `npm run check:bundle` sau khi sửa.
- **Ưu tiên nhẹ**: KPI, Progress, Sparkline, Heatmap, Donut đơn giản vẽ bằng SVG/CSS + Tailwind thuần; chỉ dùng thư viện cho line/area đa chuỗi có tương tác.
- **Responsive**: container co giãn (`ResponsiveContainer` hoặc `w-full` + `viewBox`), không cố định pixel; kiểm tra bằng Playwright ở các viewport `1280 / 1024 / 768 / 375` và zoom chữ `150%`; trên mobile xếp dọc theo thứ tự quan trọng (trạng thái, KPI, hành động, rồi biểu đồ) nhưng phải cân nhắc đánh đổi giữa thứ tự nhìn (`order-*`) và thứ tự Tab bàn phím để không làm focus nhảy bất thường.
- **Định dạng hiển thị & CSS QA**:
  - Số tiền bắt buộc có `whitespace-nowrap` + `tabular-nums`, không để rớt ký hiệu `₫` sang dòng mới.
  - Không dùng thuộc tính HTML `title` song song với tooltip tự vẽ (tránh 2 tooltip chồng nhau khi hover).
  - Mọi token CSS dùng trong class (VD `border-*`, `--chart-heat-1..4`) phải được khai báo thật trong `globals.css` (tránh lỗi token không tồn tại như `border-input`).
- **Dữ liệu & tính nhất quán**:
  - **Một nguồn sự thật cho trạng thái**: dải trạng thái (Tầng A), KPI (Tầng B) và danh sách hành động (Tầng D) phải dùng chung kết quả từ cùng các hàm thuần và một bảng ngưỡng tập trung (`REPORT_STATUS_THRESHOLDS`); tuyệt đối không để KPI báo `⚠` trong khi dải trạng thái báo `✓ Ổn`.
  - **Độ mịn giờ khi so sánh kỳ đang chạy**: khi API chỉ có dữ liệu theo giờ (`0..23`), chỉ so các giờ đã **trọn vẹn** ở cả hai kỳ (`0..vn.hour-1`), ghi nhãn trung thực (VD `"đến hết 08h (độ mịn 1 giờ)"`), cập nhật mốc giờ mỗi chu kỳ polling/`visibilitychange` và tự đồng bộ ngày khi qua `00:00` giờ VN.
  - **Cảnh báo mục tiêu cho kỳ đang chạy**: không cảnh báo chậm mục tiêu khi kỳ là "Hôm nay" đang diễn ra (dùng so sánh cùng thứ cùng giờ); với kỳ nhiều ngày đang chạy thì so theo tỷ lệ ngày đã qua; không kẹp trần con số `%` hiển thị (chỉ kẹp `100%` cho chiều rộng thanh progress).
  - **Đối chiếu sổ gốc 3 trạng thái**: phân biệt rõ `khớp / lệch / chưa có`; không dùng `[].every(...)` khiến mảng rỗng báo `Khớp ✓` giả — khi rỗng phải báo `Chưa có` và không cho trạng thái tổng là `Ổn`.
  - **Cache phía client theo danh tính người dùng**: mọi cache ngắn hạn (VD cảnh báo kho TTL 60s) phải khóa theo `${userId}:${branchId}` và tự xóa khi đăng xuất để tránh rò rỉ dữ liệu giữa các phiên.
  - Tính tổng hợp ở backend/`useMemo`; không render > ~500 điểm mỗi chart (gộp theo giờ/ngày); `memo` cho widget; format số ở một chỗ (`formatFullVnd`, `formatCompactVnd`, `formatPctVN`).
- **Accessibility**: `role="img"` + `aria-label` mô tả kết luận cho chart, bảng thay thế, điều hướng bàn phím, `prefers-reduced-motion` tắt animation, tương phản chữ >= 4,5:1, không dùng chỉ màu.

## 9. Quy trình khi làm một dashboard/chart

1. Liệt kê quyết định của chủ quán; áp dụng cổng nhận widget (mục 0); ghi rõ widget bị loại và lý do.
2. Chọn bố cục tầng A-D và chart theo ma trận (mục 3).
3. Đọc skill `dataviz`; chọn màu, chạy validator cho light và dark.
4. Code theo ràng buộc mục 8, đủ trạng thái mục 7.
5. **Kiểm tra cuối**:
   - Chụp ảnh Playwright ở `1280 / 1024 / 768 / 375` (và zoom chữ `150%`), cả `light` và `dark`; thực hiện bài kiểm tra 5 giây; đối chiếu số trên chart với bảng/API; chạy `node scripts/verify-reports-colors.mjs --strict` và `npm run check:bundle`; rà danh sách mục 10.
   - **Nghiệm thu bắt buộc trên môi trường dev thật**: phải chạy web + API + DB thật (đúng cổng đã cấu hình CORS) để xác nhận luồng thật trước khi coi là xong; test với dữ liệu giả không thay thế bước này.
   - *Ghi chú CORS*: web dev phải chạy ở cổng nằm trong `ALLOWED_ORIGINS` của API (mặc định `http://localhost:5173`).

## 10. Lỗi cần tránh (rà trước khi xong)

- Chart không có tiêu đề kết luận, đơn vị hoặc mốc so sánh.
- Số trần không có % thay đổi/mục tiêu.
- So nửa ngày với cả ngày; so thứ khác thứ.
- Trục Y bar không bắt đầu từ 0; 2 trục Y.
- Donut > 5 phần; legend che dữ liệu; nhãn chồng nhau.
- Màu đỏ/xanh không kèm icon/chữ; dùng màu trạng thái làm màu chuỗi.
- Bảng dài không sort, không có trạng thái/hành động.
- Widget không trả lời được câu hỏi quyết định nào (loại bỏ).
- Không có empty/loading/error; không hiện giờ cập nhật dữ liệu.
- Tràn ngang ở 375px; dark mode chỉ là đảo màu tự động.
- Số tiền thiếu `whitespace-nowrap` / `tabular-nums` khiến rớt ký hiệu `₫`; dùng `title` song song tooltip tự vẽ; dùng token CSS chưa khai báo (như `border-input`); đổi thứ tự nhìn trên mobile làm loạn thứ tự Tab; để lọt thông báo lỗi thô hoặc báo `Ổn` khi lỗi tải dữ liệu.