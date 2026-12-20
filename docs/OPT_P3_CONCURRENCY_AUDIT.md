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

## Bước 3: API RTT và giới hạn

Fastify keyGenerator lấy actor.id từ verifier sau xác minh, fallback IP khi thiếu/invalid/inactive; không dùng JWT claim chưa verify làm quyền/rate key. trustProxy vẫn lấy từ cấu hình CIDR đã xác minh (không bật true mù quáng). Hai user cùng IP có bucket độc lập; admin/export vẫn giữ threshold riêng, summary tăng120/min/user. POS/KDS gọi Supabase PostgREST trực tiếp, không có endpoint Fastify để gắn rate-limit POS giả; client write queue2 giới hạn request, Supabase vẫn áp dụng giới hạn nền tảng.

Cache verifier theo SHA-256(token), tối đa1000 entry, TTL5s không vượt JWT exp; không cache invalid/inactive. Coalesce verifier cùng token đang bay. 401/403 xóa entry; lifecycle ghi admin-users thành công (force-logout/suspend/lock/update/offboard/reset) clear cache và hủy generation đang bay. Đổi trạng thái bên ngoài API có thể trễ tối đa5s; UI vẫn profile polling45s. Cache RAM không đồng bộ giữa replicas: mọi replica hết TTL≤5s. Không log token/hash/PII.

Miss cache: parse sub chỉ để speculative profile read chạy song song auth.getUser; chỉ dùng profile nếu sub bằng user.id đã verify. Không dùng claims tự khai để cấp quyền. Đây là 2 request song song (~1 RTT mạng), không phải một SQL/RPC mới; vẫn kiểm Auth server. Token opaque dùng đường kiểm tuần tự như trước.

listOrders limit50; KDS chỉ lấy cột hiển thị/trạng thái/items + menu_items(name), giữ join name vì UI cần tên món; không bỏ join cần thiết để đổi UX thành mã UUID. Cashier giữ đầy đủ cột cần receipt. cash_shifts thay select* bằng explicit columns. Inventory snapshot còn select* cho nhiều loại record: cần phân trang/thiết kế snapshot RPC sau khi đo, không tự sửa FEFO/BQGQ ở bước này.

API chỉ dùng supabase-js/PostgREST, không có pool pg trực tiếp: Supavisor6543/pool≤10 **không áp dụng** cho runtime API. pg trong scripts đo tải/migration chỉ dùng một PgClient, không phải pool app.

Bước3 CI PASS:183web/100API/70scripts/563SQL +3 concurrency groups,RLS50; bundle186,8/236,8/299,6KB. Test mới: coalesced verified token TTL/expiry/user-token eviction; hai verified user chung IP không chặn lẫn nhau. Không cam kết thu hồi tức thì trên replica khác trước5s.

## Bước 4: stepped load và thundering herd

`tests/perf/run-stepped-load.mjs` mặc định chỉ chạy 5→10→20 VU, mỗi bậc 60 giây; 50/100 VU cần cờ `LOAD_ALLOW_HIGH_VUS=1`. Runner tạo marker cooldown 30 phút, chỉ dùng branch `loadtest_branch_<runId>`, chạy herd trước các bậc tải và dọn theo đúng branch id.

Một lần chạy duy nhất `mxvqn9aq_e0d5` (11:03:53–11:08:07 UTC) đạt:

| VU | p95 HTTP | 5xx/mạng | DB peak | Realtime kết nối | RT delivery p95 |
|---:|---:|---:|---:|---:|---:|
| 5 | 782,13ms | 0/0 | 26/60 | 5/5 | 24.615,70ms |
| 10 | 567,16ms | 0/0 | 20/60 | 10/10 | 23.608,63ms |
| 20 | 584,73ms | 0/0 | 25/60 | 20/20 | 20.428,61ms |

20 client đồng thời cho `submit_order`, `advance_order`, `pay_and_complete_order`, `receive_goods`, `punch` đều 20/20 HTTP 2xx; invariant một order/một payment/một punch/một receive và tồn không âm đều `true`. Cleanup xác nhận `branches=0`, `orders=0`, `profiles=0`, `extraLeftovers=0`, `authUsers=0`, 9/9 immutable trigger enabled. Raw evidence: `tmp/LOAD_TEST_REPORT_V2.json`; báo cáo: `docs/LOAD_TEST_REPORT_V2.md`.

Tiêu chí OPT-P3: sustained20, zero5xx, connectionsUnder42, herd và cleanup đều `true`. Rủi ro còn lại là Realtime delivery p95 vẫn 20,43 giây ở 20 VU dù HTTP p95 đạt SLA; egress/fan-out cần đo lại khi đổi region/gói. RTT khoảng 240ms tới eu-west-1 là giới hạn vùng mạng. Không chạy 50/100 VU trong lần này theo quyết định đã duyệt.
