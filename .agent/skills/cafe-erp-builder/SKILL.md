---
name: cafe-erp-builder
description: Dựng web app nội bộ cho quán cà phê (React + Supabase/PostgreSQL) với 3 quyền admin/manager/staff, order bằng điện thoại, chấm công, xếp lịch, lương, kho, bảo mật và pháp lý Việt Nam. Dùng khi bắt đầu hoặc TIẾP TỤC dự án này; luôn đọc docs/PROGRESS.md trước.
---

# Cafe ERP Builder

Mục tiêu: hệ thống nội bộ hoàn chỉnh, chạy trên máy chủ thật, làm theo phase, lưu tiến độ để phiên sau không phải đọc lại dự án.

## 1. Giao thức mỗi phiên (BẮT BUỘC, tiết kiệm token)
1. Đọc **chỉ** `docs/PROGRESS.md` (≤60 dòng). Chưa có file → copy `templates/PROGRESS.md` sang `docs/PROGRESS.md`, copy `templates/CLAUDE.md` sang `CLAUDE.md` gốc dự án.
2. Cần hiểu code cũ → đọc `graphify-out/GRAPH_REPORT.md` hoặc `/graphify query "..."`. KHÔNG quét lại cả repo, KHÔNG đọc lại module đã `[x]`.
3. Chỉ làm đúng mục **"Task kế tiếp"**. Xong phải: chạy test → cập nhật PROGRESS.md (tick, ghi task kế tiếp, bẫy gặp phải) → commit nhỏ → `graphify update .` (hoặc hook post-commit).
4. Hết ngữ cảnh/ngắt giữa chừng: ghi trạng thái dở dang vào PROGRESS.md TRƯỚC khi dừng.
5. Câu hỏi làm rõ: chỉ hỏi khi quyết định không thể đảo ngược. Còn lại chọn mặc định ở mục 3 và ghi vào "Quyết định đã chốt".

## 2. Phân vai các skill (đã giải quyết xung đột — không đổi nếu không có lý do)
| Skill | Dùng cho | Giới hạn |
|---|---|---|
| **superpowers** | Quy trình chính mỗi phase: brainstorming → writing-plans → TDD → verification | Brainstorm 1 lần/phase, không lặp |
| **ponytail** | Code UI/CRUD thường: ít code nhất, dùng native/thư viện sẵn có | **TẮT cho** auth, RLS, lương, kho (giao dịch), audit, xác thực chấm công: viết đủ + có test |
| **ui-ux-pro-max** | Chỉ phase UI: sinh design system 1 lần, lưu `design-system/MASTER.md`, các màn sau đọc file đó | Không gọi lại search.py cho từng màn |
| **graphify** | Bản đồ code/ghi nhớ cấu trúc; thay việc đọc lại repo | Chạy sau mỗi phase |
| **agent-skills** (chỉ chọn lọc) | `security-and-hardening`, `performance-optimization`, `shipping-and-launch`, `observability-and-instrumentation` | KHÔNG dùng spec/plan/TDD/review/debug của nó — trùng superpowers |

Xung đột cần nhớ: ponytail "ít code" ≠ bỏ kiểm tra bảo mật. Khi xung đột, bảo mật và đúng luật thắng.

## 3. Quyết định đã chốt (mặc định)
- **FE**: React + Vite + TypeScript, React Router, TanStack Query, Tailwind + shadcn/ui, react-hook-form + zod, `vite-plugin-pwa` (mobile-first, cài lên màn hình chính).
- **Dữ liệu**: PostgreSQL qua **Supabase** (Auth + Realtime + RLS). Firebase **không dùng** (trùng Auth/DB với Supabase; thêm 1 nhà cung cấp = thêm rủi ro dữ liệu). Chỉ cân nhắc FCM nếu cần push.
- **BE mỏng**: Fastify + TypeScript cho tác vụ nhạy cảm (tính lương, đổi role, ký upload Cloudinary, xuất báo cáo, webhook). Còn lại dùng RLS + RPC.
- **Ảnh**: Cloudinary cho ảnh menu (công khai, upload có chữ ký từ server). Ảnh nhân sự/chấm công/giấy tờ → Supabase Storage **bucket private**. Bỏ ImgBB (công khai, không có upload ký/giới hạn → lộ dữ liệu cá nhân).
- **Hạ tầng**: VPS Ubuntu tại Việt Nam, Docker Compose (Caddy → web + api + Supabase self-host), Cloudflare phía trước. Chi tiết `references/deploy-perf.md`.
- **Tiền**: số nguyên VND. **Giờ**: lưu UTC, hiển thị `Asia/Ho_Chi_Minh`, thời gian chấm công lấy từ server.
- **Ngôn ngữ UI**: tiếng Việt, mã nguồn/commit tiếng Anh.

## 4. Phase (mỗi phase đọc đúng 1 file tham chiếu)
| Phase | Nội dung | Tham chiếu | Xong khi |
|---|---|---|---|
| P0 | Khởi tạo repo, env, CI (lint, test, gitleaks, audit), docker-compose dev | architecture.md | `npm run ci` xanh, không secret trong git |
| P1 | Schema nền + RLS + Auth + 3 vai trò + MFA + audit | database.md, `templates/0001_foundation.sql` | `tests/rls_foundation.sql` toàn PASS |
| P2 | Design system + khung app + PWA + đăng nhập | modules.md §UI | Lighthouse mobile ≥90, qua test đăng nhập 3 vai trò |
| P3 | Menu + order điện thoại + màn pha chế realtime + thanh toán | modules.md §Order | 2 máy: order → pha chế thấy <1s |
| P4 | Chấm công | modules.md §Chấm công | Không chấm hộ/giả giờ được trong test |
| P5 | Xếp lịch + nghỉ phép + đổi ca | modules.md §Lịch | Cảnh báo vi phạm giờ làm/OT đúng |
| P6 | Kho: nguyên liệu, công thức, nhập/xuất, kiểm kê | modules.md §Kho | Trừ kho theo đơn đúng, không âm kho |
| P7 | Lương + phiếu lương | modules.md §Lương, legal-vn.md | Golden tests lương xanh, kế toán duyệt |
| P8 | Báo cáo/dashboard + xuất file + hóa đơn điện tử adapter | modules.md §Báo cáo | Số khớp với dữ liệu gốc |
| P9 | Hardening + pháp lý + pen-test nội bộ | security.md, legal-vn.md | Checklist security.md toàn tick |
| P10 | Triển khai thật, backup, giám sát, UAT | deploy-perf.md | Restore thử thành công, UAT ký duyệt |

## 5. Định nghĩa "xong" cho mọi task
- Test tự động pass (đặc biệt RLS cho mọi bảng mới: thêm vào `tests/`, bảng nào chưa bật RLS là lỗi).
- Mọi input qua zod ở FE **và** kiểm lại ở DB/API; không tin giá/quyền từ client.
- Không `console.log` dữ liệu cá nhân, không secret trong code.
- PROGRESS.md đã cập nhật, commit nhỏ, graph đã cập nhật.

## 6. Việc KHÔNG làm (tránh tốn token)
Không viết lại tài liệu dài, không refactor module đã xong khi không có bug, không thêm thư viện khi native/đã có làm được, không tạo tính năng ngoài danh sách phase. Ý tưởng mới → ghi vào mục "Backlog" của PROGRESS.md.
