# Phase 1 — Xác thực ghi và xác nhận xóa

## Kết quả

- Bỏ kiểm tra tuổi `passwordAuthAt`/5 phút khỏi các route ghi trong `admin-users` và khỏi duyệt/khóa kỳ lương.
- Giữ nguyên xác thực bearer, trạng thái tài khoản, role, AAL2, rate limit, lockout, RLS, audit và kiểm tra nghiệp vụ.
- Xóa UI nhập lại mật khẩu + TOTP trên màn lương; phiên AAL2 hợp lệ gọi thao tác trực tiếp.
- Thêm `ConfirmDeleteDialog` dùng chung, có nút **Hủy**/**Xóa**, phím Escape, trạng thái loading và thông báo hành động không thể hoàn tác.
- Dùng dialog cho xóa nhân sự, chi nhánh, ca nháp, mẫu ca và khung giờ rảnh. Xóa vĩnh viễn nhân sự vẫn yêu cầu gõ đúng email.

## Bằng chứng

| Hạng mục | Kết quả |
| --- | --- |
| Admin POST/PATCH với `passwordAuthAt` cũ hoặc `null` | PASS trong `apps/api/src/routes/admin-users.test.ts` |
| Payroll approve/lock với AAL2 nhưng password auth cũ | PASS trong `apps/api/src/routes/payroll.test.ts` |
| Staff thiếu quyền và Admin thiếu AAL2 | 403 vẫn PASS |
| Dialog Hủy không gọi API; Xóa gọi đúng một lần | PASS trong `ConfirmDeleteDialog.test.tsx` và `admin-users-branches.test.tsx` |
| API workspace | `96/96` tests PASS |
| Web workspace | `176/176` tests PASS |
| Typecheck, lint, API build, web build | PASS |

## Rủi ro và giới hạn

- AAL2 vẫn là điều kiện bắt buộc cho các route quản trị nhạy cảm; thay đổi này chỉ bỏ yêu cầu nhập lại mật khẩu theo tuổi phiên.
- Kiểm thử DB/RLS và Go-Live VPS vẫn phụ thuộc Docker, SMTP, domain và thông tin hạ tầng trong `docs/PROGRESS.md`.
- Giai đoạn 0–6 còn lại của yêu cầu tổng hợp chưa được đánh dấu hoàn tất trong tiến độ; task kế tiếp vẫn là cấu hình hạ tầng thật/G6 theo `PROGRESS.md`.
