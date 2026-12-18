# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P1
- **Task kế tiếp (đúng 1 việc):** Áp dụng và xác minh schema nền + RLS + Auth/MFA + audit (`0001_foundation.sql` và `supabase/tests/rls_foundation.sql` toàn PASS trên Postgres/Supabase)
- Cập nhật lần cuối: 2026-12-18
- Dở dang (nếu có): —

## Checklist phase
- [x] P0 Khởi tạo, CI, env mẫu, gitleaks
- [ ] P1 Schema + RLS + Auth + MFA + audit  (chạy tests/rls_*.sql)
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

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high (`GHSA-mrhx-c7xc-m3w5`); dùng `zod ^4.6.7` để `npm audit --omit=dev --audit-level=high` xanh.
- Máy dev cục bộ chưa bật Docker Desktop và chưa cài `psql`/`gitleaks` CLI: `npm run test:db` tự bỏ qua khi thiếu `DATABASE_URL`/`psql`, còn CI chạy bắt buộc với `REQUIRE_DB_TESTS=1` và `gitleaks-action`.

## Lệnh hay dùng
- `npm run ci` · `docker compose -f docker-compose.dev.yml up -d` · `npm run test:db` · `graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- —

## Vấn đề mở cần người dùng quyết
- —
