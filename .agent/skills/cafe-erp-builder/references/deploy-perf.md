# Triển khai & hiệu năng (P10; làm sớm các mục hiệu năng từ P2)

## Máy chủ thật
- VPS Ubuntu LTS tại Việt Nam, ≥4 vCPU / 8 GB RAM nếu tự host cả Supabase (Postgres, Auth, Realtime, PostgREST, Kong). Ít hơn → dùng Supabase Cloud cho giai đoạn đầu và ghi rõ rủi ro chuyển dữ liệu ra nước ngoài (legal-vn.md §1).
- Docker Compose: `caddy` (TLS tự động, header bảo mật, serve file tĩnh `apps/web/dist`), `api`, bộ Supabase self-host, `backup` (cron). Mạng nội bộ; chỉ Caddy mở cổng.
- Cloudflare: proxy bật, DNS trỏ Caddy, firewall chỉ nhận IP Cloudflare, Page Rules cache file tĩnh (`/assets/*` immutable), không cache `/api`.
- Triển khai: GitHub Actions → build image → SSH key riêng quyền hạn chế → `docker compose pull && up -d` → healthcheck → tự rollback nếu fail. Migration chạy trước, chỉ thêm.
- Bí mật: Docker secrets / file `.env` quyền 600 ngoài repo; xoay khóa khi có người rời nhóm.

## Hiệu năng ("mở ngay trên mọi máy, dữ liệu mới hiện tức thì")
Ngân sách: LCP < 2,5 s trên 4G giả lập + CPU chậm 4×; JS ban đầu < 200 KB gzip; tương tác < 100 ms.
- Vite: tách chunk theo route (`React.lazy`), loại thư viện nặng (moment, lodash toàn bộ), kiểm `rollup-plugin-visualizer` ở CI.
- PWA (`vite-plugin-pwa`): precache app shell; menu/ảnh `CacheFirst`; API `NetworkFirst` timeout 3 s; cập nhật nền, báo "có bản mới".
- Dữ liệu: TanStack Query (staleTime hợp lý, cache), **Realtime chỉ subscribe bảng/chi nhánh cần**, cập nhật cache cục bộ từ payload; phân trang keyset; ảo hóa danh sách dài.
- Ảnh: Cloudinary `f_auto,q_auto,w_<đúng kích thước>`, `loading="lazy"`, đặt width/height tránh nhảy layout.
- DB: index cho mọi cột lọc/join/sort chính, partial index đơn đang mở, `EXPLAIN (ANALYZE)` các truy vấn nóng, materialized view cho báo cáo, pool kết nối, `statement_timeout`.
- Máy yếu: ít animation, font hệ thống hoặc 1 font subset, không blur/shadow nặng, không polling (dùng Realtime).
- Đo: Lighthouse CI (mobile) và test tải k6 (vd 50 thiết bị đặt đơn cùng lúc) trước UAT.

## Giám sát & backup (xem security.md §A)
Uptime Kuma (ping `/healthz`), Netdata/Grafana (CPU/RAM/disk/DB), cảnh báo Telegram/Zalo. Backup hằng ngày + WAL, lưu nơi khác, mã hóa, **restore thử hằng tháng**, ghi RPO/RTO.

## UAT & bàn giao
Kịch bản theo vai trò (staff order → pha chế → thanh toán; chấm công; xin nghỉ; kiểm kho; chốt lương), dữ liệu thật ẩn danh, ký duyệt. Tài liệu: hướng dẫn dùng 1 trang/vai trò, quy trình khôi phục, quy trình thu hồi quyền khi nhân viên nghỉ.
