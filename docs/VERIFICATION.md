# Kiểm chứng bản MVP

Ngày thực hiện: 2026-11-29 (Asia/Saigon).

## Đã chạy

- `npm test`: 31 kiểm thử đạt; bộ luật, engine JavaScript, client Worker và binary Fairy-Stockfish WASM thật.
- Perft từ thế chuẩn: 44 / 1.920 / 79.666 nước ở độ sâu 1 / 2 / 3.
- `npm run build`: dựng thành công, có chunk Worker riêng trong `dist/assets/`.
- Review tích hợp phát hiện và sửa lỗi Worker không được Vite đóng gói khi truyền URL qua factory gián tiếp.
- Kiểm thử controller qua DOM/engine giả lập chạy chính mã ứng dụng: đi lại khi bot đang tính, cầm Đen, lượt của thế độc lập bên chơi, nhập FEN sai/đúng khi đang tính và thử lại sau lỗi.
- Review lifecycle xác minh requestId tăng và worker bị terminate khi đổi bên, xếp thế, đi lại, ván mới hoặc trở về thế đầu.

## Khoảng trống và giới hạn

- `sites-preview start` bị lỗi `preview relay unavailable`; không thể dùng đường xem thử cục bộ của môi trường. Kiểm thử Node không thay thế kiểm chứng toàn bộ giao diện trên trình duyệt thật.
- Chưa kiểm thử trên thiết bị điện thoại thật hay đo thời gian tải/sức chơi trên nhiều thiết bị.
- Chưa có phân xử lặp thế/chiếu dai/đuổi dai và hòa theo luật thi đấu.
- Header `_headers` phụ thuộc nhà cung cấp host. Nếu trình duyệt không được cross-origin isolation, bot cơ bản được chọn và ghi tên rõ trên giao diện.

Không có thay đổi nào được ghi vào sổ tay tham khảo. Tài liệu dự án và quy trình agent chỉ được tạo trong repository này.
