# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P6
- **Task kế tiếp (đúng 1 việc):** Dựng module Kho (nguyên liệu, đơn vị quy đổi, công thức `recipes`, sổ cái `stock_movements` bất biến + `stock_levels` khóa dòng chống âm kho, nhập PO, kiểm kê, cảnh báo dưới ngưỡng/FEFO)
- Cập nhật lần cuối: 2026-12-18
- Dở dang (nếu có): —

## Checklist phase
- [x] P0 Khởi tạo, CI, env mẫu, gitleaks
- [x] P1 Schema + RLS + Auth + MFA + audit + sửa lỗi rà soát P1 (`p1-fix-done`)
- [x] P2 Design system + khung app + PWA (`p2-done`)
- [x] P3 Menu + order + màn pha chế realtime + thanh toán (`p3-done`)
- [x] P4 Chấm công (`p4-done`)
- [x] P5 Xếp lịch / nghỉ phép (`p5-done`)
- [ ] P6 Kho
- [ ] P7 Lương
- [ ] P8 Báo cáo + hóa đơn điện tử adapter
- [ ] P9 Hardening + pháp lý
- [ ] P10 Deploy + backup + UAT

## Quyết định đã chốt (không hỏi lại)
- Stack: React+Vite+TS / Supabase (Postgres, Auth, Realtime, RLS) / Fastify mỏng / Cloudinary (menu) + Supabase Storage private (nhân sự).
- Tiền: int VND. Giờ: UTC lưu, hiển thị Asia/Ho_Chi_Minh. Tham số luật ở `legal_params` (`needs_verification = true` nếu chưa xác minh).
- Monorepo: npm workspaces (`apps/web`, `apps/api`), Vitest, ESLint flat config, Zod v4 (`^4.6.7`), GitHub Actions ghim SHA.
- Auth: tắt signup công khai, mật khẩu ≥12, JWT 900s, MFA TOTP. Admin API (`/admin/users`) buộc `admin`+`aal2`+`amr.password` ≤5p.
- CI mặc định fail-closed cho `test:db` và `gitleaks`; chỉ bỏ qua cục bộ khi truyền `SKIP_DB_TESTS=1` / `SKIP_GITLEAKS=1`.
- UI/PWA (P2): `design-system/MASTER.md`, Tailwind v4 + shadcn/ui, lazy routes, PWA `prompt`, CSP chặt, cấm `dangerouslySetInnerHTML`.
- P3 Order/KDS/Thanh toán: `0004_order_kds_payments.sql`; `submit_order` idempotent; `advance_order` buộc payment khi `paid` và manager+lý do khi `void`; Cloudinary ký SHA-1 ở API; IndexedDB offline; VietQR nội bộ; `MockInvoiceProvider`.
- P4 Chấm công: `0005_attendance.sql`; 5 bảng chỉ ghi qua RPC `security definer`; `punch()` lấy `now()` server, Haversine geofence, thiết bị active, trả JSONB `{accepted,reject_reason}` để giữ `alerts`; selfie MẶC ĐỊNH TẮT; chuẩn 480 phút/ngày chờ P7.
- P5 Xếp lịch/nghỉ phép/đổi ca: migration `0006_scheduling.sql` (vì P4 đã dùng `0005`); bật `btree_gist`, 5 bảng (`shift_templates`, `shifts` với `EXCLUDE USING gist` `DEFERRABLE` chống trùng ca theo user, `availability`, `leave_requests`, `shift_swaps`) + RLS + audit + Realtime; `legal_params` key `working_time_rules` (`needs_verification=true`, cảnh báo mềm không chặn); `list_branch_coworkers()` chỉ trả `id/full_name/role` (không lộ `phone`); sửa/hủy ca `published` bắt buộc lý do ≥3 ký tự; `review_shift_swap()` dùng `SET CONSTRAINTS ALL DEFERRED` → `IMMEDIATE` để hoán đổi 2 chiều kể cả ca giao giờ nhưng vẫn chặn trùng ca thứ 3.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high; dùng `zod ^4.6.7`, `z.guid()` tương thích seed.
- Auth stub Postgres thuần cần `service_role` (`bypassrls`), `grant usage on schema auth` và `grant execute` cho `auth.uid()`/`auth.jwt()`.
- Fastify v5: route có `config.rateLimit` đăng ký trong plugin con sau `@fastify/rate-limit`; `errorResponseBuilder` giữ `statusCode`.
- SQL RLS tests: bọc `count(*)=N and bool_and(...)` + `-- @expect-pass: N`; `rls_system_legal_mfa.sql` kiểm `overtime_rules = '{}'` nên P5 dùng key riêng `working_time_rules` trong `legal_params`.
- Trong Postgres, raise exception rollback `INSERT INTO alerts` nên `punch()` trả `accepted=false`; với đổi ca 2 chiều có ca giao giờ, `EXCLUDE` phải là `DEFERRABLE` để `SET CONSTRAINTS ALL DEFERRED` rồi kiểm `IMMEDIATE` trước commit.
- Vitest (`globals: false`) cần `afterEach(() => cleanup())` và `configure({ asyncUtilTimeout: 3000 })` trong `test-setup.ts` để tránh timeout khi chạy 15 bộ jsdom song song trên Windows.
- Bundle sau P5: tách chunk `app-core` + `vendor-zod` + `vendor-icons` + `feature-*` + `legalComments: 'none'` giữ initial JS 193.8 KB (<200 KB), total 248.4 KB (<250 KB — P6 cần chú ý ngân sách tổng 250 KB hoặc chuyển sang `zod/v4-mini`).

## Lệnh hay dùng
- `npm run ci` · `npm run test:db` · `npm run check:lhci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `python -m graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- [P6+] Cân nhắc tối ưu thêm bundle web (`zod/v4-mini` hoặc lazy-load `supabase-*-client`) nếu P6 vượt trần 250 KB total gzip.
- [P8] Cấu hình tài khoản ngân hàng VietQR theo chi nhánh và tích hợp nhà cung cấp HĐĐT thật vào `InvoiceProvider`.
- [P9] Rate-limit và khóa tạm theo tài khoản trên `/admin/*` và đăng nhập; bật HIBP; mở rộng integration test cho `createSupabaseAdminClients`.

## Vấn đề mở cần người dùng quyết
- Kế toán xác nhận các tham số `needs_verification = true` trong `legal_params` (`working_time_rules`, lương tối thiểu vùng IV 2027, BHXH, thuế TNCN, OT, thời hạn lưu trữ) trước P7.
- Cung cấp thông tin ngân hàng VietQR thật theo chi nhánh và chọn nhà cung cấp hóa đơn điện tử (VNPT/Viettel/MISA) trước P8.
- Cài `gitleaks` trên máy dev nếu muốn chạy `npm run ci` cục bộ không cần `SKIP_GITLEAKS=1`.
