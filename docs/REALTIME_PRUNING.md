# OPT-P2 — Giảm Realtime publication

## Kết quả và phạm vi

Đã áp dụng `0019_realtime_publication_prune.sql` lên dev lúc **2026-12-20 09:10:58 UTC**, chạy lại lần hai thành công. Publication từ **21 còn 5 bảng**: `orders`, `cash_shifts`, `stock_shortages`, `alerts`, `report_refresh_log`.

Đã gỡ **membership**, không DROP đối tượng: `attendance_corrections`, `attendance_punches`, `devices`, `invoices`, `leave_requests`, `manager_action_requests`, `menu_categories`, `menu_items`, `payments`, `payroll_periods`, `profiles`, `purchase_orders`, `shift_swaps`, `shifts`, `stock_levels`, `stocktakes`.

Định nghĩa/ACL của `pay_and_complete_order`, `record_payment`, `advance_order`, `app.consume_stock_fefo`, `app.add_stock_batch` được so sánh trước/sau và giữ nguyên. **49 bảng RLS và 68 policy không đổi**. `record_payment` vẫn revoke. Không sửa retention audit; chờ kế toán/luật sư, đã ghi backlog.

## Đo trước khi gỡ

Runner: `node scripts/measure-realtime-pruning.mjs`. Chỉ chạy khi publication còn 21 bảng; không tự rollback publication. Tạo đúng một branch `loadtest_prune_*` và nhân sự tổng hợp UUID riêng; thiết lập `authenticated` + claim của fixture để gọi RPC hiện hữu, giữ RLS/trigger trong toàn bộ thao tác nghiệp vụ.

Phiên cuối lúc **2026-12-20 08:52:56 UTC**: 6 đơn, mỗi đơn 1 món giá 35.000 VND, recipe 20g. Seed một lô 100g. Mở ca → `submit_order` → `advance_order(preparing→ready→served)` → `pay_and_complete_order(cash)` → hóa đơn mock → đóng ca. Kết quả: **6 payments, 6 invoices, tồn 0g, shortage 20g**. Không gọi nhà cung cấp thanh toán/hóa đơn thật.

Lấy `pg_stat_user_tables` trước mở ca, sau 6 đơn, sau đóng ca; `pg_stat_force_next_flush()` và `pg_stat_clear_snapshot()` để nhìn thấy các transaction vừa commit. Cột bên dưới dùng delta sau đóng ca so với trước mở ca; setup/cleanup không nằm trong cửa sổ đo. Đây là thống kê toàn DB theo bảng, không lọc branch; không thấy ghi ngoài workload trong các bảng thay đổi, nhưng không bảo đảm loại trừ writer khác nếu chạy lại lúc dev có người dùng.

| Bảng | Δ insert / update / delete | Số ghi / 6 đơn | Số ghi / đơn | Còn cần Realtime? |
|---|---|---:|---:|---|
| alerts | 0 / 0 / 0 | 0 | 0 | Giữ: ManagerAttendancePage cần cảnh báo; luồng ngoài order |
| attendance_corrections | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| attendance_punches | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| cash_shifts | 1 / 1 / 0 | 2 | 0,333 | Giữ: mở/đóng ca, consumer CashierPage |
| devices | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| invoices | 6 / 0 / 0 | 6 | 1 | Gỡ: orders invalidate + polling bù |
| leave_requests | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| manager_action_requests | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| menu_categories | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| menu_items | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| orders | 6 / 36 / 0 | 42 | 7 | Giữ: POS/KDS/thu ngân |
| payments | 6 / 0 / 0 | 6 | 1 | Gỡ: orders invalidate |
| payroll_periods | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| profiles | 0 / 0 / 0 | 0 | 0 | Gỡ: danh sách nhân sự polling; self-profile kiểm lại 45s |
| purchase_orders | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| report_refresh_log | 1 / 0 / 0 | 1 | 0,167 | Giữ: hoàn tất MV sau đóng ca, ReportsDashboardPage |
| shift_swaps | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| shifts | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |
| stock_levels | 0 / 5 / 0 | 5 | 0,833 | Gỡ: orders invalidate tồn kho |
| stock_shortages | 1 / 0 / 0 | 1 | 0,167 | Giữ: thiếu kho cần cảnh báo/xử lý |
| stocktakes | 0 / 0 / 0 | 0 | 0 | Gỡ: 30–45s + focus |

**63 → 46 sự kiện nguồn** trong cùng workload nếu chỉ thay publication, giảm **27,0%**; số bảng giảm 76,2% không có nghĩa message giảm 76,2%. `orders` vẫn chiếm 42/46 sự kiện còn lại. Không suy ra 0 ghi trong phiên order nghĩa là bảng đó không bao giờ ghi: lịch, chấm công và alerts có workload riêng. Hai ghi ca + một log refresh là theo phiên test 6 đơn, không phải định mức mỗi 6 đơn thực tế.

Cleanup theo UUID fixture, không theo wildcard branch khác: business rows/user/profile đã dọn, `session_replication_role=origin`, số trigger public bị disable = 0. Chỉ lúc dọn fixture bất biến mới dùng `SET LOCAL session_replication_role=replica` trong transaction; không tắt RLS. Refresh lại 9 MV sau cleanup để không giữ aggregate fixture. Runner lưu snapshot số liệu vào TEMP, không lưu bí mật/PII trong repo.

## Consumer và fallback trước khi prune

Repo không có `domain-tables.ts`/`query-map.ts` riêng: hai phần nằm trong `apps/web/src/realtime/query-keys.ts`.

| Dữ liệu gỡ / màn hình | Consumer được kiểm | Đường cập nhật sau prune |
|---|---|---|
| payments/invoices — thu ngân | CashierPage, query keys cashier-payments/cashier-invoices | Sự kiện orders invalidate 4 query keys KDS/order/payment/invoice, refetch active; 400ms coalescing |
| stock_levels — kho/dashboard | InventoryPage, ReportsDashboardPage | useRealtimeTables nhận alias từ orders; refresh snapshot + stock_shortages; polling bù thay đổi kho không gắn đơn |
| menu_items/categories — POS/menu | OrderPage, MenuManagePage | Domain ops polling invalidate order-menu/menu-items/menu-categories 30–45s và focus/online; mutation local vẫn invalidate ngay |
| punches/corrections/devices — chấm công | StaffAttendancePage, ManagerAttendancePage | Domain workforce poll 30–45s, focus/online; alerts vẫn stream cho manager |
| shifts/leaves/swaps — xếp lịch | ManagerSchedulePage, StaffShiftsPage | Domain workforce không subscribe bảng đã gỡ, callback polling/focus vẫn refetch cả màn |
| purchase_orders/stocktakes — kho | InventoryPage | Gộp callback vào ops; polling ops refresh full snapshot, không cần kênh workforce phụ |
| profiles/action-requests — admin nhân sự | AdminUsersPage | Domain admin polling/focus callback; không cần stream hồ sơ/PII |
| payroll_periods — lương | AdminPayrollPage | Domain admin polling/focus callback; không đổi guard AAL2/tiền/workflow |
| Kỳ lương vừa khóa — nhân viên | StaffPayslipsPage | Fallback riêng 45s + focus/online/visibility; không stream số tiền/phiếu lương |
| profiles/devices — chính user | RealtimeProvider + AuthProvider/StaffAttendancePage | Profile-changed qua polling/focus mỗi 45s; attendance chung workforce, không mở kênh self trống |
| report_refresh_log/cash_shifts/shortages | ReportsDashboardPage | Stream hoàn tất MV/ca/shortage; orders có paid/void mới gọi refreshReports có in-flight coalescing, không refresh MV mỗi bước bếp |

`resolveDomainTables` chỉ trả 5 bảng retained. `domainRefreshTables` giữ danh sách dữ liệu logic để fallback vẫn báo đúng domain, kể cả domain không còn channel. `useRefreshFallback` dùng ref callback mới nhất, focus/online/visibility debounce 400ms, không fetch khi tab ẩn/offline, clear timer/listener khi unmount, không overlap callback async. Chu kỳ 45s khi trạng thái channel connected, 30s khi mất/kết nối lại; self-profile 45s. Các bảng cố ý không stream vẫn cần polling ngay cả khi channel orders còn connected.

RealtimeManager coalesce theo domain và giữ cờ paid/void nếu sự kiện kế tiếp trong cùng cửa sổ thuộc đơn khác; invalidation một lần/key và callback một lần/batch. Reconnect resync + focus/poll bù sự kiện đã lỡ. 0019 không thay branch filter hoặc policy; role guard vẫn như trước.

Giới hạn: việc khóa/đổi quyền không còn được đẩy qua profiles realtime, UI nhìn thấy sau ≤45s khi tab hiện hoặc khi quay lại; API vẫn xác minh user/profile hiện hành mỗi request. Invoice ghi bằng RPC riêng sau payment có thể đến sau sự kiện orders; polling sẽ đối soát nếu refetch đầu tiên đến quá sớm. Ưu tiên một channel/thiết bị và toàn bộ optimistic cache là OPT-P4, chưa đánh dấu hoàn tất ở đây.

## Migration / kiểm chứng

- `0019_realtime_publication_prune.sql` đọc membership catalog trước DROP TABLE khỏi publication; không DROP đối tượng DB; không làm gì khi publication chưa tồn tại. Comment rollback ADD TABLE chứa đúng 16 former members và kiểm membership.
- SQL auth stub tạo publication để local vanilla PostgreSQL thực sự chạy nhánh publication của 0001/0006/0017/0019. Runner áp dụng lại 0019 mỗi lần tạo test DB để kiểm idempotency.
- `rls_realtime_pruning.sql`: assert đúng 5 thành viên, record_payment vẫn revoked, mọi public table còn RLS.
- Dev chạy 0019 hai lần trong transaction, so sánh định nghĩa/ACL 5 function nêu trên + 49 cờ RLS + 68 policy trước/sau bằng giá trị đầy đủ: không đổi; chỉ membership thay đổi.
- Không tự ghi lịch sử migration Supabase khi áp dụng SQL trực tiếp; deployment có chạy lại file vẫn idempotent.

## Hai sửa API đã duyệt

`GET /admin/users/export` ghi `ADMIN_EXPORT_USERS` trước gửi CSV, chỉ lưu actor + row_count/include_sensitive/total/truncated; không đưa hồ sơ/email/CCCD vào audit metadata. Nếu thiếu audit writer trả 503, writer lỗi trả lỗi server và không trả CSV. Giữ nguyên pagination hiện có, nhưng đánh dấu truncated trong audit khi chỉ xuất một trang.

Payroll helper đổi thành `requireManagerOrAdminWithAdminAal2`, comment ghi rõ manager chi nhánh rà giờ công không bị yêu cầu AAL2 tại API. Không đổi điều kiện role/AAL2 hay workflow. Thêm 2 API cases: export audit + fail-closed; manager passwordAuthAt cũ 1h vẫn POST/PATCH hợp lệ, vẫn 403 khi vượt role/branch hoặc thiếu AAL2 ở admin-users.

## Bundle: không đánh tráo dư địa từng route với tổng app

Giữ nguyên budget initial 200KB / mỗi route 250KB / toàn app 300KB gzip. Dùng Terser 5.51.4 (đã có qua toolchain, nay khai báo devDependency trực tiếp để npm ci tái lập), compress passes=2; không dùng unsafe compression và không đổi code nghiệp vụ. Build kiểm chứng hiện khoảng **185,1KB initial / 243,7KB route nặng nhất / 294,7KB toàn app**. Toàn app chỉ còn khoảng **5,3KB**, chưa đạt dư địa 15KB nếu hiểu trên budget tổng.

Đã build thử trong TEMP, không áp dụng cấu hình tách này vào app: chunk `feature-admin` hiện 22,00KB gzip có thể chia `feature-admin-users` 13,30KB, `feature-admin-payroll` 3,21KB, phần admin khác 8,65KB. Đo cả static dependency graph: route payroll **231,6 → 212,8KB**, giảm khoảng **18,8KB**, tạo dư địa route >15KB cho OPT-P4/P5. Tổng app ở probe lại **297,87KB**, vì thêm ranh giới chunk và giảm hiệu quả gzip.

Vì vậy đề xuất tách nhóm AdminPayrollPage/StaffPayslipsPage khỏi AdminUsersPage/EmployeeDetailPanel/BulkImportPanel để giảm tải khi chuyển trang ở OPT-P5; không gọi đó là giảm tổng bundle. Muốn có 15KB dưới budget tổng cần giảm thêm khoảng **9,7KB** code/dependency, ưu tiên đo `vendor-supabase` ~57,8KB và `app-core` ~28,8KB (cách import client/context), không chỉ tách file hoặc nới threshold. Chưa cam kết phần giảm tổng chưa đo được.

## Ước tính Realtime/tháng — 1 quán, 10 thiết bị

Đây là mô hình có giả định, không phải số đo billing. Giả định 300 đơn/ngày × 30 ngày = 9.000 đơn, 1 nguyên liệu/đơn, đa số có đủ tồn, 1 invoice/đơn; tối đa 10 subscriber phù hợp RLS cho mỗi sự kiện, 1 channel tương ứng/table/device. Mỗi đơn trước prune: 7 orders + 1 payments + 1 invoices + 1 stock_levels = 10 events; sau còn 7 orders. Các message trả cho role không đủ quyền thực tế thấp hơn mô hình này.

| Nguồn | Giả định | Trước | Sau |
|---|---|---:|---:|
| Đơn đầy đủ tồn | 9.000 × events/đơn × 10 | 900.000 | 630.000 |
| report_refresh_log | Một dashboard refresh/đơn + một lần đóng ca/ngày, đều fan-out tối đa 10 | 90.300 | 90.300 |
| cash_shifts | 1 mở + 1 đóng/ngày × 30 × 10 | 600 | 600 |
| alerts | 5/ngày × 30 × 10 | 1.500 | 1.500 |
| stock_shortages | 1% đơn có thiếu × 10 | 900 | 900 |
| Dữ liệu chấm công/lịch/master/profile đã gỡ | Giả định 200 ghi/ngày × 30 × 10 | 60.000 | 0 |
| **Tổng** | | **1.053.300** | **723.300** |

Giảm khoảng **31,3%** theo giả định này. Sau tối ưu ~36,2% hạn mức 2M message/tháng do người dùng cung cấp, thấp hơn ngưỡng 70% = 1,4M. Chưa tính Presence/Broadcast/heartbeat hay reconnect/resync và thay đổi số subscriber; đây không phải cam kết quota/egress. Polling chuyển tải sang HTTP; OPT-P3/P4 phải tiếp tục đo request/egress và subscriber thực tế. `orders` 7 ghi/đơn vẫn là nút thắt; không cam kết 50–100 VUs trên Free.

## Kết quả test và điểm dừng

`npm run ci` PASS: web **180/180**, API **98/98**, scripts **69/69**, SQL **556 assertions + concurrency**, RLS **49/49**, lint/typecheck/audit/gitleaks/build/bundle. Web kiểm retained allowlist, order→payments/invoices, coalescing đa bảng, cờ paid/void, focus/online/visibility, không fetch tab ẩn và cleanup. Kiểm chứng trên DB test tạm cách ly mạng; không dùng dev cho runner CI.

Dừng sau OPT-P2. Không tự làm OPT-P3/P4/P5/P6. Retention audit_log chờ kế toán/luật sư; không thêm lịch xóa và không chọn số ngày.
