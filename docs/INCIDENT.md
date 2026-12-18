# Quy trình Ứng phó Sự cố Bảo mật & Vi phạm Dữ liệu cá nhân (Incident Response Plan)

> Áp dụng cho hệ thống nội bộ CoffeeManage. Tài liệu tham chiếu **Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15** và **Nghị định 356/2025/NĐ-CP** (hiệu lực từ 01/01/2026). Các mẫu biểu/đầu mối cụ thể cần được Chủ quán / Luật sư xác nhận trước khi vận hành chính thức.

---

## 1. Phân công vai trò khi có sự cố
| Vai trò | Người phụ trách (điền trước Go-Live) | Nhiệm vụ chính |
|---|---|---|
| Chỉ huy sự cố (IC) | Chủ quán (`admin`) | Quyết định cô lập, phê duyệt thông báo ra ngoài, làm việc với cơ quan chức năng |
| Kỹ thuật (Tech Lead) | Người vận hành VPS/Supabase | Cô lập hạ tầng, đổi khóa/mật khẩu, thu thập & bảo toàn log, khôi phục từ backup |
| Pháp lý / DPO | Kế toán / Luật sư tư vấn | Đánh giá phạm vi dữ liệu bị lộ, lập thông báo theo Mẫu quy định của NĐ 356/2025/NĐ-CP |

---

## 2. Quy trình 5 bước (thực hiện theo đúng thứ tự)

### Bước 1 — Phát hiện & Phân loại (0 – 30 phút)
- Nguồn phát hiện: cảnh báo đăng nhập bất thường / khóa tạm (`ACCOUNT_TEMP_LOCKED`), bất thường trong `public.audit_log`, báo cáo từ nhân viên, hoặc cảnh báo hạ tầng (CPU/Disk/WAF).
- Phân loại mức độ:
  - **P0 (Nghiêm trọng)**: nghi lộ `SUPABASE_SERVICE_ROLE_KEY`, chiếm quyền `admin`, rò rỉ dữ liệu cá nhân/lương/hợp đồng, mã độc hoặc truy cập trái phép DB.
  - **P1 (Cao)**: chiếm tài khoản `manager`/`staff`, lỗi phân quyền IDOR, DDoS làm gián đoạn bán hàng.
  - **P2 (Trung bình)**: thử brute-force bị chặn, cấu hình sai không gây lộ dữ liệu.

### Bước 2 — Cô lập ngay lập tức (≤ 1 giờ)
1. **Khóa tài khoản bị xâm nhập**: gọi `PATCH /admin/users/:id` với `{ "is_active": false }` (tự động gọi `offboard_employee()` → đặt `is_active = false`, thu hồi toàn bộ thiết bị chấm công `devices.status = 'revoked'`, xóa phiên `auth.sessions`/`auth.refresh_tokens`, ban trên Supabase Auth và ghi `audit_log`).
2. **Đổi toàn bộ khóa/bí mật bị ảnh hưởng**:
   - Xoay vòng `JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, mật khẩu Postgres, `CLOUDINARY_API_SECRET`.
   - Buộc đăng xuất toàn bộ phiên và yêu cầu đặt lại mật khẩu + xác thực lại MFA (TOTP) cho toàn bộ `admin` và `manager`.
3. **Cô lập mạng (nếu P0)**: bật chế độ "Under Attack" trên Cloudflare WAF, chặn IP tấn công, tạm dừng container bị nghi ngờ nhưng **KHÔNG xóa container/volume trước khi sao lưu log**.

### Bước 3 — Bảo toàn bằng chứng & Nhật ký (Forensics)
- Sao chép ngay (read-only) các nguồn log có mốc thời gian UTC:
  - `public.audit_log` (bất biến, lưu ≥ 12 tháng theo `legal_params.retention_audit_log_days`).
  - Log Fastify API (đã redact PII), log Caddy/Cloudflare WAF, log Supabase Auth/Postgres.
- Tạo bản chụp (snapshot) ổ đĩa/DB và tính mã băm SHA-256 để bảo toàn chứng cứ phục vụ điều tra.

### Bước 4 — Khôi phục an toàn (Recovery)
1. Vá lỗ hổng gốc (code/RLS/cấu hình) và xác minh bằng `npm run ci`, `npm run test:db`, `npm run check:rls`.
2. Nếu DB bị sửa/xóa trái phép: khôi phục từ bản backup sạch gần nhất (`pg_dump` + WAL mã hóa ngoài máy chủ) trên môi trường tách biệt, đối chiếu tính toàn vẹn dữ liệu đơn hàng/kho/lương trước khi chuyển lưu lượng trở lại.
3. Theo dõi chặt trong 72 giờ sau khôi phục.

### Bước 5 — Thông báo vi phạm dữ liệu cá nhân (theo Luật 91/2025/QH15 & NĐ 356/2025/NĐ-CP)
- **Thời hạn bắt buộc**: **chậm nhất không quá 72 giờ** kể từ khi phát hiện hành vi vi phạm quy định về bảo vệ dữ liệu cá nhân có khả năng gây tổn hại đến quốc phòng, an ninh quốc gia, trật tự, an toàn xã hội, hoặc xâm phạm đến tính mạng, sức khỏe, danh dự, nhân phẩm, tài sản của chủ thể dữ liệu (và trường hợp lộ, mất dữ liệu nhạy cảm theo Khoản 3 Điều 8 NĐ 356/2025/NĐ-CP).
- **Cơ quan nhận thông báo**: **Cục An ninh mạng và phòng, chống tội phạm sử dụng công nghệ cao (A05) — Bộ Công an** (Cơ quan chuyên trách bảo vệ dữ liệu cá nhân).
- **Thông báo cho chủ thể dữ liệu (nhân viên bị ảnh hưởng)**: thông báo kịp thời (trong 72 giờ đối với dữ liệu nhạy cảm / khi có nguy cơ ảnh hưởng quyền lợi) về loại dữ liệu bị ảnh hưởng, biện pháp đã cô lập và hướng dẫn nhân viên tự bảo vệ (đổi mật khẩu, cảnh giác lừa đảo).
- **Nội dung hồ sơ thông báo** (theo biểu mẫu quy định — xác nhận lại mẫu hiện hành của NĐ 356/2025/NĐ-CP, vd. Mẫu số 08):
  - Mô tả bản chất vụ việc, thời điểm phát hiện, thời điểm xảy ra (ước tính).
  - Loại dữ liệu cá nhân và số lượng chủ thể dữ liệu bị ảnh hưởng.
  - Đầu mối liên hệ của Chủ quán / Người phụ trách bảo vệ dữ liệu.
  - Các biện pháp đã và đang triển khai để cô lập, giảm thiểu thiệt hại và ngăn tái diễn.
  - Nếu chưa thể thu thập đủ thông tin trong 72 giờ: gửi thông báo ban đầu đúng hạn và bổ sung cập nhật ngay khi có kết quả điều tra.

---

## 3. Quy trình thu hồi quyền khi nhân viên nghỉ việc (Offboarding Checklist)
1. Admin đăng nhập với MFA (`aal2`) + xác thực lại mật khẩu (≤ 5 phút).
2. Thực hiện thu hồi quyền qua `PATCH /admin/users/:id` (`{ "is_active": false }`) hoặc RPC `public.offboard_employee(user_id, reason)`:
   - [x] Đặt `profiles.is_active = false` và ghi nhận `profiles.offboarded_at`.
   - [x] Thu hồi toàn bộ thiết bị chấm công (`devices.status = 'revoked'`, ghi `revoked_at`).
   - [x] Hủy toàn bộ phiên đăng nhập & refresh token (`admin_revoke_user_sessions` + ban tài khoản trên Supabase Auth).
   - [x] Ghi vết bất biến `OFFBOARD_EMPLOYEE` vào `public.audit_log`.
3. Kiểm tra dữ liệu pháp lý:
   - Chứng từ lương/thuế/hợp đồng được giữ nguyên theo `legal_params.retention_payroll_accounting_years` (mặc định 10 năm, chờ kế toán xác nhận).
   - Sau thời hạn `legal_params.retention_personal_profile_days_after_offboard` (mặc định 90 ngày, chờ luật sư xác nhận), job `public.run_data_retention_job()` tự động ẩn danh tên/SĐT trên `profiles`.
