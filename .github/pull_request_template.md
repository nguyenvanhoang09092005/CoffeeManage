## Mô tả thay đổi
<!-- Tóm tắt ngắn gọn mục đích và phạm vi thay đổi -->

## Loại thay đổi
- [ ] Tính năng mới (`feat`)
- [ ] Sửa lỗi (`fix`)
- [ ] Tối ưu hiệu năng (`perf`)
- [ ] Refactor / Dọn dẹp (`refactor` / `chore`)
- [ ] CI/CD hoặc tài liệu (`ci` / `docs`)

## Checklist kiểm tra trước khi merge
- [ ] `npm run lint` và `npm run typecheck` đều xanh (0 lỗi, 0 cảnh báo)
- [ ] `npm run test` và `npm run build` đều xanh
- [ ] `npm run check:secrets` và `npm run check:bundle` đều PASS
- [ ] Nếu thay đổi schema/migration: đã chạy `npm run test:db` và `npm run check:rls`
- [ ] Không commit `.env`, API key, token hay dữ liệu thật
- [ ] Đã cập nhật `docs/PROGRESS.md` / tài liệu liên quan (nếu cần)
