# Báo cáo Kiểm thử & Gia cố Bảo mật — Phase P9

**Ngày lập:** 2026-12-18 · **Phạm vi:** CoffeeManage (`apps/web`, `apps/api`, `supabase/migrations/0001..0010`, CI/CD)

## 1. Hạng mục đã kiểm & kết quả
| Hạng mục | Công cụ / Bài kiểm | Kết quả |
|---|---|---|
| Kiểm toán RLS tự động toàn bộ bảng `public` | `npm run check:rls` (`scripts/check-rls-audit.mjs`, đã gắn CI) | **PASS** — 44/44 bảng `public` bật RLS, `anon` bị chặn đọc/ghi, `authenticated` chỉ đi qua policy |
| Kiểm thử RLS & IDOR tầng DB/RPC | `npm run test:db` (11 bộ SQL + concurrency, gồm `rls_idor_hardening.sql` 24 PASS, `rls_p9_legal_offboard.sql` 25 PASS) | **PASS** — 0 FAIL, 0 ERROR |
| Kiểm thử IDOR, HTTP headers, giới hạn tải & rate-limit tầng API | `apps/api/src/security-hardening.test.ts` + toàn bộ Vitest API/Web | **PASS** — chặn IDOR chéo người/chi nhánh (403), `bodyLimit` 100 KB (413), rate-limit (429), khóa tạm tài khoản sau 5 lần sai (`ACCOUNT_TEMP_LOCKED`), `frame-ancestors 'none'`, HSTS 1 năm, ẩn stack trace production |
| Quét bí mật toàn bộ lịch sử Git | `zricethezav/gitleaks:v8.24.2` + `npm run check:secrets` | **PASS** — 22 commit (5,20 MB), **0 leaks** (allowlist `.env.example` & `graphify-out/cache/stat-index.json`) |
| Phụ thuộc & lỗ hổng cấu hình | `npm audit --omit=dev --audit-level=high` + `aquasec/trivy:0.58.2 fs` | **PASS** — 0 lỗ hổng HIGH/CRITICAL |
| SAST & DAST tự động | `semgrep/semgrep:1.106.0` (`p/typescript`, `p/react`, `p/owasp-top-ten`) + `.github/workflows/security.yml` (Semgrep, Trivy, OWASP ZAP baseline ghim SHA) | **PASS** — Semgrep cục bộ: 84 rules / 148 files, **0 findings**; ZAP baseline chạy trong CI |
| Pháp lý dữ liệu (Luật 91/2025/QH15 & NĐ 356/2025/NĐ-CP) | Màn đồng ý có phiên bản (`/privacy`), màn "Yêu cầu dữ liệu" + xử lý admin (`/admin/privacy`), job ẩn danh `run_data_retention_job()` theo `legal_params.retention_*`, `docs/INCIDENT.md` (thời hạn thông báo 72 giờ) | **PASS** — đủ test UI & DB |
| Thu hồi quyền nghỉ việc (Offboarding) | `offboard_employee()` + `PATCH /admin/users/:id` (`is_active=false` + thu hồi toàn bộ `devices` + xóa `auth.sessions`/`refresh_tokens` + ban Auth + `audit_log`) | **PASS** — đủ test SQL & API |
| Chính sách Auth/MFA/HIBP | `supabase/config.toml` + `scripts/supabase-config.test.mjs` | **PASS** — bật HIBP, mật khẩu ≥12, JWT ≤900s, MFA TOTP, rate-limit đăng nhập & chấm công (≤10 lần/phút/người) |

## 2. Rủi ro còn lại & Lý do chưa gắn tag `p9-done`
Theo yêu cầu nghiệm thu `references/security.md`, hiện mới tick **4/9** mục đã kiểm chứng được ở môi trường cục bộ; **5/9** mục phụ thuộc hạ tầng production (P10) nên **CHƯA gắn tag `p9-done`**:
1. **Trivy image scan**: `trivy fs` sạch, cần quét lại Docker image production khi dựng Dockerfile ở P10.
2. **Cloudflare WAF & chặn truy cập trực tiếp IP gốc**: cần VPS thật + Cloudflare DNS/Firewall ở P10.
3. **Đánh giá `securityheaders.com ≥ A` & không mixed content**: header đã kiểm bằng test tự động, cần xác minh lại trên domain HTTPS thật ở P10.
4. **Backup tự động ngoài máy chủ & biên bản restore thử thành công**: triển khai và diễn tập ở P10.
5. **Cảnh báo sự cố thời gian thực (Uptime Kuma / Telegram / Zalo)**: `audit_log` bất biến đã ghi đủ sự kiện, cần nối kênh cảnh báo hạ tầng ở P10.
6. **Pháp lý cần xác nhận thủ công**: kế toán/luật sư cần duyệt các bản ghi `needs_verification = true` trong `legal_params` (kể cả `retention_*`) và mẫu thông báo vi phạm hiện hành (Mẫu 08 — NĐ 356/2025/NĐ-CP) trước Go-Live.
