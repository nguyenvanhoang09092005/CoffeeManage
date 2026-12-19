# SECURITY AUDIT — CoffeeManage

## 1. Các kiểm soát bảo mật đã xác minh đạt (PASS)

- **RLS 100%:** 45/45 bảng `public` bật RLS; `anon` bị chặn đọc dữ liệu nghiệp vụ.
- **Không rò rỉ bí mật:** `npm run check:secrets` + `gitleaks` quét 37 commit, **0 leak**. Không in secret/key/PII ra log (`LOG_REDACT_PATHS` đã có unit test xác minh redaction).
- **CSP & Security Headers:** Helmet bật CSP chặt (`default-src 'none'`, `frame-ancestors 'none'`), HSTS, rate-limit toàn cục và riêng từng nhóm route; ESLint cấm `dangerouslySetInnerHTML`.
- **Admin Users API (`/admin/users`):**
  - `GET /admin/users`: bắt buộc `admin` + `aal2` + `isActive`.
  - `POST /admin/users` & `PATCH /admin/users/:id`: bắt buộc `admin` + `aal2` + xác thực mật khẩu gần đây (`≤ 5 phút`) + khóa tạm 15 phút sau 5 lần sai (`429 ACCOUNT_TEMP_LOCKED`) + chặn tự khóa/tự hạ quyền (`SELF_LOCKOUT_FORBIDDEN`).
  - `failureTracker` đã được giới hạn kích thước (cap 5000 + prune entry hết hạn) để chống memory exhaustion.
- **Defense-in-depth Reports API:** `createUserScopedClient` đã chuyển sang dùng `SUPABASE_ANON_KEY` thay vì `SUPABASE_SERVICE_ROLE_KEY`.
- **Thanh toán & Kho:** `record_payment` đã thu hồi quyền `authenticated`; thanh toán nguyên tử qua `pay_and_complete_order` + khóa ca két `FOR SHARE`.

## 2. Rủi ro còn lại / theo dõi

1. **`AUD-005` (P1 — Tạm hoãn theo `docs/PROGRESS.md`):** `/reports/summary`, `/reports/refresh`, `/media/cloudinary-signature`, manager `/payroll` chưa bắt buộc `aal2`. Chỉ bật sau khi người dùng xác nhận tài khoản admin thật đã đăng ký TOTP để tránh tự khóa.
2. **`AUD-008` (P2):** Hàng đợi đơn offline IndexedDB chưa gắn `userId` theo từng tài khoản trên thiết bị dùng chung.
3. **`AUD-011` (P2):** 5 hàm non-`SECURITY DEFINER` trong `app.*` chưa gắn `SET search_path = ''`.
4. **DevDependencies (`npm audit`):** `npm audit --omit=dev` = 0 lỗ hổng production; các cảnh báo chỉ nằm ở `devDependencies` (`vitest@3`, `@lhci/cli`).
