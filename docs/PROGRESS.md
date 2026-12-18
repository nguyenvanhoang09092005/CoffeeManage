# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P8 (hoàn thành `p8-done`)
- **Task kế tiếp (đúng 1 việc):** Phase P9 Hardening + pháp lý (nghiệm thu checklist `references/security.md` & `references/legal-vn.md`, rate-limit/khóa tạm theo tài khoản, bật HIBP, pen-test nội bộ, quy trình sự cố `docs/INCIDENT.md`)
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
- [x] P7 Lương (`p7-done`)
- [x] P8 Báo cáo + hóa đơn điện tử adapter (`p8-done`)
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
- P4 Chấm công: `0005_attendance.sql`; 5 bảng chỉ ghi qua RPC `security definer`; `punch()` giờ server, Haversine geofence, thiết bị active; selfie MẶC ĐỊNH TẮT.
- P5 Xếp lịch/nghỉ phép/đổi ca: `0006_scheduling.sql`; `btree_gist`, 5 bảng + RLS + audit + Realtime; `working_time_rules` cảnh báo mềm; `review_shift_swap()` `DEFERRABLE`→`IMMEDIATE`.
- P6 Kho: `0007_inventory.sql`; 12 bảng kho + RLS + audit; `stock_movements` bất biến + `stock_levels` (`qty_base>=0`); FEFO, giá vốn bình quân gia quyền int VND; tự trừ kho khi `paid`, ngược `in_void` khi `void`; kiểm kê lệch ≥500.000đ cần Admin duyệt.
- P7 Lương: `0008_payroll.sql`; hợp đồng theo ngày hiệu lực, kỳ `draft→reviewed→approved→locked`, tính lương thuần tất định ở `apps/api` + golden tests + phiếu lương PDF + duyệt AAL2.
- P8 Báo cáo & HĐĐT: `0009_reports.sql`; 9 materialized views trong schema nội bộ `reporting` + unique/filter indexes + `public.report_refresh_log` (RLS, append-only); tự làm mới khi `close_cash_shift` hoặc `refresh_report_views()`; 9 RPC `security definer` chặn staff/tài khoản khóa, ép chi nhánh với manager và ẩn `labor_cost_vnd` với manager; API `/reports/summary|refresh|export` (xuất CSV/XLSX thuần không thêm dep, buộc `aal2`, rate-limit 5 req/phút, ghi `audit_log`); dashboard lazy-load (`feature-reports` 3.8 KB gzip) + biểu đồ SVG thuần; giữ `MockInvoiceProvider` vì chưa chốt nhà cung cấp HĐĐT.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high; dùng `zod ^4.6.7`, `zod/v4-mini` ở web (`initial JS 181.1 KB`, `total 248.5 KB` gzip).
- Auth stub Postgres thuần cần `service_role` (`bypassrls`), `grant usage on schema auth` và `grant execute` cho `auth.uid()`/`auth.jwt()`; test SQL dùng `set role authenticated` + `set request.jwt.claim.sub`.
- Fastify v5: route có `config.rateLimit` đăng ký trong plugin con sau `@fastify/rate-limit`; `errorResponseBuilder` giữ `statusCode`.
- SQL: `sum(bigint)` trả `numeric` nên `greatest(0::bigint, sum(...))` cần ép `::bigint` để khớp `returns table (... bigint)`; test DB cần `-- @expect-pass: N`.
- Vitest (`apps/web`): đặt `testTimeout: 15000` trong `vitest.config.ts` để tránh timeout giả khi 19 suite jsdom chạy song song trên Windows; luôn `findByRole('option', ...)` trước `fireEvent.change` trên `<select>` bất đồng bộ.

## Lệnh hay dùng
- `npm run ci` · `npm run test:db` · `npm run check:lhci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `python -m graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- [P8+] Cấu hình tài khoản ngân hàng VietQR thật theo chi nhánh và tích hợp adapter HĐĐT thật (VNPT/Viettel/MISA) vào `InvoiceProvider` sau khi chủ quán chốt.
- [P9] Rate-limit và khóa tạm theo tài khoản trên `/admin/*` và đăng nhập; bật HIBP; mở rộng integration test cho `createSupabaseAdminClients`.

## Vấn đề mở cần người dùng quyết
- Kế toán xác nhận các tham số `needs_verification = true` trong `legal_params` (`working_time_rules`, lương tối thiểu vùng IV 2027, BHXH, thuế TNCN, OT, thời hạn lưu trữ) trước khi chạy lương thật.
- Xác nhận ngưỡng duyệt kiểm kê mặc định 500.000đ (Admin duyệt) nếu quán muốn đổi mức khác.
- Chưa chọn nhà cung cấp hóa đơn điện tử (VNPT/Viettel/MISA) → đang giữ `MockInvoiceProvider`; cần chốt nhà cung cấp & cung cấp tài khoản VietQR thật theo chi nhánh để viết adapter HĐĐT thật.
- Cài `gitleaks` trên máy dev nếu muốn chạy `npm run ci` cục bộ không cần `SKIP_GITLEAKS=1`.
