# OPT-P3 — LOAD TEST REPORT V2

## Phạm vi và cách chạy

- **Một lần chạy duy nhất:** `mxvqn9aq_e0d5`, 2026-12-20 11:03:53–11:08:07 UTC.
- **Môi trường:** Supabase Dev `aws-0-eu-west-1`, PostgreSQL 17.12, Shared CPU, `max_connections=60`; Fastify API production build chạy tại `127.0.0.1:3099`.
- **Bậc mặc định:** 5 → 10 → 20 VU, mỗi bậc 60 giây, cooldown 4 giây. Bậc 50/100 chỉ bật khi truyền rõ `LOAD_ALLOW_HIGH_VUS=1`.
- **Cô lập:** branch `loadtest_branch_mxvqn9aq_e0d5`, hai user synthetic, menu/kho/ca két synthetic. Script tạo marker cooldown 30 phút và không quét/xóa branch của run khác.
- **Kịch bản:** POS/menu, submit và advance order, KDS, đọc kho/chấm công/dashboard, reports summary, login giới hạn, Realtime orders; herd chạy riêng cho submit/advance/pay/receive/punch.

## Kết quả

| VU | Thời gian thực (s) | Requests | RPS | p50 (ms) | p95 (ms) | p99 (ms) | 5xx/mạng | DB peak (60) | Realtime kết nối | RT msg/s | RT delivery p95 (ms) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 5 | 61,73 | 412 | 6,67 | 275,25 | 782,13 | 1.241,15 | 0 / 0 | 26 | 5/5 | 19,04 | 24.615,70 |
| 10 | 60,54 | 823 | 13,59 | 278,88 | 567,16 | 1.062,65 | 0 / 0 | 20 | 10/10 | 76,15 | 23.608,63 |
| 20 | 60,78 | 1.652 | 27,18 | 281,44 | 584,73 | 942,75 | 0 / 0 | 25 | 20/20 | 353,09 | 20.428,61 |

Kết quả 20 VU đạt tiêu chí sustained p95 < 1,5 giây, không có 5xx/lỗi mạng và DB peak < 42. Tất cả request trong ba bậc đều trả HTTP 200. API process peak CPU/RSS lần lượt là 14,09%/93,08 MB, 6,24%/94,93 MB và 10,86%/98,45 MB.

### Thundering herd

20 client đồng thời cho mỗi thao tác, cùng idempotency key khi đó là một ý định chung:

| Thao tác | HTTP 2xx | p95 (ms) |
|---|---:|---:|
| `submit_order` | 20/20 | 1.145,83 |
| `advance_order` | 20/20 | 885,37 |
| `pay_and_complete_order` | 20/20 | 864,81 |
| `receive_goods` | 20/20 | 854,85 |
| `punch` | 20/20 | 881,28 |

Invariant sau herd: một order, một payment, một punch, một lần nhận hàng, tồn không âm; `error5xx=0`. Kết quả này bổ sung cho SQL herd 22 case × 3 worker ở B2.

### Cleanup và trigger

`leftover.branches=0`, `leftover.orders=0`, `leftover.profiles=0`, `extraLeftovers=0`, `authUsers=0`; cả 9/9 trigger bất biến vẫn enabled. JSON thô được ghi tại `tmp/LOAD_TEST_REPORT_V2.json`; marker cooldown nằm trong thư mục tạm để chặn chạy lại sớm.

## So sánh với `docs/LOAD_TEST_REPORT.md`

| Bậc | Báo cáo cũ Run 2 p95 | V2 p95 | Nhận xét |
|---:|---:|---:|---|
| 5 VU | 2.251,41 ms | 782,13 ms | thấp hơn trong lần chạy hiện tại |
| 10 VU | 826,01 ms | 567,16 ms | thấp hơn trong lần chạy hiện tại |
| 20 VU | 13.835,79 ms | 584,73 ms | lần cũ bị throttle burst credit; không suy ra toàn bộ chênh lệch chỉ do code |

Hai báo cáo chạy ở thời điểm và trạng thái burst credit khác nhau, vì vậy bảng trên là so sánh quan sát, không phải benchmark nhân quả. V2 không chạy 50/100 VU theo quyết định OPT-P3.

## Yêu cầu → Đã làm → Bằng chứng → Rủi ro còn lại

| Yêu cầu | Đã làm | Bằng chứng | Rủi ro còn lại |
|---|---|---|---|
| 5→10→20 VU, 20 VU p95 <1,5s | Đạt | Bảng kết quả; `criteria.sustained20=true` | Chỉ một lần chạy, chưa đại diện mọi thời điểm burst credit |
| 0 lỗi 5xx, DB <42/60 | Đạt | 0/0 ở mọi bậc; peak 26/20/25 | Pooler/Realtime nền tảng có thể dao động ngoài phiên đo |
| Thundering herd không trùng | Đạt | 5 nhóm ×20 client, invariant đều true | Không bao phủ 50/100 VU vì đã tắt mặc định |
| Dọn sạch và 9 trigger | Đạt | cleanup 0 leftover, 9/9 trigger | Chỉ xác minh branch fixture của run này |
| Bundle budget OPT-P3 | Đạt | CI: initial 186,8 KB; route lớn nhất 236,8 KB; tổng 299,6 KB / 330 KB | Còn khoảng 15 KB dư địa tổng; OPT-P4/P5 chưa làm |

Realtime orders vẫn nhận đủ kết nối nhưng delivery p95 20,43 giây ở 20 VU, cho thấy fan-out/backlog cần theo dõi khi nhiều thiết bị cùng mở KDS. HTTP p95 đạt SLA không đồng nghĩa Realtime delivery đạt SLA tương tự.

RTT khoảng 240 ms từ eu-west-1 là giới hạn vùng mạng, không sửa được bằng code; muốn giảm cần đổi region hoặc gói. Không thay đổi `pay_and_complete_order`, FEFO/BQGQ hay RLS trong bước này.

## OPT-P4 B1 — hiệu chỉnh lại delivery p95

Các số RT delivery 20–24 giây ở phần trên **không phải** latency INSERT. Runner cũ đặt mốc từ lúc gọi `submit_order` nhưng ghi mọi `orders` callback, gồm UPDATE `preparing/ready/served/paid`, vào cùng mẫu. Một UPDATE muộn vì thế bị tính như event tạo đơn. Runner cũ cũng không lưu `commit_timestamp` DB và không kiểm clock skew.

Đã chạy đúng một phiên Realtime-only `mxvrqq6e_4610` (2026-12-20 11:34:35–11:38:59 UTC), gồm nhịp gần 1 đơn/phút/VU rồi nhịp test 1 đơn/giây/VU. Mỗi pha đo 9 lần `SELECT clock_timestamp()` trước/sau. Offset trung vị DB-local khoảng **−2.755 giây** (DB chậm hơn máy), được đưa vào công thức `local_receive - db_commit + offset`; chỉ tính INSERT đầu tiên của mỗi order.

| Nhịp | VU | Đơn | Event / coverage | p50 hiệu chỉnh | p95 hiệu chỉnh |
|---|---:|---:|---:|---:|---:|
| ~1 đơn/phút/VU | 5 | 5 | 5/5 (100%) | 552,11ms | 1.283,11ms |
| ~1 đơn/phút/VU | 10 | 10 | 10/10 (100%) | 423,54ms | 653,04ms |
| Tốc độ test 1 đơn/s/VU | 5 | 126 | 126/126 (100%) | 408,10ms | 654,10ms |
| Tốc độ test 1 đơn/s/VU | 10 | 261 | 261/261 (100%) | 383,11ms | 657,11ms |

**Kết luận B1:** lỗi nằm ở phép đo, không phải hệ thống Realtime. E2E hai trình duyệt 0,5–0,7 giây phù hợp với p50/p95 mới; không sửa fan-out hay đăng ký channel. `run-stepped-load.mjs` nay chỉ ghép event INSERT đầu tiên theo `id/client_key` và dùng `commit_timestamp`. Raw evidence: `tmp/OPT_P4_REALTIME_CALIBRATION.json`; cleanup `branches/orders/profiles/auth_users = 0`.

## OPT-P4 B2 — không còn refresh thủ công

Đã rà toàn bộ UI bằng grep. Nút **Làm mới** ở Audit Log, Chi nhánh, Nhân sự, Cài đặt, Kho và **Làm mới số liệu** ở dashboard đã được bỏ. Không có `F5` hoặc `location.reload()` trong luồng nghiệp vụ; màn hình nào cần dữ liệu mới đều có Realtime hoặc fallback visible polling 45 giây kèm focus/online.

`BackgroundSyncIndicator` hiển thị “Đang đồng bộ…” nhỏ khi fallback refetch chạy. Các trang hiển thị `Tự cập nhật · hh:mm:ss` hoặc `Cập nhật hh:mm:ss`; tab ẩn dừng timer, focus/online chạy catch-up. `Thử lại` chỉ giữ cho trạng thái lỗi để người dùng khôi phục request thất bại.

## OPT-P4 B3 — chống ghi đè order/KDS bằng response cũ

KDS và cashier orders nay merge theo `id` và `updatedAt`. Refetch, event Realtime và kết quả mutation đều bỏ qua dòng có timestamp cũ hơn cache; các dòng mới vẫn được hợp nhất thay vì thay cả mảng. Test `order-merge.test.ts` xác nhận hai response về ngược thứ tự vẫn giữ trạng thái mới nhất; KDS E2E 5/5 tiếp tục xanh.

## OPT-P4 B4 — write guard audit

Toàn bộ feature client được bọc `guardWriteClient`; các RPC giao dịch và `run_data_retention_job` đi qua `execute_guarded_action`, còn CRUD PostgREST/API được coalesce và giữ RLS/state guard. Ma trận đầy đủ, danh sách rủi ro và bằng chứng 5 click → 1 request nằm ở `docs/OPT_P4_WRITE_GUARD_AUDIT.md`.
