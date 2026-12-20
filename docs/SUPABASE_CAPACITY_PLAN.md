# CoffeeManage — Supabase Capacity Plan & Cost Forecast

- **Ngày lập kế hoạch:** 2026-12-20
- **Project đối chiếu:** `ojvrbiixtejlqqpvhokl.supabase.co` (`PostgreSQL 17.12`, `max_connections = 60`, `shared_buffers = 224 MB`, `Shared CPU`, region `aws-0-eu-west-1`).
- **Quy ước phân biệt dữ liệu:**
  - **[Đo thực tế]:** Lấy trực tiếp từ `pg_settings`, `pg_stat_*`, và 2 đợt load test `run-stepped-load.mjs`.
  - **[Dự báo]:** Ngoại suy toán học từ tốc độ tiêu thụ đo được theo số chi nhánh / số giờ cao điểm (giả định 1 quán mở 14h/ngày, 4h cao điểm/ngày, 30 ngày/tháng).
  - **[Giới hạn gói]:** Theo bảng giá & hạn mức chính thức hiện hành của Supabase (Free / Pro / Team); chưa đọc trực tiếp billing dashboard do không có `SUPABASE_ACCESS_TOKEN`.

---

## 1. Bảng đối chiếu hạn mức & ngưỡng cảnh báo (70% / 85% / 95%)

### A. So với gói Supabase Free ($0/tháng — Nano Shared CPU, 512 MB RAM)

| Tài nguyên | Giới hạn gói [Giới hạn gói] | Cảnh báo 70% | Cảnh báo 85% | Khẩn cấp 95% | Mức đo thực tế [Đo thực tế] | Mức dự báo 1 quán (10–20 thiết bị) [Dự báo] | Trạng thái |
|---|---:|---:|---:|---:|---|---|---|
| **Database Size** | 500 MB | 350 MB | 425 MB | 475 MB | **19.8 MB (3.96%)** | ~120–180 MB / năm (tăng ~10 MB/tháng) | An toàn (< 70%) |
| **RAM (Postgres)** | ~512 MB (`shared_buffers 224 MB`) | 358 MB | 435 MB | 486 MB | Cache hit **100%**, nhưng `work_mem 2.13 MB` gây `5.68 GB` temp spill | Đủ cho 1 quán (< 20 VUs), thiếu khi chạy báo cáo lớn | Cảnh báo ở > 20 VUs |
| **CPU (Shared)** | Shared vCPU (có burst credit) | 70% | 85% | 95% | **~66% ở 50 VUs**, **>100% ở 100 VUs**; cạn credit ở Run 2 từ 20 VUs | Chạm **70–85%** nếu 15–20 thiết bị mở Realtime liên tục | **Điểm nghẽn chính** |
| **Network Egress** | 5 GB / tháng | 3.5 GB | 4.25 GB | 4.75 GB | `18 KB/s` (5 VUs), `94 KB/s` (10 VUs), `344 KB/s` (20 VUs), `1,242 KB/s` (50 VUs) | 10 VUs (4h peak/ngày): **~40 GB/tháng**; 20 VUs: **~145 GB/tháng** | **Vượt 95% gói Free** |
| **Realtime Messages** | 2,000,000 / tháng | 1.40M | 1.70M | 1.90M | `16.9/s` (5 VUs), `77.2/s` (10 VUs), `345.5/s` (20 VUs), `1,382/s` (50 VUs) | 10 VUs (4h peak/ngày): **~33M msgs/tháng** (nếu mọi máy subscribe `orders`) | **Vượt 95% gói Free** |
| **Realtime Peak Conns** | 200 concurrent | 140 | 170 | 190 | **100/200 (50%)** kiểm chứng kết nối thành công `100/100` | 10–50 thiết bị (5%–25%) | An toàn (< 70%) |
| **DB Direct Connections** | 60 (`max_connections`) | 42 | 51 | 57 | Nền **15/60 (25%)**; đỉnh tải **32/60 (53.3%)** ở 100 VUs | 22–32 / 60 (37%–53%) | An toàn (< 70%) |
| **API Traffic (Fastify)** | Không giới hạn cứng từ Supabase (phụ thuộc VPS/container) | 70% CPU/RAM | 85% CPU/RAM | 95% CPU/RAM | Sau tối ưu: **4.7–15.5% CPU**, **83–92 MB RSS** | 1 container 0.5 vCPU / 256 MB RAM dư tải cho > 100 VUs | Rất an toàn |

> **Lưu ý quan trọng về dự báo Egress & Realtime Messages:** Trong load test, 100% VU đều mở kết nối Realtime tới cùng 1 chi nhánh và tạo đơn liên tục (~2–9 đơn/giây, tương đương 7.000–32.000 đơn/giờ — cao gấp 20–50 lần 1 quán cà phê thật vốn chỉ tạo ~30–80 đơn/giờ!). Nếu quy đổi theo **tốc độ đơn thực tế của 1 quán (60 đơn/giờ × 4 trạng thái = 240 ghi/giờ = 0.067 ghi/giây)** với **10 thiết bị** mở Realtime:
> - **Realtime messages thực tế (1 quán, 14h/ngày, 30 ngày):** `240 × 10 × 14 × 30` ≈ **1.01 triệu msgs/tháng** (50% gói Free, 20% gói Pro).
> - **Realtime + HTTP Egress thực tế (1 quán):** ~**2–4 GB/tháng** (chạm **70%–80%** gói Free 5 GB, chỉ **< 2%** gói Pro 250 GB).
> - Tuy nhiên chỉ cần mở **2–3 chi nhánh** hoặc thêm bảng vào Realtime, gói Free (5 GB egress / 2M msgs + tự pause sau 7 ngày không hoạt động) sẽ vượt 95% ngay lập tức.

### B. So với gói Supabase Pro ($25/tháng — gồm $10 compute credit, 8 GB DB, 250 GB Egress, 5M RT msgs, 500 RT conns)

| Tài nguyên | Giới hạn gói Pro | 70% | 85% | 95% | Đánh giá cho 1–3 quán (10–30 VUs) | Đánh giá cho 5–10 quán (50–100 VUs) |
|---|---:|---:|---:|---:|---|---|
| **Database Size** | 8 GB (`+$0.125/GB`) | 5.6 GB | 6.8 GB | 7.6 GB | ~0.2–0.5 GB (< 7%) | ~1–2 GB (< 25%) |
| **Network Egress** | 250 GB (`+$0.09/GB`) | 175 GB | 212.5 GB | 237.5 GB | ~4–15 GB (< 6%) | ~30–80 GB (< 35%) |
| **Realtime Messages** | 5M (`+$2.50/1M`) | 3.5M | 4.25M | 4.75M | ~1–3M (20%–60%) | ~5–15M (cần Broadcast/gộp kênh hoặc trả vượt mức ~$10–$25) |
| **Realtime Conns** | 500 (`+$10/1,000`) | 350 | 425 | 475 | 10–30 (< 6%) | 50–100 (< 20%) |
| **Compute (Micro 1GB)** | 60 direct / 200 pooler, Shared CPU | 42 conns / 70% CPU | 51 conns / 85% CPU | 57 conns / 95% CPU | Đủ cho 1–2 quán (≤ 20 VUs burst) | **KHÔNG ĐỦ CPU** -> cần nâng Compute |

---

## 2. Chi phí dự kiến theo quy mô vận hành

### Phương án 1: Supabase Cloud (Region `ap-southeast-1` Singapore)

| Quy mô quán | Số người dùng đồng thời (VUs) | Gói & Compute khuyến nghị | Chi phí Supabase dự kiến / tháng | Chi phí VPS cho Fastify API + Web | Tổng dự kiến / tháng |
|---|---:|---|---:|---:|---:|
| **Dev / Staging nội bộ** | ≤ 10 VUs | Free (Nano, 512 MB) | **$0** | $0 (local) | **$0** |
| **1–2 chi nhánh (Go-Live)** | 10–25 VUs | **Pro ($25)** + **Micro** (dùng $10 credit) | **$25** | ~$5–$10 (VPS 1 vCPU/1GB) | **~$30–$35** (~750k–900k VND) |
| **3–5 chi nhánh** | 25–50 VUs | **Pro ($25)** + **Small** (2 GB RAM, $15 - $10 credit = +$5) | **~$30–$40** (kèm RT overage nhỏ) | ~$10–$15 | **~$40–$55** (~1.0–1.4M VND) |
| **6–15 chi nhánh** | 50–100 VUs | **Pro ($25)** + **Large Dedicated** (2 vCPU, 8 GB RAM, $110 - $10 credit = +$100) + tối ưu Realtime Broadcast | **~$125–$150** | ~$15–$20 | **~$140–$170** (~3.5–4.3M VND) |

### Phương án 2: Tự vận hành trọn gói trên VPS Ubuntu tại Việt Nam (`deploy/docker-compose.prod.yml` đã sẵn sàng)
- **VPS 4 vCPU Dedicated / 8 GB RAM / 100 GB NVMe tại Việt Nam (Viettel/FPT/VNPT/VNG):** ~**700.000 – 1.200.000 VND/tháng (~$28–$48/tháng)**.
- **Ưu điểm vượt trội:** Độ trễ mạng **5–15 ms** (nhanh hơn EU-West-1 ~20 lần), **không bị giới hạn Shared-CPU burst credit**, không tính phí Egress/Realtime Messages theo triệu tin, đáp ứng lưu trữ dữ liệu tại Việt Nam (NĐ 53/2022/NĐ-CP & NĐ 356/2025/NĐ-CP).
- **Nhược điểm:** Tự chịu trách nhiệm backup/restore (đã có script `deploy/backup/` với RPO ≤ 15p / RTO ≤ 30p) và vận hành Docker/Caddy.

---

## 3. Khi nào cần nâng cấp (Ngưỡng hành động rõ ràng)

| Chỉ số giám sát | Ngưỡng 70% (Theo dõi) | Ngưỡng 85% (Lên kế hoạch nâng cấp trong 7 ngày) | Ngưỡng 95% (Nâng cấp / cắt tải ngay) | Hành động kỹ thuật |
|---|---|---|---|---|
| **DB CPU / `realtime.list_changes` mean** | CPU > 70% hoặc `list_changes` > 50 ms | CPU > 85% hoặc `list_changes` > 100 ms | CPU > 95% hoặc `p95` order > 1,500 ms | Nâng Compute (Micro -> Small -> Large Dedicated) + chuyển Realtime sang Broadcast |
| **DB Connections (`pg_stat_activity`)** | ≥ 42 / 60 | ≥ 51 / 60 | ≥ 57 / 60 | Chuyển sang Supavisor Transaction Mode (`6543`) + tăng `max_connections` (nâng Compute) |
| **Database Size** | 350 MB (Free) / 5.6 GB (Pro) | 425 MB (Free) / 6.8 GB (Pro) | 475 MB (Free) / 7.6 GB (Pro) | Bật job lưu trữ/dọn `audit_log` cũ theo chính sách retention + nâng gói Pro |
| **Egress / tháng** | 3.5 GB (Free) / 175 GB (Pro) | 4.25 GB (Free) / 212.5 GB (Pro) | 4.75 GB (Free) / 237.5 GB (Pro) | Giảm `limit` KDS, chọn cột tối thiểu, chuyển ảnh menu sang Cloudinary CDN, nâng Pro |
| **Realtime Messages / tháng** | 1.4M (Free) / 3.5M (Pro) | 1.7M (Free) / 4.25M (Pro) | 1.9M (Free) / 4.75M (Pro) | Gỡ bảng không thiết yếu khỏi `supabase_realtime`, chỉ subscribe ở màn hình đang mở |

---

## 4. Khuyến nghị chốt cho Go-Live
1. **Không Go-Live trên gói Supabase Free (EU-West-1):** Tự pause sau 7 ngày, giới hạn 5 GB egress, RTT 240 ms và cạn burst CPU từ 20 VUs.
2. **Nếu chọn Supabase Cloud cho 1–2 quán:** Bắt buộc nâng lên **Pro ($25/tháng)** và đặt project tại **`ap-southeast-1` (Singapore)**; nâng lên **Small/Large Dedicated** trước khi vượt **25–50 thiết bị đồng thời** và chạy lại `tests/perf/run-stepped-load.mjs` để xác nhận mức tải mới.
3. **Nếu ưu tiên chi phí tối ưu + độ trễ thấp + dữ liệu tại Việt Nam:** Triển khai `deploy/docker-compose.prod.yml` trên VPS 4 vCPU / 8 GB RAM tại Việt Nam (~1M VND/tháng) — giải quyết triệt để cả 3 điểm nghẽn (RTT, Shared-CPU throttling, Egress/Realtime quota).
