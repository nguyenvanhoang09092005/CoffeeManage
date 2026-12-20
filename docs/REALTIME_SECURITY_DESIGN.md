# REALTIME SECURITY DESIGN — CoffeeManage

- **Ngày thiết kế:** 2026-12-19
- **Cơ sở tham chiếu:** `docs/audit/SECURITY_BASELINE.md`, `docs/SECURITY_REPORT.md`, `AGENTS.md` (tắt ponytail cho auth/RLS/lương/kho/audit).
- **Nguyên tắc tối thượng:** **Realtime không thay thế Authentication, Authorization (RBAC/AAL2) hay RLS.** Mọi biện pháp lọc ở client (`filter: branch_id=eq...`, role-aware subscription) chỉ nhằm tiết kiệm băng thông/quota; **hàng rào bảo mật thực sự luôn nằm ở PostgreSQL RLS và Backend Fastify API / RPC.**

---

## 1. Mô hình bảo mật nhiều lớp (Defense-in-Depth)

```mermaid
flowchart TB
    L1["Lớp 1: Transport & Edge (Cloudflare WAF + Caddy TLS/WSS + CSP chặt)"]
    L2["Lớp 2: Authentication (JWT 900s + Refresh Rotation + MFA TOTP AAL2 + Tắt Signup)"]
    L3["Lớp 3: Publication Allowlist (Chỉ 21/49 bảng trong supabase_realtime — CẤM 8 bảng dữ liệu nhạy cảm)"]
    L4["Lớp 4: PostgreSQL RLS (WALRUS đánh giá SELECT policy cho từng subscriber JWT trên mọi event)"]
    L5["Lớp 5: Refetch Authorization (Query/RPC kiểm RLS; Fastify API kiểm JWT + Role + AAL2 + Recent Re-auth)"]
    L6["Lớp 6: Client Isolation (Không dùng service_role; Xóa sạch QueryCache & đóng WS khi SIGNED_OUT; Không log PII)"]

    L1 --> L2 --> L3 --> L4 --> L5 --> L6
```

---

## 2. Các nguyên tắc bảo mật bắt buộc

### 2.1 RLS luôn bật 100% — Không dùng Subscription thay thế RLS
- **Mọi bảng `public.*` (49/49) bắt buộc bật `ENABLE ROW LEVEL SECURITY`.** CI (`npm run check:rls` và `npm run test:db`) hoạt động theo cơ chế **fail-closed**: bất kỳ bảng mới hoặc bảng nào tắt RLS sẽ làm gãy build.
- Khi client mở kết nối Supabase Realtime (`postgres_changes`), Supabase Realtime (WALRUS) dùng chính JWT `authenticated` của người dùng đó để đánh giá `SELECT` RLS policy trên từng dòng thay đổi trước khi phát xuống WebSocket.
- **Giả định client là không đáng tin (Untrusted Client):** Kẻ tấn công có thể mở DevTools và tự gửi lệnh `supabase.channel('hack').on('postgres_changes', { table: 'orders', filter: undefined })` để cố nghe trộm chi nhánh khác.
  - Vì `orders` có RLS `branch_id = app.user_branch()` cho `staff`/`manager`, PostgreSQL WALRUS sẽ **tự động loại bỏ** mọi event của chi nhánh khác ở phía server.
  - Tuyệt đối không có policy `USING (true)` cho vai trò `authenticated` trên các bảng vận hành theo chi nhánh.

### 2.2 Tuyệt đối không dùng `service_role` key ở Frontend
- `apps/web` chỉ được phép sử dụng `VITE_SUPABASE_ANON_KEY` (khóa công khai chỉ có quyền `anon` và được nâng cấp bằng user JWT sau khi đăng nhập).
- `SUPABASE_SERVICE_ROLE_KEY` chỉ tồn tại trong `apps/api` (server-side) và scripts quản trị cục bộ.
- `npm run check:secrets` kiểm tra tự động trong CI để cấm mọi chuỗi `service_role` hoặc khóa bí mật xuất hiện trong `apps/web/`.

### 2.3 Chống rò rỉ dữ liệu Lương, Hồ sơ nhân sự & Thông tin riêng tư
Áp dụng nguyên tắc **Double-Lock (Cấm ở Publication + Chặn ở RLS + Kiểm ở API)**:

| Dữ liệu nhạy cảm | Bảng nguồn | Trạng thái Publication `supabase_realtime` | Cơ chế bảo vệ bổ sung |
|---|---|---|---|
| **CCCD / Giấy tờ định danh** | `employee_sensitive_profiles` | **CẤM TUYỆT ĐỐI (OFF)** | Mã hóa AES-256-GCM bằng `CCCD_ENCRYPTION_KEY` tách riêng (`SEC-P1-01`), chỉ Admin + AAL2 đọc qua API có `audit_log`. |
| **Phiếu lương & Chi tiết lương** | `payslips`, `payslip_lines` | **CẤM TUYỆT ĐỐI (OFF)** | Manager bị chặn 100% ở cả RLS và API. Staff chỉ đọc phiếu lương `locked` của chính mình qua `GET /payroll/payslips/me` (không stream qua WebSocket). |
| **Hợp đồng, Ứng lương, Khấu trừ** | `employment_contracts`, `advances`, `deductions` | **CẤM TUYỆT ĐỐI (OFF)** | Chỉ truy vấn qua Fastify API `/payroll/*` có kiểm tra Role + AAL2. |
| **Mật khẩu mặc định & Token mời** | `app_settings`, `user_invites` | **CẤM TUYỆT ĐỐI (OFF)** | Không bao giờ rời khỏi tầng Fastify API Admin AAL2; mọi thay đổi vẫn qua phân quyền, audit và RLS. |
| **Trạng thái kỳ lương** | `payroll_periods` | **BẬT (Metadata Only)** | Chỉ chứa `id`, `branch_id`, `period_month`, `status` — **không chứa số tiền lương cá nhân**. RLS chỉ cho `admin` và `manager` (chi nhánh mình); `staff` bị chặn hoàn toàn. Khi UI refetch chi tiết vẫn phải qua Fastify API kiểm tra AAL2. |
| **Hồ sơ nhân sự cơ bản** | `profiles` | **BẬT (Có kiểm soát)** | `staff` chỉ thấy duy nhất dòng `id = auth.uid()` theo RLS (không nhận được bất kỳ event `profiles` nào của đồng nghiệp). `manager` chỉ thấy nhân sự `branch_id = app.user_branch()`. |

### 2.4 Kiểm soát payload trên `BroadcastChannel` & Log trình duyệt
- **BroadcastChannel đa tab:** Chỉ truyền **Invalidation Envelope tối giản** (`{ domain, table, eventType, branchId, queryKeys, ts }`). **Cấm** truyền payload thô (`payload.new`, `payload.old`, họ tên, SĐT, GPS chấm công, số tiền) qua `BroadcastChannel` hoặc `localStorage`.
- **Console / Telemetry Logging:** Không bao giờ `console.log(payload)` trong `RealtimeManager`. Chỉ ghi nhận metadata phi cá nhân (`channelKey`, `status`, `table`, `eventType`, `latencyMs`) khi bật chế độ debug dev.

### 2.5 Thu hồi quyền & Đăng xuất cưỡng bức tức thì (Instant Revocation)
Hiện tại JWT có thời hạn `900s` (15 phút). Nếu Admin khóa tài khoản (`is_active = false`), offboard (`deleted_at IS NOT NULL`), hoặc hạ quyền (`role` đổi từ `manager` → `staff`) trong lúc người dùng đang mở app:
1. Kênh `rt:self:${userId}` nhận ngay sự kiện `UPDATE` trên dòng `profiles` (`id=eq.${userId}`) trong `< 1s`.
2. `RealtimeProvider` lập tức gọi `AuthProvider.hydrateAuthenticatedUser()`:
   - Nếu `!profile.isActive` → ép gọi `signOut()`, đóng toàn bộ Realtime channels (`removeAllChannels`), gọi `queryClient.clear()`, phát sự kiện `FORCE_SIGN_OUT` qua `BroadcastChannel` để đăng xuất đồng thời **mọi tab đang mở** trên trình duyệt đó.
   - Nếu `role` hoặc `branchId` thay đổi → đóng toàn bộ channels cũ, `queryClient.clear()`, và điều hướng về trang chủ của vai trò mới.
3. Song song đó, ở tầng Server: Fastify API (`verifyBearerToken`) và PostgreSQL RLS (`app.user_role()`, `app.user_branch()`) đọc trực tiếp trạng thái mới nhất từ `profiles`, nên mọi request ghi/đọc trái phép sau thời điểm khóa đều bị chặn `403` ngay lập tức dù client có cố tình chặn WebSocket.

### 2.6 Đồng bộ MFA (`aal2`) với Realtime
- Các màn hình quản trị (`ReportsDashboardPage`, `AdminPayrollPage`, `AdminUsersPage`, `AdminSettingsPage`) chỉ dùng Realtime làm **tín hiệu invalidate**.
- Khi TanStack Query thực hiện refetch tới Fastify API (`GET /reports/summary`, `GET /payroll/*`, `GET /admin/users`), **Fastify API bắt buộc kiểm tra `aal2`** trên JWT hiện hành.
- **Điều kiện tiên quyết từ Audit (`SEC-P1-04`):** Phải bật `requireAal2 = true` trên `GET /reports/summary` và `POST /reports/refresh` trước khi gắn Realtime cho Dashboard.
- Không mở kết nối Realtime nào khi `AuthState.status` đang là `loading`, `unauthenticated`, `mfa_enroll`, hoặc `mfa_verify` — **chỉ khởi động `RealtimeManager` khi `status === 'authenticated'`**.

---

## 3. Rà soát RLS cho các bảng mới bổ sung vào `supabase_realtime`

Trước khi chạy migration thêm 17 bảng mới vào `supabase_realtime`, bắt buộc xác minh chính sách `SELECT` RLS của từng bảng:

| Bảng | Chính sách `SELECT` RLS hiện hành cần xác minh | Nguy cơ nếu cấu hình sai |
|---|---|---|
| `payments`, `cash_shifts`, `invoices` | `admin`: tất cả; `manager` & `staff`: chỉ `branch_id = app.user_branch()` | Lộ doanh thu/giao dịch giữa các chi nhánh. |
| `menu_items`, `menu_categories` | `admin`: tất cả; `manager` & `staff`: chỉ `branch_id = app.user_branch()` | Lộ thực đơn/giá chi nhánh khác. |
| `stock_levels`, `stock_shortages` | `admin`: tất cả; `manager` & `staff`: chỉ `branch_id = app.user_branch()` | Lộ tồn kho chi nhánh khác. |
| `purchase_orders`, `stocktakes` | `admin`: tất cả; `manager`: chỉ `branch_id = app.user_branch()`; **`staff`: KHÔNG có quyền SELECT** (hoặc chỉ xem khi được cấp — cần xác minh khớp `0007_inventory.sql`) | Lộ giá nhập từ nhà cung cấp cho nhân viên thời vụ. |
| `attendance_punches`, `attendance_corrections`, `devices` | `staff`: **chỉ `user_id = auth.uid()`**; `manager`: chỉ `branch_id = app.user_branch()`; `admin`: tất cả | Lộ tọa độ GPS chấm công hoặc thông tin thiết bị của đồng nghiệp. |
| `alerts` | `admin`: tất cả; `manager`: chỉ `branch_id = app.user_branch()`; **`staff`: KHÔNG được nhận cảnh báo của người khác** | Lộ cảnh báo vi phạm chấm công nội bộ. |
| `profiles` | `staff`: **chỉ `id = auth.uid()`**; `manager`: `branch_id = app.user_branch()`; `admin`: tất cả | Lộ danh sách nhân sự/SĐT toàn quán cho staff. |
| `manager_action_requests` | `admin`: tất cả; `manager`: `branch_id = app.user_branch()`; **`staff`: CẤM** | Lộ yêu cầu khóa/sa thải nhân sự trước khi thực thi. |
| `payroll_periods` | `admin`: tất cả; `manager`: `branch_id = app.user_branch()`; **`staff`: CẤM** | Lộ quy trình tính lương nội bộ. |
| `report_refresh_log` | `admin`: tất cả; `manager`: `branch_id IS NULL OR branch_id = app.user_branch()`; **`staff`: CẤM** | Lộ metadata vận hành báo cáo. |

---

## 4. Điều kiện tiên quyết bảo mật hạ tầng (Từ Audit Prompt 01)

Phải hoàn tất trước khi bật Realtime trên staging/production:

1. **`SEC-P0-01` (Bắt buộc ngay):** Xác minh và tắt **Allow new users to sign up** (`disable_signup = true`) trên Supabase Cloud Dashboard. Nếu để mở, kẻ lạ có thể tự đăng ký tài khoản `authenticated` và mở kết nối WebSocket chiếm cạn hạn mức Concurrent Connections (DoS).
2. **`DB-P0-02` (Self-host):** Khai báo `DB_ENC_KEY` (16-byte ngẫu nhiên, không commit) và `SEED_SELF_HOST=true` cho container `supabase/realtime`, đảm bảo kết nối WebSocket chỉ đi qua Caddy TLS (`wss://<domain>/supabase/realtime/v1/websocket`) với CSP `connect-src 'self' https: wss:`.
3. **`SEC-P1-01` (Tách khóa mã hóa):** Bắt buộc `CCCD_ENCRYPTION_KEY` tách riêng khỏi `SUPABASE_SERVICE_ROLE_KEY`.
4. **`SEC-P1-04` (Bật AAL2 cho Reports):** Bật `requireAal2 = true` cho `GET /reports/summary` và `POST /reports/refresh`.
5. **Rate Limiting WebSocket ở tầng Edge / Realtime:**
   - Giới hạn `eventsPerSecond: 10` ở client và cấu hình rate limit kết nối `/supabase/realtime/*` trên Cloudflare WAF / Caddy để chống flood mở hàng nghìn WebSocket từ 1 IP.

---

## 5. Ma trận kiểm thử bảo mật Realtime (Bắt buộc trước Go-Live)

Mọi thay đổi publication `supabase_realtime` phải đi kèm bộ test tự động (cả SQL/RLS lẫn live integration test):

| Mã Test | Kịch bản kiểm thử | Kết quả kỳ vọng (PASS) |
|---|---|---|
| **RT-SEC-01** | `anon` (không có JWT) cố subscribe `orders`, `profiles`, `payroll_periods` | Không nhận được bất kỳ event nào; kết nối bị từ chối hoặc 0 payload. |
| **RT-SEC-02** | `staff` chi nhánh A tự sửa code client subscribe `orders` **không có filter `branch_id`**; tạo đơn ở chi nhánh B | `staff` A nhận **0 event** từ chi nhánh B (WALRUS RLS chặn). |
| **RT-SEC-03** | `staff` cố subscribe `payslips`, `employee_sensitive_profiles`, `employment_contracts`, `app_settings` | Bảng không có trong `supabase_realtime` + RLS chặn → **0 event**. |
| **RT-SEC-04** | `manager` cố subscribe `payslips` hoặc `payroll_periods` của chi nhánh B | **0 event** (Manager không có quyền xem lương hay chi nhánh khác). |
| **RT-SEC-05** | `staff` A cố subscribe `attendance_punches` / `devices` của `staff` B cùng chi nhánh | **0 event** (RLS `user_id = auth.uid()` chặn). |
| **RT-SEC-06** | Admin khóa tài khoản staff khi đang mở app | UI kiểm lại profile khi focus và polling ≤45s lúc tab hiện (cộng dung sai mạng/render trong live test). API kiểm profile active mỗi request và từ chối ngay; OPT-P3 cache nếu bật có giới hạn thu hồi ≤5s và invalidation lifecycle. |
| **RT-SEC-07** | Admin/Manager ở mức `aal1` (chưa nhập mã TOTP) ở trang `/mfa` | `RealtimeManager` **không mở** bất kỳ channel nào cho đến khi đạt `authenticated` (`aal2`). |
| **RT-SEC-08** | Secrets/RLS + catalog publication | 0 service_role ở web, 49/49 RLS; publication đúng 5 bảng orders/cash_shifts/stock_shortages/alerts/report_refresh_log. SQL test và live regression kiểm allowlist chính xác. |
