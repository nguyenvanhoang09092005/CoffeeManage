# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P4
- **Task kế tiếp (đúng 1 việc):** Dựng module Chấm công (giờ server, geofence, device_id, punch bất biến, đề xuất sửa + tổng hợp ngày)
- Cập nhật lần cuối: 2026-12-18
- Dở dang (nếu có): —

## Checklist phase
- [x] P0 Khởi tạo, CI, env mẫu, gitleaks
- [x] P1 Schema + RLS + Auth + MFA + audit + sửa lỗi rà soát P1 (`p1-fix-done`)
- [x] P2 Design system + khung app + PWA (`p2-done`)
- [x] P3 Menu + order + màn pha chế realtime + thanh toán (`p3-done`)
- [ ] P4 Chấm công
- [ ] P5 Xếp lịch / nghỉ phép
- [ ] P6 Kho
- [ ] P7 Lương
- [ ] P8 Báo cáo + hóa đơn điện tử adapter
- [ ] P9 Hardening + pháp lý
- [ ] P10 Deploy + backup + UAT

## Quyết định đã chốt (không hỏi lại)
- Stack: React+Vite+TS / Supabase (Postgres, Auth, Realtime, RLS) / Fastify mỏng / Cloudinary (menu) + Supabase Storage private (nhân sự)
- Số tiền: int VND. Giờ: UTC lưu, hiển thị Asia/Ho_Chi_Minh.
- Tham số luật nằm ở bảng `legal_params`, không hard-code; số chưa xác minh đặt `needs_verification = true`, giá trị rỗng.
- Monorepo: npm workspaces (`apps/web`, `apps/api`), Vitest, ESLint flat config, Zod v4 (`^4.6.7`), GitHub Actions ghim SHA.
- Auth (`supabase/config.toml`): tắt signup công khai, mật khẩu ≥12 (4 nhóm ký tự), JWT 900s, refresh token rotation, MFA TOTP (`max_enrolled_factors = 3`).
- Admin API (`/admin/users`): `service_role` chỉ ở `apps/api`, bắt buộc `admin` + `aal2` + `amr.password` ≤ 5 phút, thu hồi phiên khi khóa, rollback khi lỗi Auth/audit, log warn 401/403 không PII.
- CI mặc định fail-closed cho `test:db` và `gitleaks`; chỉ bỏ qua cục bộ khi truyền tường minh `SKIP_DB_TESTS=1` / `SKIP_GITLEAKS=1`.
- UI/PWA (P2): `design-system/MASTER.md` (`#1C1917`/`#A16207`/`#FAFAF9`), Tailwind v4 + shadcn/ui, font hệ thống, lazy routes, PWA `registerType: 'prompt'`, CSP chặt ở preview/prod, ESLint cấm `dangerouslySetInnerHTML`.
- P3 Order/KDS/Thanh toán: migration đặt số `0004_order_kds_payments.sql` (do `0003_p1_fixes.sql` đã có ở P1); ghi `cash_shifts`/`payments`/`invoices` chỉ qua RPC `security definer`; `submit_order` atomic idempotent theo `client_key`; `advance_order` buộc payment hợp lệ khi `paid` và manager+ kèm lý do khi `void`/hoàn tiền; Cloudinary upload ký SHA-1 ở `POST /media/cloudinary-signature` (folder `cafe-erp/menu/<branch_id>`, jpg/jpeg/png/webp, ≤2 MB); Workbox `CacheFirst` cho ảnh Cloudinary + IndexedDB cache menu & hàng đợi đơn offline; VietQR tạo EMVCo + QR SVG nội bộ (không gọi CDN ngoài); `InvoiceProvider` + `MockInvoiceProvider` lưu `invoices`.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high; dùng `zod ^4.6.7`, `z.guid()` cho UUID tương thích seed.
- Auth stub Postgres thuần cần `service_role` (`bypassrls`), `grant usage on schema auth` và `grant execute` cho `auth.uid()`/`auth.jwt()`.
- Fastify v5: route có `config.rateLimit` phải đăng ký trong plugin con sau `@fastify/rate-limit`; `errorResponseBuilder` giữ `statusCode`.
- SQL RLS tests: bọc `count(*)=N and bool_and(...)` + `-- @expect-pass: N` để chặn PASS giả; khi sửa `advance_order` ở P3 cần cập nhật case `void` (thêm lý do) trong `rls_foundation.sql` và thêm `record_payment` trước `paid` trong `rls_p1_fixes.sql`.
- Vitest (`globals: false`) cần `afterEach(() => cleanup())` trong `apps/web/src/test-setup.ts`.
- Tách chunk vendor + lazy routes giữ initial JS 186.3 KB gzip (<200 KB) sau P3.
- `apps/web` cần thêm `https://api.cloudinary.com` vào CSP `connect-src` cho upload trực tiếp từ trình duyệt.

## Lệnh hay dùng
- `npm run ci` · `npm run test:db` · `npm run check:lhci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `python -m graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- [P8] Cấu hình tài khoản ngân hàng VietQR theo từng chi nhánh (hiện dùng hằng mặc định ở `CashierPage`) và tích hợp nhà cung cấp hóa đơn điện tử thật vào `InvoiceProvider`.
- [P9] Rate-limit và khóa tạm theo tài khoản trên `/admin/*` và đăng nhập; bật HIBP; mở rộng integration test cho `createSupabaseAdminClients`.

## Vấn đề mở cần người dùng quyết
- Kế toán xác nhận các tham số `needs_verification = true` trong `legal_params` (lương tối thiểu vùng IV 2027, BHXH, thuế TNCN, OT, thời hạn lưu trữ) trước P7.
- Cung cấp thông tin ngân hàng VietQR thật theo chi nhánh và chọn nhà cung cấp hóa đơn điện tử (VNPT/Viettel/MISA) trước P8.
- Cài `gitleaks` trên máy dev nếu muốn chạy `npm run ci` cục bộ không cần `SKIP_GITLEAKS=1`.
