# Quy trình triển khai hoàn toàn bằng agent

Sổ tay là tài liệu tham khảo chỉ đọc. Hồ sơ, thiết kế và bằng chứng của dự án nằm trong repository này; không cập nhật ngược vào sổ tay.

## Phạm vi tự chủ

Yêu cầu của chủ dự án cho phép agent phân tích, chọn giải pháp kỹ thuật, lập trình, review, kiểm thử và chuẩn bị bản chạy. Agent không tự nhận nghiệm thu thay người dùng. Không tự đổi audience, chi tiền, xóa dữ liệu thật hay ghi đè nhánh chính. Thay đổi được chuẩn bị trên nhánh `feat/agent-training-mvp`.

## Chu trình

1. Điều phối xác minh repo và chốt tiêu chí cùng hợp đồng dưới đây.
2. Ba agent thực hiện luật, giao diện, engine trong các file riêng. Mỗi agent báo kết quả, kiểm thử và khoảng trống.
3. Điều phối review chéo hợp đồng, tích hợp, chạy test và build, thử luồng thực tế trên trình duyệt nếu môi trường hỗ trợ.
4. Lỗi phát hiện được sửa và chạy lại kiểm tra liên quan. Chỉ bàn giao tính năng có bằng chứng; ghi rõ mọi phần chưa đạt.
5. Bàn giao bản chạy, mã nguồn và cách chạy lại. Người dùng có thể yêu cầu vòng cải tiến tiếp theo bằng hành vi cụ thể.

Không cần chủ dự án đóng vai trò phân việc, viết code hay chạy test. Các bước cần tài khoản/quyền thật chỉ yêu cầu người dùng khi môi trường chưa được cấp quyền.

## Mốc kiểm soát

- 0–10 phút dự kiến: chốt hợp đồng và quyết định engine khả thi. Nếu binary/WASM không chạy được, ghi nhận lý do và giới hạn của phương án thay thế.
- 10–40 phút dự kiến: triển khai các phần độc lập.
- 40–50 phút dự kiến: tích hợp và review.
- 50–60 phút dự kiến: kiểm thử và bàn giao. Đây là ngân sách mục tiêu, không phải cam kết bỏ qua kiểm thử khi hết giờ.

## Hợp đồng dùng chung

- ES modules; giao diện tiếng Việt; ứng dụng chạy trong trình duyệt, không cần tài khoản hay backend.
- FEN: quân Đỏ chữ hoa `KABNRCP`, Đen chữ thường; hàng Đen trước; lượt `w` là Đỏ, `b` là Đen.
- Board nội bộ: `board[rank * 9 + file]`; cột a–i trái sang phải từ phía Đỏ; hàng 0–9 từ Đỏ lên Đen. Turn nội bộ `r | b`.
- UCCI: `h2e2`. Thư viện `src/rules.js` là nguồn luật duy nhất cho ứng dụng và engine dự phòng. Fairy-Stockfish có luật nội bộ để tìm kiếm; adapter giới hạn nước gốc bằng danh sách hợp lệ của ứng dụng và kiểm tra lại kết quả, không coi engine là nguồn phán quyết thứ hai.
- `search({fen, moves, timeMs, requestId})` nhận FEN gốc và toàn bộ lịch sử sau thế đó; không gửi FEN hiện tại cùng lịch sử đã áp dụng.
- Trả `{bestmove, pv, score, requestId}`; `stop()` hủy công việc. Request ID tăng dần khi tạo search hoặc thay đổi ngữ cảnh. Giao diện bỏ kết quả cũ và kiểm tra nước trả về bằng thư viện luật.
- Bên người chơi độc lập với bên đến lượt. Bot cầm bên còn lại.
- Không có nước hợp lệ là thua, kể cả không bị chiếu.
- MVP có đi lại, trở về thế ban đầu và lịch sử nội bộ. Gợi ý/PV trên giao diện thuộc giai đoạn sau.
- FEN nội bộ bắt buộc; UI nhập/xuất là bổ sung.

## Tiêu chí nghiệm thu

| Hành vi | Bằng chứng yêu cầu |
| --- | --- |
| Luật từng quân, cản Mã/Tượng, ngòi Pháo, cung/sông | Unit test |
| Không được tự chiếu, lộ mặt Tướng | Unit test |
| Hết nước hợp lệ là thua | Unit test |
| Xếp thế: giới hạn quân, Tốt, vị trí và chiếu | Unit test và giao diện báo lỗi |
| FEN/UCCI và lịch sử không áp dụng trùng | Unit test engine |
| Chơi cả hai bên, bot đi đúng lượt | Tích hợp giao diện |
| Đi lại/reset/ván mới trong lúc bot tính | Test hủy và kiểm tra request ID |
| Lỗi engine có thể phục hồi | Thông báo rõ trên giao diện |
| Bản sản xuất có thể dựng lại | `npm ci`, `npm test`, `npm run build` |

## Điều kiện chưa được tuyên bố đạt

Không gán Elo, không gọi kết quả tìm kiếm là “buộc thắng”, không tuyên bố engine mạnh nếu chỉ có engine dự phòng. Luật xử lý lặp nước/đuổi quân thi đấu phải được ghi riêng nếu chưa triển khai. Giấy phép engine, NNUE và khả năng chạy thực tế phải được xác minh trước khi đóng gói binary của bên thứ ba.
