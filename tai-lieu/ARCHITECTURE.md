# Kiến trúc (v1.0)

## Luồng dữ liệu
```mermaid
flowchart LR
  PAGES["Repo CÔNG KHAI: mã nguồn<br/>(GitHub Pages)"] --> PC["Chrome Windows<br/>localStorage"]
  PAGES --> AND["Chrome Android<br/>localStorage"]
  PC <-->|"REST API + token"| DATA["Repo RIÊNG TƯ<br/>data/brain.json<br/>data/KNOWLEDGE.md"]
  AND <-->|"REST API + token"| DATA
  PC --> BK["File sao lưu .json"]
  DATA -.đọc.-> AI["Claude / ChatGPT"]
```

## Một lần đồng bộ
1. Kiểm tra repo dữ liệu là riêng tư (công khai thì dừng) và nhánh tồn tại.
2. Đọc `data/brain.json` (trên 1 MB thì đọc qua Git blob).
3. Gộp 3 chiều: bản máy, bản GitHub, dấu vân tay lần đồng bộ trước. Hai bên cùng sửa một mục: giữ cả hai, bản cũ hơn mang nhãn `[Bản xung đột]`.
4. Chặn nếu dữ liệu chứa chuỗi giống token/key.
5. Ghi kèm `sha`; nếu máy khác vừa ghi (409) thì gộp lại, tối đa 3 lần.
6. Sinh `data/KNOWLEDGE.md`.

## Cấu trúc thư mục repo mã nguồn
```
index.html
css/style.css
js/core.js     logic: kiểm tra dữ liệu, gộp, trùng lặp, tìm kiếm, import/export
js/github.js   đồng bộ GitHub
js/app.js      giao diện
data/seed.json dữ liệu mẫu
tests/         kiểm thử
tai-lieu/      7 tài liệu
```

## Lược đồ
`{schema:"nao-brain", schemaVersion:1, ai[], knowledge[], deleted{id:thời điểm}, log[]}`
- knowledge: id, title, content, source, tags[], related_ids[], createdAt, updatedAt
- ai: id, name, provider, website, pricing, features, strengths, weaknesses, limits, api, status, source, verifiedAt, createdAt, updatedAt

## Module
| Module | Đầu vào → đầu ra | Giới hạn |
|---|---|---|
| 01 Core | thao tác → trạng thái, nhật ký (300 dòng) | chưa có cấu hình nâng cao |
| 02 Registry | thông tin AI → danh bạ, so sánh | nhập tay, không tự cập nhật |
| 03 Memory | ghi chú/file → tìm kiếm, liên kết, cảnh báo trùng | tìm theo từ khóa, chưa tìm ngữ nghĩa |
| 10 Security | thao tác → xác nhận, xuất/nhập, khôi phục | chưa mã hóa dữ liệu |

## Bảo mật
- CSP chỉ cho tải mã cùng nguồn và gọi `api.github.com`; không dùng `innerHTML`.
- Token chỉ ở trình duyệt, không nằm trong dữ liệu hay file xuất.
- Mọi trang trên cùng `tên.github.io` dùng chung localStorage: **không đặt trang lạ (chạy mã bên thứ ba) trên cùng tài khoản**, vì có thể đọc được token.
- Trình quét token/key chỉ nhận một số mẫu phổ biến, không phát hiện được mật khẩu thường.
