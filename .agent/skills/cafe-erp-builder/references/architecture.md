# Kiến trúc & khởi tạo (P0)

## Cấu trúc repo
```
apps/web        React + Vite + TS (PWA)
apps/api        Fastify + TS (tác vụ nhạy cảm)
supabase/migrations   *.sql đánh số (0001_foundation.sql đã có sẵn trong templates/)
supabase/tests        *.sql kiểm thử RLS
docs/PROGRESS.md      trạng thái dự án
design-system/MASTER.md  (do ui-ux-pro-max sinh, P2)
deploy/         docker-compose.yml, Caddyfile, backup scripts
```

## Luồng dữ liệu
```
Điện thoại/PC ──HTTPS──> Cloudflare (WAF, rate limit, ẩn IP gốc)
   └─> Caddy (TLS, header bảo mật) ─┬─> web (file tĩnh)
                                    ├─> api  (Fastify: lương, đổi role, ký upload, xuất file)
                                    └─> Supabase (Kong → Auth / PostgREST / Realtime) → Postgres
```
- Đọc/ghi thường: supabase-js → RLS quyết định. Thao tác nghiệp vụ nguyên tử (đổi trạng thái đơn, trừ kho): RPC `security definer` có kiểm tra quyền.
- Việc cần bí mật hoặc service_role: **chỉ** ở `apps/api`. service_role key KHÔNG bao giờ vào bundle web.
- Realtime: client subscribe `orders` lọc theo `branch_id`; nhận sự kiện → cập nhật cache TanStack Query (`setQueryData`), không refetch toàn bộ.

## Biến môi trường (file `.env.example` được commit, `.env` thì không)
`SUPABASE_URL`, `SUPABASE_ANON_KEY` (web), `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET`, `ALLOWED_ORIGINS`, `APP_ENV`. Web chỉ nhận biến có tiền tố `VITE_` và chỉ gồm giá trị công khai.

## CI tối thiểu (`npm run ci`)
lint + typecheck → unit test → chạy migration vào Postgres tạm → chạy `supabase/tests/*.sql` (fail nếu có dòng `FAIL`) → `npm audit --omit=dev --audit-level=high` → gitleaks → build web (kiểm tra kích thước bundle). Ghim phiên bản GitHub Actions theo SHA.

## Quy ước
- Migration chỉ thêm, không sửa file cũ. Mỗi bảng mới: RLS + policy + test + trigger audit nếu là dữ liệu nhạy cảm.
- Lỗi trả client: mã + thông điệp chung; chi tiết ghi log nội bộ (pino, che trường nhạy cảm).
- Phân trang bắt buộc cho mọi danh sách (cursor/keyset), tối đa 100 dòng/lần.
