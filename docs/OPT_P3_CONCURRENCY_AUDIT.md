# OPT-P3 — UPDATE và tính đồng thời

## Bước 1: 6 UPDATE trên orders

Một đơn 1 món dùng RPC hiện hành tạo 1 INSERT và **6 UPDATE**, không phải 6 touch trùng:

| Lần | Nguồn | Thay đổi / lý do giữ |
|---|---|---|
| 1 | order_items_total AFTER INSERT → app.order_total (0001:133) | Tổng tiền tính lại từ giá server và qty |
| 2 | submit_order cuối transaction (0004:393) | open→sent sau khi đã ghi đủ items |
| 3 | advance_order preparing | sent→preparing |
| 4 | advance_order ready | preparing→ready |
| 5 | advance_order served | ready→served |
| 6 | pay_and_complete_order (0014:409) | served→paid cùng payment/kho/shortage nguyên tử |

save_invoice_result chỉ SELECT orders FOR UPDATE để kiểm paid, không UPDATE orders. orders_before_insert/updated_at không sinh UPDATE riêng. Trigger updated_at nếu có chỉ sửa NEW trong cùng câu ghi. Đơn N món có N lần order_total; muốn đổi thành statement-level aggregation/bỏ trạng thái trung gian có rủi ro trigger/audit/consumer trực tiếp order_items nên **không tự sửa**. Giữ toàn bộ cập nhật nghiệp vụ.

## Chống refresh dồn dập

0020_fast_refresh_window: bảng RLS report_refresh_windows, không cấp quyền client, cache kết quả 45s/scope branch (Admin=all). public.refresh_report_views_fast dùng cùng global advisory transaction lock với fast MV để tránh các client đạp nhau; gọi implementation dirty-check đã có. Không sửa payment/stock/policy. Năm session authenticated cùng gọi phải nhận 1 refresh log; runner SQL chạy kiểm tra thật.

Automatic dashboard refresh dùng /reports/refresh?fast_only=true; thao tác Làm mới thủ công vẫn full refresh 9 MV và giữ hành vi trước. Bỏ qua một refresh tự động trong cửa sổ 45s làm số liệu MV tạm cũ tối đa cửa sổ; không ảnh hưởng ghi nhận giao dịch. Các request POST API vẫn có role guard. Không dùng browser timer làm nguồn giới hạn toàn cục.

Đánh số: 0020 dành cho gate Bước 1; nếu Bước 2 cần migration mới sẽ dùng số kế tiếp 0021, không sửa migration 0020 đã áp dụng.

Kiểm chứng Bước 1: 5 session authenticated cùng gọi → đúng 1 refresh log, 0 worker lỗi. CI 180 web/98 API/70 scripts, 559 SQL assertions + inventory/refresh concurrency, RLS50/50, build initial185,2KB/route235,1KB/total297,9KB PASS. 0020 đã áp dụng dev. Một lần test:db và CI chạy chồng trên cùng DB test đã gây lỗi fixture; lần chính thức dùng DB_TEST_NAME riêng và chạy tuần tự, không nới test.
