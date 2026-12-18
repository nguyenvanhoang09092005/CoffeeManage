# Sao lưu & Khôi phục dữ liệu (Backup & DR)

## Mục tiêu khôi phục (RPO / RTO)
- **RPO (Recovery Point Objective)**: **≤ 15 phút** nhờ lưu trữ WAL liên tục (`archive_mode=on`) kết hợp `pg_dump` hằng ngày lúc 02:00 UTC (09:00 giờ VN, hoặc chỉnh `BACKUP_SCHEDULE` thành `0 19 * * *` cho 02:00 giờ VN).
- **RTO (Recovery Time Objective)**: **≤ 30 phút** trên VPS dự phòng (tải bản sao lưu mã hóa mới nhất, giải mã `age`, `pg_restore`, kiểm tra RLS & `/healthz`).
- **Thời gian lưu giữ (Retention)**: tối thiểu **30 ngày** tại kho lưu trữ khác máy chủ (Cloudflare R2 / Backblaze B2 / S3 khác vùng).
- **Mã hóa**: bất đối xứng bằng `age` — máy chủ production chỉ giữ khóa công khai (`BACKUP_AGE_RECIPIENT`), khóa bí mật (`age.key`) lưu ngoại tuyến tại két bảo mật của chủ quán.

## Tạo cặp khóa `age` (chạy 1 lần trên máy quản trị ngoại tuyến)
```bash
age-keygen -o cafe-erp-backup.age.key
# Lưu file cafe-erp-backup.age.key vào password manager / USB mã hóa (KHÔNG lưu trên VPS).
# Lấy dòng `# public key: age1...` điền vào BACKUP_AGE_RECIPIENT trong deploy/.env.prod.
```

## Kiểm thử khôi phục tự động (1 lệnh / chạy được trong CI)
```bash
npm run test:backup-restore
```
Lệnh trên sẽ:
1. Tạo DB tạm nguồn, áp dụng toàn bộ `supabase/migrations/*.sql` và dữ liệu mẫu.
2. Chạy `pg_dump` → mã hóa (bằng `age` nếu có trên máy, hoặc AES-256-GCM khi chạy cục bộ không cài `age`) → giải mã.
3. Khôi phục sang một DB tạm khác, đối chiếu số bảng `public` bật RLS và số dòng mẫu, sau đó dọn sạch cả 2 DB tạm.

## Diễn tập khôi phục định kỳ hằng tháng
1. Tải bản sao lưu mới nhất từ kho offsite: `rclone copy offsite:cafe-erp-backups/dumps/<latest>.dump.age /tmp/`
2. Chạy `AGE_IDENTITY_FILE=/secure/cafe-erp-backup.age.key ./deploy/backup/restore.sh /tmp/<latest>.dump.age postgresql://...`
3. Ghi biên bản ngày giờ, thời lượng thực tế (RTO), người thực hiện vào nhật ký vận hành.
