# Báo cáo kiểm thử Live (FIX-LOGIN + E2E-LIVE)

- **Ngày chạy:** 2026-12-18 · **Môi trường:** Supabase Cloud thật (ref `ojvr…`) + Vite (`localhost:5173`) + Fastify (`127.0.0.1:3001`) + Playwright Chromium headless.
- **Chẩn đoán (`npm run diagnose:live`):** `14/14 PASS` (`.env` khớp biến `VITE_*`, clock skew 3s, 10/10 migration & 11/11 RPC lõi tồn tại).
- **CI (`npm run ci`):** PASS toàn bộ (`lint`, `typecheck`, 225 unit tests, toàn bộ DB RLS tests, 44/44 `check:rls`, `audit:prod` 0 lỗ hổng, `check:secrets` + `gitleaks` 0 leak, `build`, `check:bundle`).

| Chức năng | Trạng thái | Lỗi gốc phát hiện | Đã sửa gì |
|---|---|---|---|
| **Auth (Web + MFA)** | **PASS** (6/6) | 1) `enrollTotp()` tạo factor tên cố định `"Cafe ERP"` không dọn factor `unverified` cũ & không chống gọi song song (`React.StrictMode` / reload `/mfa`) → Supabase trả `422 mfa_factor_name_conflict`, khóa vĩnh viễn Admin/Manager. 2) `vite.config.ts` gọi `loadEnv(mode, process.cwd())` nên sai thư mục khi chạy từ root → CSP `connect-src` không nhận `VITE_SUPABASE_URL` từ `apps/web/.env`. | 1) `apps/web/src/auth/supabase-auth-client.ts`: dọn factor TOTP `unverified` cũ + gộp request `enrollTotp()` đang chạy song song (+2 unit tests). 2) `apps/web/vite.config.ts`: đọc `.env` theo thư mục `apps/web` và bỏ URL cứng. |
| **RBAC & RLS** | **PASS** (3/3) | Không có lỗi DB/RLS. | Xác minh live: `anon` bị chặn 7 bảng; `staff` không tự nâng `role`/`branch_id`; cô lập CN1/CN2. |
| **Menu** | **PASS** (1/1) | Không có lỗi. | Xác minh live: manager tạo/sửa/ẩn món; staff chỉ đọc, bị chặn sửa giá. |
| **Order / KDS / Cash** | **PASS** (1/1) | Không có lỗi (`payment_method` dùng `cash`/`vietqr`). | Xác minh live: `client_key` chống trùng, KDS Realtime **721ms** (<1s), `advance_order`, thanh toán + hủy cần lý do/manager, mở/đóng ca két. |
| **Chấm công** | **PASS** (1/1) | Không có lỗi. | Xác minh live: `register_device`, `punch` Vào/Ra, chặn ngoài geofence/thiết bị lạ/punch lặp, giờ server (lệch 4s), cô lập RLS. |
| **Lịch làm việc** | **PASS** (1/1) | Không có lỗi. | Xác minh live: `save_shift`, `btree_gist` chặn trùng ca, `publish_week_shifts`, `request_leave`, `request_shift_swap`. |
| **Kho (FEFO)** | **PASS** (1/1) | Không có lỗi. | Xác minh live: nhập 35g, 2 đơn đồng thời ×20g chỉ 1 thành công (không âm kho), hao hụt cần lý do, `stock_levels` (10g) = tổng `stock_movements`. |
| **Lương** | **PASS** (1/1) | Không có lỗi. | Xác minh live: staff chỉ thấy phiếu mình, manager không đọc được lương, kỳ `locked` bất biến. |
| **Báo cáo & Export** | **PASS** (1/1) | Không có lỗi. | Xác minh live: `report_revenue_daily` (156.000đ) = tổng `payments`, staff bị chặn, `/reports/export` AAL1→403 / AAL2→200. |
| **Audit log** | **PASS** (1/1) | Không có lỗi. | Xác minh live: 50 dòng `audit_log` sinh ra trên 20 thực thể. |
| **Dọn dẹp `e2e_`** | **SKIP** (0→48 dòng khóa bởi trigger) | Trigger bất biến tài chính (`cash_shifts`/`payments cannot be deleted`) chặn xóa qua REST `service_role`; `.env` chưa có `LIVE_DATABASE_URL` tới Postgres Cloud. | `scripts/cleanup-e2e.mjs` hỗ trợ xóa trọn gói qua `LIVE_DATABASE_URL` (transaction `e2e_`-only); giữ nguyên trigger bảo mật. |

### Việc cần làm trên Supabase Dashboard trước khi đổi key
1. **Authentication → Sign In / Providers → Email:** tắt **Allow new users to sign up** (`disable_signup = true`, hiện đang `false`).
2. **Authentication → URL Configuration:** đặt **Site URL** & **Redirect URLs** gồm `http://localhost:5173` và domain thật.
3. **Dọn nốt bản ghi `e2e_` khóa bởi trigger tài chính:** thêm `LIVE_DATABASE_URL` (Session Pooler URI) vào `.env` rồi chạy `npm run cleanup:e2e` (đếm = 0), hoặc xóa trong Supabase SQL Editor.
