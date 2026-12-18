# Hướng dẫn cài 5 skill + bộ skill quán cà phê

Chạy trong **Claude Code** (terminal hoặc app desktop) tại thư mục dự án. Cần: Node 20+, Python 3.10+, git. Chạy từng khối, xong thì khởi động lại Claude Code.

## 1. Cài đặt (đúng nguồn)
```text
# Superpowers — quy trình chính (brainstorm → plan → TDD → verify)
/plugin install superpowers@claude-plugins-official
#   (hoặc: /plugin marketplace add obra/superpowers-marketplace
#          /plugin install superpowers@superpowers-marketplace)

# Ponytail — code tối giản. CHỈ cài từ DietrichGebert/ponytail
/plugin marketplace add DietrichGebert/ponytail
/plugin install ponytail@ponytail

# UI UX Pro Max — thiết kế giao diện (cần python3)
/plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
/plugin install ui-ux-pro-max@ui-ux-pro-max-skill

# Agent Skills — CHỈ cài vài skill không trùng superpowers
/plugin marketplace add addyosmani/agent-skills
/plugin install agent-skills@addy-agent-skills
#   hoặc chọn lẻ trong terminal:
#   npx skills add addyosmani/agent-skills --skill security-and-hardening --skill performance-optimization --skill shipping-and-launch --skill observability-and-instrumentation
```
```bash
# Graphify — bản đồ code (tên gói PyPI có 2 chữ y)
pipx install graphifyy        # hoặc: uv tool install graphifyy
graphify install              # cài skill vào ~/.claude/skills/graphify
# trong thư mục dự án, sau khi có code:
graphify claude install       # ghi quy tắc CLAUDE.md + hook: Claude xem graph trước khi grep
graphify hook install         # tự cập nhật graph sau mỗi commit
```
Nếu `/plugin` báo SSH `Permission denied (publickey)`: dùng URL HTTPS đầy đủ `https://github.com/addyosmani/agent-skills.git` cho lệnh `marketplace add`.

## 2. Xung đột đã xử lý — chọn gì, bỏ gì
| Cặp trùng | Chọn | Lý do |
|---|---|---|
| Superpowers ↔ Agent Skills (cùng có spec/plan/TDD/review/debug) | **Superpowers** làm quy trình chính; Agent Skills chỉ lấy security, performance, shipping, observability | Hai bộ quy trình cùng kích hoạt sẽ mâu thuẫn và tốn token gấp đôi |
| Ponytail (viết ít code nhất) ↔ yêu cầu bảo mật đầy đủ | Giữ cả hai, **tắt ponytail cho auth/RLS/lương/kho/audit** (đã ghi trong skill) | "Ít code" không được cắt kiểm tra bảo mật |
| Firebase ↔ Supabase | **Supabase** | Trùng Auth/DB/Realtime; thêm Firebase = thêm bề mặt tấn công |
| ImgBB ↔ Cloudinary | **Cloudinary** (menu) + **Supabase Storage private** (ảnh nhân sự) | ImgBB công khai, không upload ký |
| `/review` của Agent Skills ↔ `/review` có sẵn Claude Code | Nếu dùng thì gọi `/agent-skills:review` | Tên lệnh trùng |

Cả Ponytail và UI UX Pro Max có script/hook chạy trên máy bạn: đọc nhanh `scripts/` trước khi cài vào repo công việc.

## 3. Cài bộ skill quán cà phê
```bash
mkdir -p .claude/skills && cp -r skills/cafe-erp-builder .claude/skills/
mkdir -p docs supabase/migrations supabase/tests
cp .claude/skills/cafe-erp-builder/templates/PROGRESS.md docs/PROGRESS.md
cp .claude/skills/cafe-erp-builder/templates/CLAUDE.md ./CLAUDE.md
cp .claude/skills/cafe-erp-builder/templates/0001_foundation.sql supabase/migrations/
cp .claude/skills/cafe-erp-builder/templates/tests/rls_foundation.sql supabase/tests/
```
Mở Claude Code và gõ: `Dùng skill cafe-erp-builder, bắt đầu từ docs/PROGRESS.md`.

## 4. Cách làm việc để tiết kiệm token
Mỗi phiên: Claude chỉ đọc `docs/PROGRESS.md` → làm đúng "Task kế tiếp" → test → cập nhật tiến độ → commit. Phiên sau tiếp tục từ file đó, không đọc lại dự án. Muốn xem trạng thái: mở `docs/PROGRESS.md`.

## 5. Việc bạn phải tự làm (Claude không làm thay được)
- Thuê VPS tại VN, trỏ tên miền, bật Cloudflare, tạo tài khoản Cloudinary/Supabase.
- Nhờ kế toán xác nhận tham số lương/thuế/BHXH và chọn nhà cung cấp hóa đơn điện tử; nhờ luật sư xem văn bản đồng ý dữ liệu cá nhân.
- Không dán khóa API/mật khẩu vào chat; đặt trong `.env` trên máy chủ.
