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

## Bước 2: Ma trận ý định ghi

0021 thêm execute_guarded_action với whitelist, active role guard, payload/branch/role hash, advisory lock theo actor/action/UUID và UNIQUE key tại idempotency_keys hiện hữu. RPC bên trong giữ nguyên kiểm quyền/khóa dòng/FEFO/BQGQ/thanh toán. Replay cùng UUID nhưng payload khác bị từ chối; kết quả có lỗi sẽ rollback cả intent, không lưu thành thành công. Không cho client đọc idempotency_keys.

Client bọc mọi feature client ở main.tsx: coalescing theo user+method+payload ngay từ lời gọi đầu tiên. RPC ghi được chuyển qua guardSupabase, UUID sinh đúng một lần trong run, queue tối đa2; retry 250/500/1000ms + jitter cho 429/5xx/network và chỉ các RPC có wrapper. API/table mutation chưa có durable idempotency chỉ coalesce tại client, không tự retry. Button dùng useGuardedAction, disabled/aria-busy/spinner cho nút vừa bấm. Ghi auth dùng client riêng; không đưa password vào action log hay retry.

| Thao tác | Idempotency | Khóa/guard hiện hữu | Hai lần đồng thời / hậu quả | Test |
|---|---|---|---|---|
| submit_order | p_client_key UNIQUE + intent UUID | Catch unique_violation, branch check | 1 order | 3 SQL workers + order herd |
| advance_order | intent UUID, cùng trạng thái trả current row | FOR UPDATE, transition matrix | Không skip trạng thái; distinct UUID cùng p_to nhận current | 3 workers mỗi preparing/ready/served |
| pay_and_complete_order | p_idempotency_key + intent UUID | FOR UPDATE order, FOR SHARE cash shift | 1 payment/kho deduction | 3 workers + inventory2session |
| create_purchase_order | intent UUID | Manager/branch/supplier/item validation | 1 PO/dòng | 3 workers |
| receive_goods | intent UUID | Lock PO/lines/stock; qty remaining | 1 lần nhận/không cộng tồn hai lần | 3 workers |
| record_waste | intent UUID | Lock stock + FEFO, không âm | 1 lần trừ kho | 3 workers |
| create_stocktake | intent UUID | Snapshot mức tồn/branch | 1 phiếu | 3 workers |
| approve_stocktake | intent UUID | Lock phiếu/trạng thái/quyền ngưỡng | 1 điều chỉnh tồn | 3 workers |
| transfer/resolve_stock_shortage | intent UUID | Lock nguyên liệu/branch hoặc trạng thái shortage | Replay cùng intent không làm hai lần | Existing SQL inventory/shortage tests + shared dispatcher |
| register_device | intent UUID | Lock profile, active-device lookup | 1 đăng ký | 3 workers |
| punch | intent UUID | Lock/profile/device, duplicate/time/server guard | 1 punch | 3 workers |
| request_leave | intent UUID | User/branch/date validation | 1 leave request | 3 workers |
| request_shift_swap | intent UUID | Shift owner/published/branch checks | 1 swap request | 3 workers |
| save_shift | intent UUID | Lock existing + exclusion overlap | 1 ca mới | 3 workers |
| publish_week_shifts | intent UUID | Manager/branch + status draft filter | Chỉ draft→published | 3 workers |
| copy_previous_week_shifts | intent UUID | Manager/branch + lịch/exclusion checks | 1 lần sao chép | 3 workers |
| open_cash_shift | intent UUID | Active actor/branch validation | 1 ca cho cùng ý định; khác ý định vẫn giữ nghiệp vụ cũ | 3 workers |
| close/approve_cash_shift | intent UUID | FOR UPDATE shift, status guard | 1 close/approve; lần lặp nhận kết quả đã lưu | 3 workers mỗi action |
| save_invoice_result | intent UUID | Lock order/invoice, paid/issued guard | Không ghi hai hóa đơn cho cùng ý định | Existing payment/invoice SQL + dispatcher |
| review_device/correction/alert, cancel/review leave/swap/shift, delete_draft_shift | intent UUID | Existing owner/branch/status checks | Không lặp hiệu ứng cùng ý định | Existing RLS suites + shared dispatcher |
| Menu/category, template/availability, consents/data request (direct PostgREST) | Client coalescing; existing UNIQUE nếu schema có | RLS giữ nguyên | Bấm lặp cùng client 1 request; không retry tự động khi response mất | guardWriteClient + guarded button tests; không cam kết dedupe hai ý định độc lập |
| Admin create/update/lifecycle/import/settings/export; payroll writes; privacy retention | Client coalescing; API email uniqueness/state guards | API role/AAL2/audit, payroll locked guard | Client gửi1; thao tác không durable-safe không retry | API suites + guarded button test |

Ý định độc lập với UUID khác vẫn là hai lệnh nghiệp vụ hợp lệ: không dedupe theo payload vĩnh viễn (hai lần nhận cùng số lượng có thể là hai chuyến hàng thật). Client cũ gọi RPC trực tiếp không nhận bảo vệ intent mới; cần dùng bản app mới. Publish/copy/stocktake/shift không bị đổi semantics để tránh hợp nhất hai ý định độc lập. Ledger không được sửa ngoài RPC gốc.

Kết quả cuối Bước 2: 22 herd cases ×3 SQL worker đều trả cùng kết quả, 0 worker lỗi, invariant không trùng order/payment/leave/punch/swap và tồn không âm. CI183web/98API/70scripts,563SQL + stock/refresh/guard concurrency, RLS50 PASS; bundle186,7KB initial/236,6KB route/299,5KB total. 0021 đã áp dụng dev. Snapshot raw hội tụ intent do SQL runner xác minh, không suy từ regex.
