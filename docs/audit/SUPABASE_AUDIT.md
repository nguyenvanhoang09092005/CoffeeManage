# SUPABASE AUDIT — CoffeeManage

- **Project:** Supabase Cloud DEV (`ojvrbiixtejlqqpvhokl`)
- **Database:** PostgreSQL 17.12 (`aarch64-unknown-linux-gnu`)
- **Chẩn đoán `npm run diagnose:live`:** **14 PASS / 0 FAIL** (clock skew 3s, Auth healthy, PostgREST healthy, `disable_signup = true`, `mailer_autoconfirm = false`).

## 1. Xác minh Migrations (0001 → 0014)

| Migration / Thành phần | Trạng thái trên Live DB | Chi tiết xác minh trực tiếp |
|---|---|---|
| `0001`–`0010` (Core ERP + Reports + P9) | **APPLIED** | 44 bảng nền + 9 `reporting.mv_*` (tất cả `ispopulated = true`) + bucket `attendance-selfies` (`public = false`) |
| `0011` (`pay_and_complete_order`) | **APPLIED** | Hàm `public.pay_and_complete_order` tồn tại (`SECURITY DEFINER`, `anon=false`, `authenticated=true`) |
| `0012` (`record_payment` revoked + cash shift lock) | **APPLIED** | `public.record_payment` đã bị thu hồi quyền (`anon=false`, `authenticated=false`) |
| `0013` (`save_payroll_calculation`) | **APPLIED** | `public.save_payroll_calculation` tồn tại (`SECURITY DEFINER`, `anon=false`, `authenticated=false`, `service_role=true`) |
| `0014` (`stock_shortages` + `resolve_stock_shortage` + `cost_unknown`) | **APPLIED** | Bảng `public.stock_shortages` (RLS ON, 1 policy), hàm `public.resolve_stock_shortage` (`authenticated=true`), `app.consume_stock_fefo` bản 9 tham số (`p_allow_shortage`) |

## 2. Row Level Security (RLS)

- **Tổng bảng `public`:** 45 bảng.
- **Bảng bật RLS:** **45 / 45 (100%)**.
- **Bảng tắt RLS:** **0**.
- `anon` bị chặn đọc bảng `profiles` và các bảng nghiệp vụ (401/42501).
- Toàn bộ 9 RPC báo cáo (`report_*`) và `refresh_report_views` là `SECURITY DEFINER`, chỉ cấp `EXECUTE` cho `authenticated`, `anon = false`.

## 3. Dữ liệu thực tế trên Live DB (tổng hợp an toàn, không PII)

- `branches`: 2 · `profiles`: 4 (2 admin, 1 manager, 1 staff, tất cả `active = true`)
- `menu_categories`: 10 · `menu_items`: 75
- `orders`: 4 · `payments`: 3 · `cash_shifts`: 3
- `inventory_items`: 1 · `stock_shortages`: 0 · `shifts`: 1
- `legal_params`: 14 (12 dòng `needs_verification = true`)
- `report_refresh_log`: 5 (lần gần nhất `2026-12-19T07:43:13.811Z`, nguồn `cash_shift_close`, `138ms`)

## 4. Điểm cần gia cố tiếp (không chặn vận hành hiện tại)

- 5 hàm non-`SECURITY DEFINER` trong schema `app` (`deny_mutation`, `guard_locked_attendance_day`, `haversine_meters`, `night_minutes_vn`, `payroll_touch_updated_at`) nên bổ sung `SET search_path = ''` ở migration kế tiếp.
- 12/14 tham số `legal_params` cần kế toán/luật sư xác minh trước Go-Live.
