# Bảo mật (áp dụng liên tục; P9 = nghiệm thu)

Không có hệ thống "an toàn tuyệt đối". Mục tiêu: nhiều lớp phòng thủ + phát hiện sớm + khôi phục nhanh. Mỗi mục dưới đây là việc cụ thể và cách kiểm tra.

## A. Chống sập, quá tải, DoS/DDoS
| Biện pháp | Cách làm | Kiểm tra |
|---|---|---|
| WAF/CDN | Cloudflare proxy bật, SSL "Full (strict)", Managed Rules, Bot Fight. Firewall máy chủ chỉ nhận 80/443 từ dải IP Cloudflare; không lộ IP gốc (không có bản ghi DNS trỏ thẳng) | `curl` thẳng IP gốc bị từ chối |
| Rate limit | Cloudflare rule + `@fastify/rate-limit`: API thường ~100 req/phút/IP; `/login`, đặt lại mật khẩu, chấm công, xuất báo cáo chặt hơn (vd 5–10/phút); khóa tạm theo tài khoản sau N lần sai | Script lặp request → nhận 429 |
| Payload/ReDoS | `bodyLimit` Fastify (vd 100 KB; upload qua Cloudinary/Storage ký sẵn, giới hạn size/định dạng); `requestTimeout`; DB `statement_timeout`; zod `.max()` mọi chuỗi; không dùng regex tự viết phức tạp (dùng `safe-regex` kiểm tra nếu buộc phải) | Gửi body lớn/chuỗi dài → 413/400 |
| Chịu lỗi | Connection pool; healthcheck container + `restart: unless-stopped`; tác vụ nặng (PDF, xuất file, ảnh) ở hàng đợi/worker riêng; giới hạn CPU/RAM từng container | Kill 1 container → tự lên lại |
| Backup/DR | `pg_dump` hằng ngày + lưu WAL (pgBackRest/wal-g) lên nơi lưu **khác máy chủ**, mã hóa (age/gpg), giữ ≥30 ngày; **thử khôi phục mỗi tháng**; ghi RPO/RTO vào PROGRESS.md | Biên bản restore thành công |

## B. Chống lộ dữ liệu & chiếm quyền
- **Broken Access Control**: RLS mọi bảng + GRANT tối thiểu + RPC kiểm tra quyền; thêm test IDOR (đổi id trong request phải 0 dòng/403). Route guard ở React chỉ là UX.
- **Mật khẩu**: Supabase Auth (bcrypt). Chính sách ≥12 ký tự, chặn mật khẩu lộ (bật HIBP nếu có), không dùng chung. Không tự viết băm mật khẩu.
- **Phiên/token**: JWT ngắn hạn, refresh token xoay vòng + phát hiện tái dùng, đăng xuất thu hồi. Lưu ý trung thực: supabase-js giữ phiên ở storage trình duyệt (không HttpOnly) vì Realtime kết nối thẳng; bù bằng CSP chặt (mục XSS), không script bên thứ ba, ESLint cấm `dangerouslySetInnerHTML`. Phương án nâng cao: BFF đặt token trong cookie HttpOnly+Secure+SameSite=Strict, chỉ làm khi chấp nhận mất kết nối Realtime trực tiếp.
- **MFA (TOTP)** bắt buộc cho admin và manager; thao tác nhạy cảm (duyệt lương, đổi role, xuất báo cáo) cần AAL2 + nhập lại mật khẩu gần đây.
- **SQLi**: chỉ dùng query tham số hóa/ORM/RPC; không nối chuỗi SQL; hàm `security definer` luôn `set search_path = ''` và gọi tên đầy đủ schema.
- **XSS**: React escape mặc định; cấm `dangerouslySetInnerHTML`; CSP: `default-src 'self'; script-src 'self'; connect-src 'self' <supabase> <cloudinary>; img-src 'self' data: res.cloudinary.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'`; thêm `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (geolocation chỉ self), HSTS.
- **CSRF**: API dùng Bearer header nên không bị CSRF theo cookie; nếu có cookie xác thực → `SameSite=Strict` + CSRF token.
- **SSRF**: API không fetch URL do người dùng đưa; nếu buộc phải (webhook) → allowlist domain, chặn IP nội bộ (127/8, 10/8, 172.16/12, 192.168/16, 169.254/16) sau khi resolve DNS.
- **Upload ảnh**: chữ ký upload từ server, `allowed_formats`, `max_file_size`, thư mục cố định theo vai trò; ảnh nhân sự ở bucket private + URL ký ngắn hạn; xóa EXIF/GPS.
- **Mã hóa**: HTTPS-only (HSTS preload khi ổn định); ổ đĩa mã hóa (LUKS) hoặc mã hóa theo nhà cung cấp; trường cực nhạy (số tài khoản, CCCD) mã hóa cột (pgsodium/Vault) hoặc đừng lưu; `.env` không vào Git.

## C. Chuỗi cung ứng & vận hành
- Lỗi production: không trả stack trace; thông điệp chung + mã lỗi; log chi tiết nội bộ (pino, redact password/token/CCCD/lương).
- **CORS**: `ALLOWED_ORIGINS` cụ thể; không `*` đi kèm credentials.
- **Dependency**: lockfile, `npm ci`, `npm audit --omit=dev --audit-level=high` trong CI, Renovate/Dependabot, ghim Action theo SHA, ít thư viện (ponytail giúp), chạy `--ignore-scripts` khi thử gói lạ. Quét: semgrep, trivy (image), gitleaks (pre-commit + CI).
- **Máy chủ**: SSH chỉ khóa (tắt mật khẩu, tắt root login), fail2ban, ufw, tự cập nhật bản vá bảo mật, Postgres không mở ra Internet, container không chạy root, `read_only` khi có thể, không mount docker.sock, tách mạng Docker nội bộ.
- **Audit & giám sát**: ghi đăng nhập thất bại, đổi role, duyệt/sửa lương, xuất báo cáo, hủy đơn, chấm công bất thường, sửa kho; `audit_log` bất biến. Giám sát CPU/RAM/disk/DB connection (Uptime Kuma + Netdata/Grafana), cảnh báo qua Telegram/Zalo/email.
- **Kiểm thử**: OWASP ZAP baseline trong CI; checklist OWASP ASVS mức 2; thử xâm nhập nội bộ ở P9 (IDOR, brute-force, upload độc, XSS, rate-limit, lộ `.env`/`.git`).
- **Ứng phó sự cố** (`docs/INCIDENT.md`): ai làm gì, cô lập (đổi khóa, khóa tài khoản), giữ log, khôi phục từ backup, thông báo vi phạm dữ liệu theo luật (legal-vn.md).

## Nghiệm thu P9 (tick hết mới qua phase)
- [ ] `psql -f supabase/tests/*.sql` không có FAIL; mọi bảng public bật RLS
- [ ] Không secret trong Git (gitleaks sạch, lịch sử cũng sạch)
- [ ] `npm audit` không còn high/critical; image trivy sạch
- [ ] Cloudflare WAF + rate limit hoạt động; IP gốc không truy cập trực tiếp được
- [ ] MFA bật cho admin/manager; phiên hết hạn/thu hồi đúng
- [ ] CSP/HSTS đúng (securityheaders.com ≥ A); không có mixed content
- [ ] Backup tự động + đã restore thử thành công
- [ ] Audit log ghi đủ sự kiện chủ chốt; cảnh báo hoạt động
- [ ] Tài liệu sự cố + quy trình thu hồi quyền khi nhân viên nghỉ việc
