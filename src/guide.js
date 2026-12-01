// User-facing guide copy. Every line must describe a feature that exists in this build.
export const TOUR_STEPS = [
  { target: '[data-tour="modes"]', title: 'Chọn cách luyện',
    body: '“Đấu với máy” bắt đầu từ thế khai cuộc. “Luyện theo thế” cho bạn tự xếp quân hoặc nạp FEN rồi đánh tiếp với máy.' },
  { target: '[data-tour="setup"]', title: 'Chọn bên và thời gian máy tính',
    body: 'Bạn cầm Đỏ hoặc Đen, máy cầm bên còn lại. Cho máy nhiều thời gian hơn mỗi nước thì máy chơi chắc hơn.' },
  { target: '[data-tour="board"]', title: 'Chọn quân, rồi chọn điểm đến',
    body: 'Bấm một quân của bạn để hiện khung vuông bo góc: chấm tròn là ô đi được, vòng đỏ nét đứt là quân ăn được. Nước vừa đi hiện hình thoi nhỏ ở ô đi và khung góc ở ô đến; bị chiếu có khung thoi đỏ quanh Tướng kèm dòng thông báo.' },
  { target: '[data-tour="fen"]', title: 'Xếp thế và lưu thế',
    body: 'Ở “Luyện theo thế”, chọn quân trên bảng rồi bấm giao điểm để đặt. Bấm “Nhập / xuất thế FEN” để mở hộp thoại, sao chép thế hiện tại hoặc dán một thế có sẵn.' },
  { target: '[data-tour="actions"]', title: 'Đi lại và về thế đầu',
    body: '“Đi lại” lùi về lượt gần nhất của bạn để thử phương án khác. “Về thế đầu” trở lại thế bắt đầu buổi luyện, “Ván mới” về khai cuộc.' },
  { target: '[data-tour="sound"]', title: 'Âm thanh và hướng dẫn',
    body: 'Bật/tắt tiếng và chỉnh âm lượng ở nút loa. Cần xem lại, bấm “Hướng dẫn” bất cứ lúc nào.' },
];

export const QUICK_GUIDE = [
  ['Chơi với máy', 'Chọn bên mình cầm và thời gian máy tính mỗi nước ở “Đấu với máy”. Nếu bạn cầm Đen, máy đi trước; bấm “Ván mới” bất cứ lúc nào để đánh lại từ đầu.'],
  ['Luyện theo thế', 'Chọn “Luyện theo thế”, đặt hoặc xóa quân, chọn bên đi trước và bên bạn cầm, rồi bấm “Bắt đầu luyện thế”. Thế sai luật sẽ được báo lỗi cụ thể.'],
  ['Đi lại, về thế đầu', '“Đi lại” lùi về lượt gần nhất của bạn, kể cả khi máy đang tính. “Về thế đầu” trở lại thế bắt đầu buổi luyện, “Lật bàn” đổi góc nhìn.'],
  ['Nhập / xuất FEN', 'Mở mục “Nhập / xuất thế FEN” để sao chép thế hiện tại, hoặc dán FEN rồi bấm “Nạp vào bàn xếp thế”. Có prompt mẫu để nhờ GPT tạo thế theo yêu cầu hoặc soạn giáo trình. Sửa prompt, sao chép sang GPT, rồi dán riêng chuỗi FEN nhận được vào ô FEN.'],
  ['Âm thanh', 'Nút loa ở góc trên: bật/tắt tiếng, chỉnh âm lượng. Tùy chọn được lưu trên trình duyệt này.'],
  ['Ký hiệu trên bàn cờ', 'Khung vuông bo góc: quân đang chọn. Chấm tròn: ô đi được. Vòng đỏ nét đứt: quân ăn được. Hình thoi nhỏ ở ô đi, khung góc ở ô đến: nước vừa đi. Khung thoi đỏ quanh Tướng kèm dòng thông báo: đang bị chiếu. Tọa độ a–i, 0–9 tính từ phía Đỏ.'],
  ['Luật cần biết', 'Hết nước hợp lệ là thua, kể cả khi không bị chiếu. Bản này chưa phân xử lặp nước, chiếu dai hay đuổi dai.'],
];

const FEN_REQUIREMENTS = `Yêu cầu FEN cờ tướng (Xiangqi), không phải cờ vua:
- Bàn 9 cột × 10 hàng; ghi từ hàng phía Đen xuống hàng phía Đỏ, mỗi hàng từ trái sang phải khi nhìn từ phía Đỏ. Ngăn 10 hàng bằng dấu /; tổng số ô mỗi hàng là 9.
- Quân Đỏ viết hoa, Đen viết thường: K/k = Tướng, A/a = Sĩ, B/b = Tượng, N/n = Mã, R/r = Xe, C/c = Pháo, P/p = Tốt. Số 1–9 biểu thị các ô trống liên tiếp.
- Dùng đủ 6 trường: <bàn cờ> w - - 0 1 nếu Đỏ đi trước, hoặc <bàn cờ> b - - 0 1 nếu Đen đi trước.
- Mỗi bên có đúng một Tướng trong cung, không để hai Tướng đối mặt; Sĩ/Tượng ở ô hợp lệ, Tượng không qua sông, số quân không vượt bộ quân ban đầu. Bên chưa đến lượt không được đang bị chiếu.
- Mỗi FEN đặt riêng trong một khối mã chỉ chứa một dòng FEN, không kèm nhãn hay lời giải trong khối mã. Ngoài khối mã, nêu bên đi trước, mục tiêu và gợi ý; tách lời giải để tôi có thể tự luyện trước.
- Tự rà soát tính hợp lệ và nước giải. Nếu chưa kiểm chứng bằng engine, nói rõ điều đó; không khẳng định đã kiểm chứng. Nếu tôi gửi lỗi từ ứng dụng, hãy sửa FEN và giải thích lỗi.`;

export const FEN_PROMPTS = {
  position: {
    label: 'Tạo thế theo yêu cầu',
    text: `Bạn là huấn luyện viên cờ tướng. Hãy đề xuất 1 thế cờ để tôi nhập vào ứng dụng QFA Chess và luyện với máy.

Trình độ của tôi: [mới học / cơ bản / trung cấp].
Chủ đề muốn luyện: [ví dụ: phối hợp Xe–Pháo, gỡ chiếu, tàn cuộc Xe–Tốt].
Tôi cầm bên: [Đỏ / Đen]. Bên đi trước: [Đỏ / Đen].
Mục tiêu và độ khó: [ví dụ: tìm nước chiếu thắng trong 2–3 lượt].
Yêu cầu khác: [điền nếu có].

${FEN_REQUIREMENTS}`,
  },
  curriculum: {
    label: 'Luyện theo giáo trình GPT',
    text: `Bạn là huấn luyện viên cờ tướng. Hãy xây dựng giáo trình cá nhân gồm 5 buổi từ dễ đến khó để tôi luyện trên QFA Chess bằng cách nhập FEN rồi đánh tiếp với máy.

Trình độ hiện tại: [mới học / cơ bản / trung cấp].
Mục tiêu: [ví dụ: nắm chiến thuật Pháo và cải thiện tàn cuộc].
Thời gian mỗi buổi: [20 phút]. Tôi muốn cầm bên: [Đỏ / Đen / luân phiên].
Giáo trình hoặc tài liệu muốn theo: [dán nội dung / tên bài học, hoặc để GPT tự soạn]. Nếu thiếu nội dung tài liệu, hãy hỏi tôi; không tự nhận thế cờ là trích nguyên bản từ sách.

Trước tiên nêu lộ trình 5 buổi. Sau đó chỉ đưa bài tập của buổi 1 với 1–2 thế FEN, tên bài, kỹ năng, bên đi trước, nhiệm vụ và tiêu chí hoàn thành. Khi tôi gửi kết quả hoặc lịch sử nước đi UCCI, hãy nhận xét rồi điều chỉnh buổi tiếp theo. Tách gợi ý và lời giải khỏi đề bài.

${FEN_REQUIREMENTS}`,
  },
};
