# Dashboard Báo cáo Quản trị CoffeeManage

Tài liệu kỹ thuật cho trang báo cáo vận hành (`ReportsDashboardPage`), thiết kế theo skill `.agent/skills/dashboard-charts/SKILL.md`.

---

## 1. Ý tưởng thiết kế: Bài kiểm tra 5 giây & Bố cục 4 tầng

Khi mở trang báo cáo, chủ quán / quản lý trả lời được 3 câu hỏi trong 5 giây theo thứ tự quan trọng giảm dần (F-pattern):

1. **Tầng A — Dải trạng thái (`StatusBanner`)**: Quán đang **Ổn**, **Cần chú ý**, **Khẩn cấp** hay **Chưa đủ dữ liệu**? Kèm trạng thái đối chiếu sổ gốc (`Khớp ✓` / `Lệch ✕` / `Chưa có`), mốc giờ cập nhật (`HH:mm` giờ VN), cảnh báo dữ liệu cũ khi mất mạng (`Dữ liệu cũ từ HH:mm`), và nút `Làm mới số liệu`.
2. **Tầng B — 4 Thẻ KPI (`KpiCardsGrid`, `sm:grid-cols-2 xl:grid-cols-4`)**:
   - **Doanh thu**: tổng doanh thu, `%` thay đổi so kỳ mốc, cơ cấu thanh toán (Tiền mặt / VietQR / Khác), tiến độ mục tiêu (không kẹp 150%, chỉ kẹp chiều rộng thanh ở 100%) và sparkline.
   - **Số đơn & AOV**: tổng số đơn, `%` thay đổi so kỳ mốc, giá trị đơn trung bình (AOV) kèm AOV kỳ mốc và sparkline.
   - **Biên LN gộp & Food cost**: biên lợi nhuận gộp `%`, LN gộp & giá vốn, trạng thái Food cost so ngưỡng, kỳ mốc Food cost, và link hành động `/manager/menu`.
   - **Chi phí nhân công %**: hiển thị khi đã có kỳ lương duyệt/khóa (ẩn số tiền `labor_cost_vnd` với vai trò `manager`, chỉ hiện `%`), trạng thái so ngưỡng, và link `/admin/payroll` (chỉ admin).
3. **Tầng C — Insight chính (lazy-loaded)**:
   - `RevenueTrendChart`: xu hướng doanh thu theo ngày + đường kỳ mốc (ghép theo độ lệch ngày dương lịch) + đường mục tiêu ngày nét chấm + tự chuyển dạng bảng khi `< 3` điểm + link `/staff/cashier`.
   - `PeakHoursChart`: mật độ doanh thu/đơn theo khung giờ (0h–23h, giờ VN) + đường TB giờ có đơn + link `/manager/schedule`.
   - `TopItemsRankingChart`: tab `Top món` / `Nhóm món`, xếp hạng thanh ngang có tỷ trọng `%` và delta so kỳ mốc, chế độ `Xem dạng bảng` đủ cột `So kỳ mốc`, link `/manager/menu`.
4. **Tầng D — Cần xử lý ngay (`ActionRequiredList`, lazy-loaded)**:
   - Hiển thị **trước biểu đồ trên mobile 375px** (`order-3` trên mobile, `order-4` trên desktop `lg+`).
   - Sắp xếp nghiêm ngặt: **Khẩn cấp** trước, **Cần chú ý** sau; tối đa 6 dòng + nút `Xem tất cả`.

---

## 2. Một nguồn sự thật cho trạng thái & bảng ngưỡng

Dải trạng thái (`StatusBanner`), 4 thẻ KPI (`KpiCardsGrid`) và danh sách hành động (`ActionRequiredList`) **dùng chung một nguồn sự thật** từ hai hàm thuần trong `apps/web/src/features/reports/report-metrics.ts`:
- `getTargetProgress(...)`
- `computeStoreStatus(...)`

Mọi ngưỡng mặc định tập trung tại hằng số **`REPORT_STATUS_THRESHOLDS`** (`apps/web/src/features/reports/report-metrics.ts`):

| Hằng số / Ngưỡng | Giá trị mặc định | Cấu hình trên UI | Mức độ cảnh báo |
|---|---|---|---|
| Đối chiếu sổ gốc (`payment_diff_vnd`, `invoice_diff_vnd`) | `0 ₫` | Cố định | **Khẩn cấp** (lệch) / **Chưa đủ dữ liệu** (rỗng) |
| Tồn kho tối thiểu (`qtyBase < minQty`) | Theo `inventory_items.min_qty` | Tại trang Kho | **Khẩn cấp** |
| `defaultFoodCostMaxPct` | `35%` | Có (`TargetsDialog`, 5–95%) | **Cần chú ý** |
| `defaultLaborCostMaxPct` | `25%` | Có (`TargetsDialog`, 5–95%) | **Cần chú ý** |
| `revenueDropMinRatio` | `0.7` (`< 70%` kỳ mốc) | Cố định | **Cần chú ý** |
| `targetWarnMinPct` | `70%` mục tiêu kỳ vọng | Cố định (mục tiêu ngày cấu hình được) | **Cần chú ý** (xem quy tắc bên dưới) |
| Lô sắp/đã hết hạn (`daysLeft <= expiryWarningDays`) | Theo `inventory_items` | Tại trang Kho | **Cần chú ý** |
| `missingPunchOutMaxCount` | `0` lượt | Cố định | **Cần chú ý** |
| Chênh lệch kiểm kê / hao hụt kho (`absVarianceVnd` / `wasteCostVnd`) | `> 0 ₫` | Cố định | **Cần chú ý** |
| `lateWarningMinCount` | `≥ 3` lượt | Cố định | **Cần chú ý** |
| `maxCustomRangeDays` | `366` ngày | Cố định | Chặn gọi API, giữ dữ liệu cũ |

### Quy tắc 4 trạng thái tổng quan
1. **Khẩn cấp (`critical`)**: có ít nhất 1 cảnh báo `critical` (lệch đối chiếu sổ gốc hoặc tồn kho dưới mức tối thiểu).
2. **Cần chú ý (`warning`)**: không có `critical`, có ít nhất 1 cảnh báo `warning`.
3. **Chưa đủ dữ liệu (`insufficient`)**: không có cảnh báo `critical`/`warning`, nhưng thiếu bất kỳ dữ liệu bắt buộc nào: doanh thu = 0, chưa đặt mục tiêu doanh thu, chưa chốt lương kỳ này, `reconciliationStatus === 'missing'` (chưa có dòng đối chiếu), lỗi tải cảnh báo tồn kho (`inventoryFailed`), hoặc lỗi tải kỳ so sánh (`compareFailed`).
4. **Ổn (`ok`)**: không có cảnh báo nào và đủ tất cả dữ liệu bắt buộc.

### Quy tắc cảnh báo tiến độ mục tiêu (`getTargetProgress`)
- **"Hôm nay" đang diễn ra**: **không** cảnh báo mục tiêu (chỉ hiện tiến độ `%`); phát hiện sụt doanh thu dựa trên so sánh cùng thứ cùng giờ trọn vẹn.
- **Kỳ nhiều ngày đang chạy** (vd `7 ngày`, `Tháng này` kết thúc ở hôm nay): tính mục tiêu kỳ vọng theo tỷ lệ ngày đã qua (`số ngày trước hôm nay + phần ngày hôm nay`), chỉ cảnh báo khi `< 70%` kỳ vọng.
- **Kỳ đã kết thúc** (`to < hôm nay VN`): cảnh báo khi `actualPct < 70%`.

---

## 3. Quy tắc kỳ so sánh & độ mịn giờ (`Asia/Ho_Chi_Minh`)

Mọi tính toán ngày/giờ dùng múi giờ `Asia/Ho_Chi_Minh` (`getVietnamNowParts`).

| Kỳ chọn | `compareMode = 'auto'` | `compareMode = 'prev'` | `compareMode = 'none'` |
|---|---|---|---|
| **Hôm nay** (đang chạy) | Cùng thứ tuần trước (`-7` ngày), chỉ so các giờ đã **trọn vẹn** (`0..vn.hour-1`) | Hôm qua (`-1` ngày), chỉ so các giờ đã **trọn vẹn** (`0..vn.hour-1`) | Không so sánh |
| **Tùy chọn 1 ngày** (quá khứ) | Cùng thứ tuần trước (`-7` ngày), cả ngày | Ngày hôm trước (`-1` ngày), cả ngày | Không so sánh |
| **7 ngày / 30 ngày / Tùy chọn nhiều ngày** | N ngày liền trước (`from-N .. from-1`) | N ngày liền trước | Không so sánh |
| **Tháng này** | Cùng kỳ tháng trước (`01 .. min(d, cuối tháng trước)`) | N ngày liền trước | Không so sánh |

- **Độ mịn 1 giờ**: lúc `09:30` VN, chỉ cộng khung `00h..08h` ở **cả kỳ hiện tại lẫn kỳ so sánh** (`cutoffHour = 8`), nhãn hiển thị `"đến hết 08h (độ mịn 1 giờ)"`. Trước `01:00` VN (`cutoffHour = -1`) chưa có giờ trọn vẹn nên hiện `"Chưa có kỳ so sánh"`.
- **Cập nhật đồng hồ & qua ngày mới**: `nowTick` cập nhật mỗi chu kỳ polling 60s (tự dừng khi tab ẩn qua `visibilitychange`), khi bấm `Làm mới số liệu`, hoặc khi quay lại tab. Nếu `preset = 'today'` bước qua `00:00` giờ VN, `from`/`to` tự đồng bộ sang ngày mới.
- **Ghép chuỗi biểu đồ xu hướng (`trendPoints`)**: ghép theo độ lệch ngày dương lịch (`offsetDays = diffDaysInclusive(currentFrom, date) - 1` → `addDaysIso(compareFrom, offsetDays)`), ngày thiếu trong kỳ so sánh = `0`.

---

## 4. Nguồn dữ liệu từng widget

| Widget | API / Client | Trường dữ liệu sử dụng | Phân quyền |
|---|---|---|---|
| `StatusBanner` | `GET /reports/summary` + `InventoryClient.listSnapshot` | `reconciliation`, `lastRefreshedAt`, kết quả `computeStoreStatus` | `admin`, `manager` |
| `KpiCardsGrid` | `GET /reports/summary` (kỳ hiện tại + kỳ so sánh) | `revenueDaily`, `revenueHourly`, `cogsMargin`, `laborCost` | `admin` (full), `manager` (`labor_cost_vnd = null`, ẩn link bảng lương) |
| `RevenueTrendChart` | `GET /reports/summary` (kỳ hiện tại + kỳ so sánh) | `revenueDaily` | `admin`, `manager` |
| `PeakHoursChart` | `GET /reports/summary` | `revenueHourly` | `admin`, `manager` |
| `TopItemsRankingChart` | `GET /reports/summary` (kỳ hiện tại + kỳ so sánh) | `topItems`, `revenueByCategory` | `admin`, `manager` |
| `ActionRequiredList` | `GET /reports/summary` + `InventoryClient.listSnapshot` (cache TTL 60s theo `${userId}:${branchId}`) | `reconciliation`, `inventoryVariance`, `attendanceSummary`, `inventoryAlerts` (`items`, `levels`, `batches`) | `admin`, `manager` (chặn gọi API kho nếu không có quyền; xóa cache khi đăng xuất) |
| Bộ chọn chi nhánh | Supabase `branches` (`listBranches`) | `id`, `name` | Chỉ `admin` (URL/storage `branch` phải qua `isValidUuid`) |

---

## 5. Cách thêm widget mới

Mọi widget mới trên trang báo cáo **bắt buộc** qua đầy đủ các bước sau:

1. **Qua Cổng nhận widget (đủ 4 câu, rớt 1 câu là loại)**:
   - *Quyết định gì?* Nêu rõ hành động quản trị cụ thể.
   - *So với cái gì?* Có mốc so sánh (kỳ trước, cùng thứ, mục tiêu, hoặc ngưỡng).
   - *Đọc ra con số không?* Có nhãn số liệu/tooltip rõ ràng (`formatFullVnd`, `formatCompactVnd`, `formatPctVN`).
   - *Có hành động tiếp theo không?* Có link/nút dẫn tới màn hình xử lý phù hợp vai trò.
2. **Kỹ thuật & hiệu năng**:
   - Đưa logic tổng hợp vào hàm thuần trong `apps/web/src/features/reports/report-metrics.ts` + unit test.
   - Bọc component bằng `React.memo`, lazy-load qua `React.lazy` và thêm đường dẫn vào chunk `feature-reports-widgets` trong `apps/web/vite.config.ts`.
   - Bọc trong `<WidgetErrorBoundary>` và có skeleton tương ứng.
   - Có đủ trạng thái Loading / Empty / Error và chế độ `Xem dạng bảng` (accessibility).
   - Chỉ dùng token màu trong `apps/web/src/styles/globals.css` và chạy `node scripts/verify-reports-colors.mjs --strict` (0 lỗi cho cả Light và Dark).
3. **Kiểm tra bundle**: chạy `npm run build && npm run check:bundle` đảm bảo route `feature-reports` vẫn `<= 250 KB gzip`.

---

## 6. Cách đo ngân sách bundle

```bash
npm run build
npm run check:bundle
```

- `apps/web/vite.config.ts` bật `build.manifest: true` và tách riêng `feature-reports` (trang + logic) và `feature-reports-widgets` (biểu đồ + danh sách hành động lazy).
- `scripts/check-bundle.mjs` đọc `apps/web/dist/.vite/manifest.json` để đo trực tiếp **ngân sách thật phía người dùng** (không đếm trùng chunk dùng chung):
  - **Initial JS (ngân sách thật #1)**: `<= 200 KB gzip` — hiện tại **182,9 KB** (dư 17,1 KB).
  - **Từng route độc lập (ngân sách thật #2)**: `<= 250 KB gzip` (`initial JS + CSS + AuthenticatedShell + vendor-query + route lazy chunks + lazy child widgets`) — route nặng nhất là `feature-reports` ở mức **224,2 KB** (`182,9 + 7,0 + 12,1 + 16,5 + 5,7`), vẫn dư **25,8 KB** so với trần 250 KB; các route khác nằm trong khoảng `192,8–215,8 KB`.
  - **Tổng toàn app (hàng rào phụ)**: `<= 300 KB gzip` — hiện tại **271,2 KB** (gồm toàn bộ 7 cụm lazy route `66,9 KB` + `workbox-window` `2,3 KB` + phần nền `202,0 KB`).
- **Lý do chọn hàng rào phụ 300 KB (thay vì 250 KB cũ hoặc 350 KB)**:
  - Ngưỡng tổng app cũ (`250 KB`) chỉ còn dư `0,6 KB` trước khi redesign (`249,4 KB` ở P8) vì cộng dồn cả các lazy route mà một người dùng không bao giờ tải cùng lúc trong một màn hình. Sau khi nâng cấp trang báo cáo (`+21,8 KB` tổng app cho `feature-reports` + `feature-reports-widgets`), tổng toàn app lên `271,2 KB`.
  - Mức `350 KB` quá rộng (dư tới `78,8 KB` ≈ `29%`), dễ để lọt chunk thừa. Hạ xuống **`300 KB`** giữ khoảng dự phòng chặt `~28,8 KB` (`~10,6%`) cho bảo trì/tính năng lazy tương lai trong khi **ngân sách thật** vẫn khóa cứng ở `initial JS <= 200 KB` và `mỗi route <= 250 KB`.
- Unit test cho logic đo bundle: `npm run test:scripts` (`scripts/check-bundle.test.mjs`).

---

## 7. Danh sách việc Backend đề xuất (Backlog — chưa thực hiện)

### Issue #1: API doanh thu & số đơn theo `giờ × thứ trong tuần`
- **Mục tiêu**: Thay biểu đồ cột 1 chiều `PeakHoursChart` bằng heatmap 2 chiều (giờ × thứ T2–CN) để xếp ca chính xác giữa ngày thường và cuối tuần.
- **Đề xuất**: Thêm RPC `report_revenue_hourly_by_weekday(p_from, p_to, p_branch_id)` trả `{ weekday: 0..6, report_hour: 0..23, order_count, revenue_vnd }` theo múi giờ `Asia/Ho_Chi_Minh`.

### Issue #2: Chỉ số đơn hủy / hoàn tiền
- **Mục tiêu**: Hiển thị tỷ lệ đơn hủy/hoàn `%` và kích hoạt cảnh báo bất thường trong `ActionRequiredList`.
- **Đề xuất**: Bổ sung vào `report_revenue_daily` hoặc RPC riêng `report_void_refund_summary`: `{ cancelled_count, cancelled_vnd, refunded_count, refunded_vnd, total_orders }`.

### Issue #3: Thời gian pha chế trung bình (KDS)
- **Mục tiêu**: Theo dõi tốc độ phục vụ giờ cao điểm (so với TB 4 tuần).
- **Đề xuất**: Tính từ chênh lệch timestamp chuyển trạng thái đơn KDS (`preparing` → `ready`) trong MV báo cáo, trả `{ avg_prep_seconds, p90_prep_seconds, sample_count }`.

### Issue #4: Bảng mục tiêu & ngưỡng cảnh báo lưu trên server theo chi nhánh
- **Mục tiêu**: Thay việc lưu `ReportTargets` cục bộ ở `localStorage` bằng dữ liệu đồng bộ giữa các thiết bị và riêng cho từng chi nhánh.
- **Đề xuất**: Tạo bảng `branch_report_targets(branch_id, daily_revenue_target_vnd, food_cost_max_pct, labor_cost_max_pct, updated_by, updated_at)` có RLS (chỉ `admin`/`manager` chi nhánh tương ứng được đọc/ghi) và endpoint `GET/PUT /reports/targets`.

### Issue #5: Trả sẵn dữ liệu kỳ so sánh trong `GET /reports/summary`
- **Mục tiêu**: Giảm từ 2 request song song xuống 1 request mỗi lần đổi bộ lọc hoặc polling 60s.
- **Đề xuất**: Nhận thêm query `compare_from`, `compare_to` (hoặc `compare_mode=auto|prev|none`) trong `GET /reports/summary`, trả `{ current, compare }` trong cùng 1 response.

### Issue #6: Endpoint cảnh báo kho gọn (thay vì gọi `listSnapshot` 10 bảng)
- **Mục tiêu**: Hiện `InventoryClient.listSnapshot()` truy vấn song song 10 bảng (kể cả `purchase_orders`, `po_lines`, `stocktakes`, `stocktake_lines`, `stock_movements`, `unit_conversions`, `suppliers`) trong khi trang báo cáo chỉ cần `inventory_items`, `stock_levels`, `batches`.
- **Đề xuất**: Thêm RPC `report_inventory_alerts(p_branch_id)` (hoặc method `listAlerts` chỉ select 3 bảng cần thiết) để giảm tải DB và băng thông khi tải trang báo cáo.
