# PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)

## Trạng thái
- Phase hiện tại: P5
- **Task kế tiếp (đúng 1 việc):** Dựng module Xếp lịch / nghỉ phép / đổi ca (shift_templates, shifts chống trùng bằng exclusion constraint, kiểm giới hạn giờ/OT theo `legal_params`, leave_requests, shift_swaps)
- Cập nhật lần cuối: 2026-12-18
- Dở dang (nếu có): —

## Checklist phase
- [x] P0 Khởi tạo, CI, env mẫu, gitleaks
- [x] P1 Schema + RLS + Auth + MFA + audit + sửa lỗi rà soát P1 (`p1-fix-done`)
- [x] P2 Design system + khung app + PWA (`p2-done`)
- [x] P3 Menu + order + màn pha chế realtime + thanh toán (`p3-done`)
- [x] P4 Chấm công (`p4-done`)
- [ ] P5 Xếp lịch / nghỉ phép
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
- P4 Chấm công: migration đặt số `0005_attendance.sql` (vì P3 đã dùng `0004`); 5 bảng (`devices`, `attendance_punches` append-only trigger, `attendance_days`, `attendance_corrections`, `alerts`) chỉ ghi qua RPC `security definer`; `punch(kind,lat,lng,device_id[,photo_path])` lấy `now()` server, kiểm Haversine geofence, thiết bị active (đổi máy cần manager duyệt), chặn punch lặp liền kề, trả JSONB `{accepted,reject_reason,...}` để không rollback `alerts` khi từ chối; `is_attendance_locked()` kiểm `attendance_days.is_locked` + sẵn sàng `payroll_periods` (P7); `lookup_scheduled_shift()` sẵn sàng `shifts` (P5); selfie MẶC ĐỊNH TẮT (`branches.selfie_required=false`, `VITE_ATTENDANCE_SELFIE_ENABLED=false`), nếu bật buộc consent `consents(purpose='attendance_selfie')` + bucket private `attendance-selfies`; chuẩn ngày công mặc định 480 phút/ngày (8h) chờ `legal_params` P7.

## Bẫy / lưu ý đã gặp
- `zod <4.6.6` có lỗ hổng high; dùng `zod ^4.6.7`, `z.guid()` tương thích seed.
- Auth stub Postgres thuần cần `service_role` (`bypassrls`), `grant usage on schema auth` và `grant execute` cho `auth.uid()`/`auth.jwt()`.
- Fastify v5: route có `config.rateLimit` đăng ký trong plugin con sau `@fastify/rate-limit`; `errorResponseBuilder` giữ `statusCode`.
- SQL RLS tests: bọc `count(*)=N and bool_and(...)` + `-- @expect-pass: N` để chặn PASS giả; bảng `consents` đã bị `0003_p1_fixes.sql` thu hẹp thành `GRANT INSERT (version, purpose)` nên không truyền `user_id` khi insert.
- Trong Postgres, raise exception sẽ rollback cả `INSERT INTO alerts`; vì vậy `punch()` trả kết quả `accepted=false` khi vi phạm geofence/shared_device/unregistered_device để vừa chặn ghi `attendance_punches` vừa giữ nguyên bản ghi `alerts`.
- Vitest (`globals: false`) cần `afterEach(() => cleanup())`; chạy test UI web bằng `npm --workspace @cafe-erp/web run test` (môi trường jsdom).
- Bundle sau P4: initial JS 188.5 KB gzip (<200 KB), total 247.2 KB gzip (sát trần 250 KB — P5 cần chú ý tách/tối ưu nếu thêm nhiều màn).

## Lệnh hay dùng
- `npm run ci` · `npm run test:db` · `npm run check:lhci` · `docker compose -f docker-compose.dev.yml up -d --wait` · `python -m graphify update .`

## Backlog (ý tưởng ngoài phạm vi hiện tại)
- [P8] Cấu hình tài khoản ngân hàng VietQR theo chi nhánh và tích hợp nhà cung cấp HĐĐT thật vào `InvoiceProvider`.
- [P9] Rate-limit và khóa tạm theo tài khoản trên `/admin/*` và đăng nhập; bật HIBP; mở rộng integration test cho `createSupabaseAdminClients`.

## Vấn đề mở cần người dùng quyết
- Kế toán xác nhận các tham số `needs_verification = true` trong `legal_params` (lương tối thiểu vùng IV 2027, BHXH, thuế TNCN, OT, thời hạn lưu trữ) trước P7.
- Cung cấp thông tin ngân hàng VietQR thật theo chi nhánh và chọn nhà cung cấp hóa đơn điện tử (VNPT/Viettel/MISA) trước P8.
- Cài `gitleaks` trên máy dev nếu muốn chạy `npm run ci` cục bộ không cần `SKIP_GITLEAKS=1`.
