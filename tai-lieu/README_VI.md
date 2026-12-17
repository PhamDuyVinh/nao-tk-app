# Não TK · Personal AI Brain 1.0

## Cài đặt (khoảng 10 phút, không cài phần mềm)
1. **Repo mã nguồn**: tạo repo **Public**, ví dụ `nao-tk-app`. Giải nén, vào *Add file → Upload files*, kéo toàn bộ **nội dung bên trong** thư mục (giữ nguyên thư mục con), rồi Commit.
2. Repo đó → *Settings → Pages* → Source: *Deploy from a branch* → `main`, `/ (root)` → Save. Vài phút sau mở `https://TÊN.github.io/nao-tk-app/`.
3. **Repo dữ liệu**: dùng repo Não TK cũ nếu nó đang **Private**, hoặc tạo repo Private mới có tích *Add a README*. Ứng dụng chỉ ghi `data/brain.json` và `data/KNOWLEDGE.md`. Nếu repo cũ đã có hai file trùng tên này thì đổi tên file cũ trước.
4. **Token**: *GitHub → Settings → Developer settings → Fine-grained tokens → Generate*. Repository access: *Only select repositories* → chỉ repo dữ liệu. Permissions: *Contents: Read and write*. Đặt hạn 90 ngày.
5. Mở web → *Cài đặt* → nhập tài khoản, repo, nhánh, token → *Lưu cấu hình* → *Đồng bộ*. Làm lại bước này trên Android.

**Không dán token vào chat, ghi chú hay file trong repo.**

## Dùng hằng ngày
- Bấm **Đồng bộ** trước khi bắt đầu và sau khi sửa (không tự động).
- Liên kết: chọn trong ô *Liên kết tới*. Liên kết ngược hiện tự động.
- Cho AI đọc tri thức: mở `data/KNOWLEDGE.md` rồi chép vào AI, hoặc nối repo với AI có hỗ trợ.

## Chuyển dữ liệu cũ
*Cài đặt → Nhập / gộp* → chọn `MASTER_MEMORY.md` hoặc file JSON. Mỗi tiêu đề `#`/`##` thành một ghi chú; `#thẻ` và `[[Tiêu đề]]` được nhận. Bản trùng hệt bị bỏ qua. Ứng dụng **không tự cập nhật** `MASTER_MEMORY.md`.

## Sao lưu và khôi phục
- *Xuất sao lưu JSON* mỗi tuần (Tổng quan sẽ nhắc).
- *Khôi phục (ghi đè)* thay toàn bộ dữ liệu, và tự tải bản hiện trạng về trước.
- Lỡ tay: repo dữ liệu → `data/brain.json` → *History* → tải bản cũ → Khôi phục.
- Xóa dữ liệu trình duyệt sẽ mất phần **chưa đồng bộ**.
- Xóa mục trong ứng dụng không xóa khỏi lịch sử Git.

## Nâng cấp
Ghi đè file mã nguồn trong repo công khai. Dữ liệu không bị ảnh hưởng.

## Giới hạn
Không chạy khi mất mạng lúc tải trang; chưa mã hóa; chưa tìm ngữ nghĩa; không tự cập nhật thông tin AI; bộ nhớ trình duyệt chỉ khoảng vài MB; thời gian xung đột dựa trên đồng hồ máy.
