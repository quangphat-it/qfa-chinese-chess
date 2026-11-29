# QFA Chinese Chess

Ứng dụng web tiếng Việt luyện cờ tướng cá nhân. Chạy trực tiếp trong trình duyệt, bot không dùng LLM và không gán Elo.

## Chạy dự án

Yêu cầu Node.js 22 trở lên.

```sh
npm ci
npm test
npm run dev
```

Kiểm thử trình duyệt thật: xem lệnh trong [hồ sơ kiểm chứng](docs/VERIFICATION.md) (`scripts/browser-acceptance.mjs`).

Tạo bản dựng: `npm run build`; xem bản dựng: `npm run preview`. Các asset tĩnh nằm trong `dist/`; build cũng tạo `dist/server/index.js` bằng `.openai/serve-dist.mjs` để Sites phục vụ chúng qua Worker với COOP/COEP trên mọi phản hồi. Manifest Sites dùng chế độ Worker (không khai báo `static`). Nếu dùng static host khác, các header có trong `public/_headers` và cấu hình Vite; cần cấu hình tương đương nếu host không đọc `_headers`.

## Luồng sử dụng

- Chọn bên mình cầm và thời gian bot suy nghĩ, bắt đầu ván chuẩn.
- Chọn xếp thế, đặt hoặc xóa quân; chọn riêng bên đến lượt và bên mình cầm. Bắt đầu luyện khi thế hợp lệ.
- Đi lại để thử phương án khác; trở về thế ban đầu của buổi luyện; xem lịch sử nước đi UCCI.
- Nhập/xuất FEN để lưu và trao đổi thế.
- Hiệu ứng đi quân/ăn quân/chiếu, âm thanh tự tổng hợp (bật/tắt, âm lượng), tour giới thiệu lần đầu và nút “Hướng dẫn”. Xem [giao diện, hiệu ứng, âm thanh, tour](docs/UI_DESIGN.md).

Không có nước hợp lệ là thua kể cả không bị chiếu. Trình xếp thế kiểm tra số lượng quân, vị trí Tướng/Sĩ/Tượng/Tốt, lộ mặt Tướng và bên không đến lượt đang bị chiếu. Thế hợp lệ ở đây không đồng nghĩa đã chứng minh toàn bộ lịch sử dẫn đến thế đó là hợp lệ.

## Engine và giới hạn

Xem [hồ sơ engine](docs/ENGINE.md) để biết nguồn, giấy phép, cơ chế chọn engine và chi phí tải. Cùng thời gian tính, sức chơi có thể khác giữa điện thoại và máy tính. Không cam kết trình độ hoặc kết quả thắng.

MVP chưa phân xử lặp nước, chiếu dai/đuổi dai và các điều kiện hòa của luật thi đấu. Không dùng bản này làm trọng tài giải đấu. Gợi ý và phương án dự kiến trên giao diện thuộc giai đoạn tiếp theo.

## Kiến trúc và quy trình

- `src/rules.js`: luật di chuyển, kiểm tra chiếu, sinh nước hợp lệ, FEN, kết quả và kiểm tra thế.
- `src/engine-client.js`, `src/engine-worker.js`: tìm kiếm trong Worker, hủy tính toán và kiểm soát kết quả cũ.
- `src/app.js`, `src/style.css`: bàn cờ, luyện tập, lịch sử, xếp thế và design tokens.
- `src/motion.js`, `src/audio.js`, `src/game-events.js`: hiệu ứng và âm thanh theo sự kiện ván đã xác nhận.
- `src/tour.js`, `src/overlays.js`, `src/overlays.css`, `src/guide.js`: tour, hướng dẫn nhanh, bảng âm thanh. Hợp đồng tích hợp: [UI_CONTRACT.md](docs/UI_CONTRACT.md).
- `tests/`: kiểm thử chạy bằng Node; CI chạy test rồi build cho push và PR.
- [Quy trình agent và tiêu chí nghiệm thu](docs/AGENT_WORKFLOW.md).

Giấy phép mã dự án: [MIT](LICENSE). Các thành phần engine bên thứ ba giữ giấy phép riêng; phải tuân thủ nghĩa vụ tương ứng khi phân phối.
