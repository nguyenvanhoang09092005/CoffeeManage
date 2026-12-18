# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P7
- **Task kế tiếp (đúng 1 việc):** Dựng module Lương (hợp đồng theo ngày hiệu lực, kỳ lương `draft→reviewed→approved→locked`, tính lương thuần tất định ở `apps/api` đọc `legal_params` + golden tests, phiếu lương cá nhân + PDF + duyệt AAL2)
- Cập nhật lần cuối: 2026-12-18
- Dở dang (nếu có): —

## Checklist phase
- [x] P0 Khởi tạo, CI, env mẫu, gitleaks
- [x] P1 Schema + RLS + Auth + MFA + audit + sửa lỗi rà soát P1 (`p1-fix-done`)
- [x] P2 Design system + khung app + PWA (`p2-done`)
- [x] P3 Menu + order + màn pha chế realtime + thanh toán (`p3-done`)
- [x] P4 Chấm công (`p4-done`)
- [x] P5 Xếp lịch / nghỉ phép (`p5-done`)
- [x] P6 Kho (`p6-done`)
- [ ] P7 Lương
- [ ] P8 Báo cáo + hóa đơn điện tử adapter
- [ ] P9 Hardening + pháp lý
- [ ] P10 Deploy + backup + UAT

## Quyết định đã chốt (không hỏi lại)
- Stack: React+Vite+TS / Supabase (Postgres, Auth, Realtime, RLS) / Fastify mỏng / Cloudinary (menu) + Supabase Storage private (nhân sự).
- Tiền: int VND. Giờ: UTC lưu, hiển thị Asia/Ho_Chi_Minh. Tham số luật ở `legal_params` (`needs_verification = true` nếu chưa xác minh).
- Monorepo: npm workspaces (`apps/web`, `apps/api`), Vitest, ESLint flat config, Zod v4 (`^4.6.7`, `zod/v4-mini` ở web), GitHub Actions ghim SHA.
- Auth: tắt signup công khai, mật khẩu ≥12, JWT 900s, MFA TOTP. Admin API (`/admin/users`) buộc `admin`+`aal2`+`amr.password` ≤5p.
- CI mặc định fail-closed cho `test:db` và `gitleaks`; chỉ bỏ qua cục bộ khi truyền `SKIP_DB_TESTS=1` / `SKIP_GITLEAKS=1`.
- UI/PWA (P2): `design-system/MASTER.md`, Tailwind v4 + shadcn/ui, lazy routes, PWA `prompt`, CSP chặt, cấm `dangerouslySetInnerHTML`.
- P3 Order/KDS/Thanh toán: `0004_order_kds_payments.sql`; `submit_order` idempotent; `advance_order` buộc payment khi `paid` và manager+lý do khi `void`; Cloudinary ký SHA-1 ở API; IndexedDB offline; VietQR nội bộ; `MockInvoiceProvider`.
- P4 Chấm công: `0005_attendance.sql`; 5 bảng chỉ ghi qua RPC `security definer`; `punch()` giờ server, Haversine geofence, thiết bị active, trả JSONB `{accepted,reject_reason}`; selfie MẶC ĐỊNH TẮT; chuẩn 480p/ngày chờ P7.
- P5 Xếp lịch/nghỉ phép/đổi ca: `0006_scheduling.sql`; `btree_gist`, 5 bảng + RLS + audit + Realtime; `legal_params` key `working_time_rules` (`needs_verification=true`, cảnh báo mềm); `list_branch_coworkers()` không lộ `phone`; đổi ca `published` cần lý do ≥3 ký tự; `review_shift_swap()` dùng `DEFERRABLE` → `IMMEDIATE`.
- P6 Kho: `0007_inventory.sql` (vì P5 đã dùng `0006`); 12 bảng kho + RLS + audit; `stock_movements` bất biến + `stock_levels` (`qty_base>=0`, SELECT-only); RPC khóa dòng `FOR UPDATE` (`create_purchase_order`, `receive_goods`, `record_waste`, `transfer`, `create_stocktake`, `approve_stocktake`); xuất FEFO, giá vốn bình quân gia quyền int VND; tự trừ kho theo công thức khi đơn chuyển `paid`, `paid -> void` sinh bút toán ngược `in_void`; kiểm kê chênh lệch ≥500.000đ cần Admin duyệt.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high; dùng `zod ^4.6.7`, `z.guid()` tương thích seed; chuyển đồng bộ toàn bộ `apps/web` sang `zod/v4-mini` mới loại hẳn `zod` full khỏi bundle (giảm `vendor-zod` từ 24.2 → 8.4 KB gzip; initial JS 179.7 KB, total 240.2 KB).
- Auth stub Postgres thuần cần `service_role` (`bypassrls`), `grant usage on schema auth` và `grant execute` cho `auth.uid()`/`auth.jwt()`.
- Fastify v5: route có `config.rateLimit` đăng ký trong plugin con sau `@fastify/rate-limit`; `errorResponseBuilder` giữ `statusCode`.
- SQL RLS tests: bọc `count(*)=N and bool_and(...)` + `-- @expect-pass: N`; `rls_system_legal_mfa.sql` kiểm `overtime_rules = '{}'` nên P5 dùng `working_time_rules`.
- Trong Postgres, raise exception rollback `INSERT INTO alerts` nên `punch()` trả `accepted=false`; đổi ca 2 chiều dùng `EXCLUDE DEFERRABLE`; test đồng thời 2 kết nối trừ kho dùng `pg_advisory_lock`/`pg_advisory_lock_shared` để đua khóa dòng `FOR UPDATE` tất định.
- Vitest (`globals: false`) cần `afterEach(() => cleanup())` và `configure({ asyncUtilTimeout: 3000 })` trong `test-setup.ts`.

## Lệnh hay dùng
- `npm run ci` · `npm run test:db` · `npm run check:lhci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `python -m graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- [P8] Cấu hình tài khoản ngân hàng VietQR theo chi nhánh và tích hợp nhà cung cấp HĐĐT thật vào `InvoiceProvider`.
- [P9] Rate-limit và khóa tạm theo tài khoản trên `/admin/*` và đăng nhập; bật HIBP; mở rộng integration test cho `createSupabaseAdminClients`.

## Vấn đề mở cần người dùng quyết
- Kế toán xác nhận các tham số `needs_verification = true` trong `legal_params` (`working_time_rules`, lương tối thiểu vùng IV 2027, BHXH, thuế TNCN, OT, thời hạn lưu trữ) trước P7.
- Xác nhận ngưỡng duyệt kiểm kê mặc định 500.000đ (Admin duyệt) nếu quán muốn đổi mức khác.
- Cung cấp thông tin ngân hàng VietQR thật theo chi nhánh và chọn nhà cung cấp hóa đơn điện tử (VNPT/Viettel/MISA) trước P8.
- Cài `gitleaks` trên máy dev nếu muốn chạy `npm run ci` cục bộ không cần `SKIP_GITLEAKS=1`.
