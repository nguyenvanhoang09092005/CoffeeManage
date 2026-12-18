# Hướng dẫn thiết lập máy chủ sản xuất (VPS Ubuntu LTS + Cloudflare)

> Thay các giá trị placeholder trước khi chạy: `DOMAIN`, `SERVER_IP`, `DEPLOY_USER`, `SSH_PORT` (mặc định 2222).

## 1. Yêu cầu hạ tầng
- VPS **Ubuntu 24.04 LTS** đặt tại Việt Nam (giảm độ trễ và tránh chuyển dữ liệu cá nhân ra nước ngoài theo Luật 91/2025/QH15).
- Cấu hình tối thiểu: **4 vCPU / 8 GB RAM / 80 GB NVMe** (chạy Caddy + API + Supabase self-host + backup).
- Bật mã hóa ổ đĩa (LUKS hoặc volume encryption của nhà cung cấp VPS).

## 2. Khởi tạo tài khoản & khóa SSH (tắt mật khẩu, tắt root)
```bash
# Tạo user deploy không có quyền root mặc định
adduser --disabled-password --gecos "" deploy
usermod -aG sudo,docker deploy
mkdir -p /home/deploy/.ssh && chmod 700 /home/deploy/.ssh
# Dán public key của quản trị & GitHub Actions deploy key (ed25519) vào /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
```

Tạo `/etc/ssh/sshd_config.d/99-hardening.conf`:
```text
Port 2222
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers deploy
MaxAuthTries 3
X11Forwarding no
```
Kiểm tra & tải lại:
```bash
sudo sshd -t && sudo systemctl reload ssh
```

## 3. Tường lửa UFW — chỉ cho dải IP Cloudflare vào cổng 80/443
Tuyệt đối **không** mở cổng 5432 (Postgres), 4000 (API), 8000 (Kong) ra Internet.

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing

# Chỉ mở cổng SSH (nên giới hạn thêm theo IP văn phòng/VPN nếu có)
sudo ufw allow 2222/tcp comment 'SSH'

# Chỉ cho phép dải IP Cloudflare (IPv4 & IPv6) vào 80/443
for ip in $(curl -fsSL https://www.cloudflare.com/ips-v4); do
  sudo ufw allow proto tcp from "$ip" to any port 80,443 comment 'Cloudflare IPv4'
done
for ip in $(curl -fsSL https://www.cloudflare.com/ips-v6); do
  sudo ufw allow proto tcp from "$ip" to any port 80,443 comment 'Cloudflare IPv6'
done

sudo ufw --force enable
sudo ufw status verbose
```
Kiểm tra chặn IP gốc (chạy từ máy bên ngoài):
```bash
curl -I --max-time 5 https://SERVER_IP   # Phải timeout / bị từ chối
```
Tạo cron cập nhật dải IP Cloudflare định kỳ hằng tháng.

## 4. Fail2ban & tự động cập nhật bản vá bảo mật
```bash
sudo apt-get update && sudo apt-get install -y fail2ban unattended-upgrades apt-listchanges
sudo dpkg-reconfigure -plow unattended-upgrades
```

Tạo `/etc/fail2ban/jail.local`:
```ini
[DEFAULT]
bantime = 1h
findtime = 10m
maxretry = 5
banaction = ufw

[sshd]
enabled = true
port = 2222
```
```bash
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

## 5. Cài Docker Engine & Compose plugin
```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker deploy
# Tạo thư mục triển khai & bí mật (quyền 600)
sudo mkdir -p /opt/cafe-erp /etc/cafe-erp
sudo chown -R deploy:deploy /opt/cafe-erp
sudo chmod 700 /etc/cafe-erp
```
Đặt `deploy/.env.prod` quyền `600` (chỉ user `deploy` đọc được) và `/etc/cafe-erp/rclone.conf` quyền `600`.

## 6. Cấu hình Cloudflare (Proxy + SSL Full (strict) + WAF + Rate Limit + Cache)
1. **DNS**:
   - Bản ghi `A` cho `DOMAIN` trỏ về `SERVER_IP` với **Proxied (mây cam)** BẬT.
   - Không tạo bất kỳ bản ghi DNS nào trỏ trực tiếp (DNS-only) về `SERVER_IP` để tránh lộ IP gốc.
2. **SSL/TLS**:
   - Encryption mode: **Full (strict)** (Caddy tự cấp chứng chỉ TLS hợp lệ).
   - Bật **Always Use HTTPS**, **Minimum TLS Version = 1.2**, **Automatic HTTPS Rewrites**.
3. **Security → WAF & Bot**:
   - Bật **Cloudflare Managed Ruleset** và **OWASP Core Ruleset**.
   - Bật **Bot Fight Mode**.
4. **Security → Rate Limiting Rules**:
   - Rule 1 (Đăng nhập & xác thực): `(http.request.uri.path contains "/supabase/auth/v1/token")` → tối đa **10 req / 1 phút / IP**, hành động `Block` 10 phút.
   - Rule 2 (API chung): `(http.request.uri.path starts_with "/api/")` → tối đa **120 req / 1 phút / IP**, hành động `Block` 1 phút.
5. **Caching → Cache Rules**:
   - Rule 1: `URI Path starts with /assets/` → **Eligible for cache**, Edge TTL = 1 năm (khớp `immutable` từ Caddy).
   - Rule 2: `URI Path starts with /api/` hoặc `/supabase/` → **Bypass cache**.

## 7. Nghiệm thu bảo mật hạ tầng (đóng nốt checklist P9)
- `curl -I --max-time 5 https://SERVER_IP` → bị từ chối (UFW chặn IP gốc).
- Kiểm tra `https://securityheaders.com/?q=https://DOMAIN` → đạt hạng **A / A+**.
- Chạy `trivy image ghcr.io/ORG_PLACEHOLDER/coffee-manage-api:latest --severity HIGH,CRITICAL --exit-code 1` → 0 lỗ hổng.
- Chạy `deploy/backup/backup.sh` và `deploy/backup/restore.sh` → ghi biên bản restore thành công.
