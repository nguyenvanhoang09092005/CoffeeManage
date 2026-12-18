# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P2
- **Task kế tiếp (đúng 1 việc):** Sinh design system (`design-system/MASTER.md`), dựng khung app + PWA + đăng nhập 3 vai trò (kèm xác thực JWT/MFA phía API)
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
- Tham số luật (lương tối thiểu, BHXH, thuế…) nằm ở bảng `legal_params`, không hard-code.
- Monorepo: npm workspaces (`apps/web`, `apps/api`), Vitest, ESLint flat config, Zod v4 (`^4.6.7`), GitHub Actions ghim SHA.
- DB test runner (`scripts/run-db-tests.mjs`): chạy trên DB cô lập `coffee_manage_test` (hỗ trợ cả `psql` gốc lẫn `docker exec` vào `coffee-manage-postgres-dev`); fail nếu có dòng `FAIL`, `ERROR:`, exit ≠ 0, hoặc 0 dòng `PASS`.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high (`GHSA-mrhx-c7xc-m3w5`); dùng `zod ^4.6.7` để `npm audit --omit=dev --audit-level=high` xanh.
- Auth stub trên Postgres thuần phải `grant usage on schema auth` và `grant execute on function auth.uid()` cho `anon, authenticated`, nếu không role `authenticated` sẽ bị lỗi quyền khi RLS gọi `auth.uid()`.
- Máy dev Windows không cài `psql` CLI nhưng chạy Docker (`coffee-manage-postgres-dev`); `run-db-tests.mjs` tự fallback sang `docker exec -i`.

## Lệnh hay dùng
- `npm run ci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `npm run test:db` · `graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- —

## Vấn đề mở cần người dùng quyết
- —
