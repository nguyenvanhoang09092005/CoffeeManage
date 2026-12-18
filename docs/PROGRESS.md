# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P9 Hardening + pháp lý (xong toàn bộ phần mã nguồn/test/tài liệu; **chưa tag `p9-done`** vì còn 5/9 mục nghiệm thu `security.md` phụ thuộc hạ tầng P10)
- **Task kế tiếp (đúng 1 việc):** Phase P10 Triển khai thật, backup/restore, Cloudflare WAF, giám sát/cảnh báo & hoàn tất 5/9 mục hạ tầng của `security.md` để tag `p9-done` + `p10-done`
- Cập nhật lần cuối: 2026-12-18
- Dở dang (nếu có): 5/9 mục `references/security.md` §Nghiệm thu P9 chờ VPS/domain thật (Trivy image, Cloudflare WAF + chặn IP gốc, `securityheaders.com ≥ A`, backup+restore thật, cảnh báo hạ tầng)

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
- [ ] P9 Hardening + pháp lý (4/9 nghiệm thu cục bộ xanh; 5/9 chờ hạ tầng P10)
- [ ] P10 Deploy + backup + UAT

## Quyết định đã chốt (không hỏi lại)
- Stack: React+Vite+TS / Supabase (Postgres, Auth, Realtime, RLS) / Fastify mỏng / Cloudinary (menu) + Supabase Storage private (nhân sự).
- Tiền: int VND. Giờ: UTC lưu, hiển thị Asia/Ho_Chi_Minh. Tham số luật ở `legal_params` (`needs_verification = true` nếu chưa xác minh).
- Monorepo: npm workspaces (`apps/web`, `apps/api`), Vitest, ESLint flat config, Zod v4 (`^4.6.7`, `zod/v4-mini` ở web), GitHub Actions ghim SHA.
- Auth: tắt signup công khai, mật khẩu ≥12 + HIBP (`supabase/config.toml`), JWT 900s, MFA TOTP. Admin API (`/admin/users`) buộc `admin`+`aal2`+`amr.password` ≤5p + khóa tạm sau 5 lần sai (`429 ACCOUNT_TEMP_LOCKED`).
- CI fail-closed cho `test:db`, `check:rls`, `gitleaks`; workflow `.github/workflows/security.yml` chạy Semgrep, Trivy, OWASP ZAP baseline (ghim SHA).
- UI/PWA (P2–P8): `design-system/MASTER.md`, Tailwind v4 + shadcn/ui, lazy routes (`initial JS 181.8 KB`, `total 249.4 KB` gzip), PWA `prompt`, CSP chặt (`frame-ancestors 'none'`), cấm `dangerouslySetInnerHTML`.
- P3–P8: `0004`–`0009` (Order/KDS/VietQR/MockInvoiceProvider, Chấm công GPS/device/selfie tắt, Xếp lịch `btree_gist`, Kho FEFO/giá vốn BQGQ, Lương tất định + PDF + AAL2, Báo cáo 9 MV + CSV/XLSX thuần).
- P9 Hardening & Pháp lý: `scripts/check-rls-audit.mjs` (44/44 bảng `public` bật RLS, chặn `anon`, policy cho `authenticated`); `rls_idor_hardening.sql` (24 PASS) + `security-hardening.test.ts`; `0010_p9_hardening_legal.sql` (`retention_*` trong `legal_params`, `data_retention_runs` + `run_data_retention_job()`, `offboard_employee()` khóa profile + thu hồi `devices` + xóa phiên + `audit_log`, trigger rate-limit `attendance_punches` ≤10/phút); UI `/privacy` & `/admin/privacy`; `docs/INCIDENT.md` (72h theo Luật 91/2025/QH15 & NĐ 356/2025/NĐ-CP); `docs/SECURITY_REPORT.md`; gitleaks (0 leaks), trivy fs (0 HIGH/CRITICAL), semgrep (0 findings), npm audit (0 vuln).

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high; dùng `zod ^4.6.7`, `zod/v4-mini` ở web.
- Trong hàm `SECURITY DEFINER`, `current_user` là chủ hàm (`postgres`), KHÔNG phải caller — phải kiểm `current_setting('role', true)` kết hợp `auth.uid() is null` để phân biệt `service_role` với `authenticated`.
- `auth.refresh_tokens.user_id` kiểu `text`, còn `auth.sessions.user_id` kiểu `uuid`; `audit_log.source` kiểu `text` (không phải enum).
- Gitleaks gắn cờ giả SHA-256 hash trong `graphify-out/cache/stat-index.json` → đã allowlist trong `.gitleaks.toml`.
- Vitest (`apps/web`): `testTimeout: 15000`; gộp lazy admin/privacy/payroll/reports vào chunk `feature-admin` để giữ tổng gzip <250 KB.

## Lệnh hay dùng
- `npm run ci` · `npm run test:db` · `npm run check:rls` · `npm run check:lhci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `python -m graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- [P8+] Cấu hình tài khoản ngân hàng VietQR thật theo chi nhánh và tích hợp adapter HĐĐT thật (VNPT/Viettel/MISA) vào `InvoiceProvider` sau khi chủ quán chốt.

## Vấn đề mở cần người dùng quyết
- Kế toán/luật sư xác nhận toàn bộ `needs_verification = true` trong `legal_params` (lương tối thiểu vùng IV 2027, BHXH, thuế TNCN, OT, `retention_*`) và mẫu thông báo vi phạm NĐ 356/2025/NĐ-CP trước Go-Live.
- Chốt nhà cung cấp HĐĐT (VNPT/Viettel/MISA), tài khoản VietQR thật theo chi nhánh, và ngưỡng duyệt kiểm kê 500.000đ.
- Cung cấp VPS/domain/Cloudflare ở P10 để hoàn tất 5/9 mục hạ tầng trong `references/security.md` và gắn tag `p9-done`.
