# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P2
- **Task kế tiếp (đúng 1 việc):** Sinh design system (`design-system/MASTER.md`), dựng khung app + PWA + đăng nhập 3 vai trò
- Cập nhật lần cuối: 2026-12-18
- Dở dang (nếu có): —

## Checklist phase
- [x] P0 Khởi tạo, CI, env mẫu, gitleaks
- [x] P1 Schema + RLS + Auth + MFA + audit  (chạy tests/rls_*.sql)
- [ ] P2 Design system + khung app + PWA
- [ ] P3 Menu + order + màn pha chế realtime + thanh toán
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
- Auth (`supabase/config.toml`): tắt signup công khai, mật khẩu ≥12, JWT 900s, refresh token rotation, MFA TOTP.
- Admin API (`/admin/users`): `service_role` chỉ ở `apps/api`, bắt buộc role `admin` + `aal2`, rate-limit chặt, ghi `audit_log`.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high (`GHSA-mrhx-c7xc-m3w5`); dùng `zod ^4.6.7`. Trong Zod v4 dùng `z.guid()` cho UUID tương thích Postgres/seed.
- Auth stub trên Postgres thuần phải `grant usage on schema auth` và `grant execute` cho `auth.uid()`/`auth.jwt()`.
- Fastify v5: route dùng `config.rateLimit` phải đăng ký trong plugin con (`app.register`) sau `@fastify/rate-limit`, và `errorResponseBuilder` phải giữ `statusCode: context.statusCode`.

## Lệnh hay dùng
- `npm run ci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `npm run test:db` · `graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- —

## Vấn đề mở cần người dùng quyết
- Kế toán xác nhận các tham số `needs_verification = true` trong `legal_params` (lương tối thiểu vùng IV 2027, BHXH, thuế TNCN, OT, thời hạn lưu trữ) trước P7.
