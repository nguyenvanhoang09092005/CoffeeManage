# Quy tắc dự án (Claude đọc mỗi phiên — giữ ngắn)

- Bắt đầu phiên: đọc `docs/PROGRESS.md` rồi dùng skill `cafe-erp-builder`. Không quét lại repo; dùng `graphify-out/GRAPH_REPORT.md`.
- Chỉ làm "Task kế tiếp". Kết thúc: test → cập nhật PROGRESS.md → commit nhỏ.
- Quy trình: superpowers (plan → TDD → verify). Ponytail cho code thường; TẮT ponytail với auth/RLS/lương/kho/audit.
- Tiền = số nguyên VND. Không tin giá, quyền, giờ từ client. Mọi bảng public bật RLS và có test.
- Không commit `.env`, khóa API, dữ liệu thật. Không log dữ liệu cá nhân.
- Tham số luật lấy từ bảng `legal_params`; không tự nhớ số liệu luật.
