# Báo cáo kiểm thử 1.0.0 (2026-12-17)
## Đã chạy
- `node --test tests/core.test.js`: 10/10 đạt (trùng lặp, tìm không dấu, gộp, xung đột, xóa, khôi phục, Markdown/JSON, chặn URL và token).
- `python3 tests/e2e.py` (Chromium, khổ PC 1280px và điện thoại giả lập 390px, **GitHub API giả lập**): 21/21 đạt.

## Lỗi đã gặp và sửa khi kiểm thử
- CSP chặn favicon `data:`: đã thêm `img-src`.
- Một số lỗi nằm ở chính bài kiểm thử (không chờ giao diện, mốc thời gian trùng): đã sửa bài kiểm thử.

## Chưa kiểm thử (bạn cần thử)
- [ ] GitHub thật: token, đồng bộ, file trên 1 MB, mất mạng giữa chừng
- [ ] GitHub Pages sau khi triển khai
- [ ] Chrome trên điện thoại Android thật
- [ ] Nhập dữ liệu thật từ hệ cũ
