// User-facing guide copy. Every line must describe a feature that exists in this build.
export const TOUR_STEPS = [
  { target: '[data-tour="modes"]', title: 'Chọn cách luyện',
    body: '“Đấu với máy” bắt đầu từ thế khai cuộc. “Luyện theo thế” cho bạn tự xếp quân hoặc nạp FEN rồi đánh tiếp với máy.' },
  { target: '[data-tour="setup"]', title: 'Chọn bên và thời gian máy tính',
    body: 'Bạn cầm Đỏ hoặc Đen, máy cầm bên còn lại. Cho máy nhiều thời gian hơn mỗi nước thì máy chơi chắc hơn.' },
  { target: '[data-tour="board"]', title: 'Chọn quân, rồi chọn điểm đến',
    body: 'Bấm một quân của bạn để hiện khung vuông bo góc: chấm tròn là ô đi được, vòng đỏ nét đứt là quân ăn được. Nước vừa đi hiện hình thoi nhỏ ở ô đi và khung góc ở ô đến; bị chiếu có khung thoi đỏ quanh Tướng kèm dòng thông báo.' },
  { target: '[data-tour="fen"]', title: 'Xếp thế và lưu thế',
    body: 'Ở “Luyện theo thế”, chọn quân trên bảng rồi bấm giao điểm để đặt. Mở mục FEN để sao chép thế hiện tại hoặc dán một thế có sẵn.' },
  { target: '[data-tour="actions"]', title: 'Đi lại và về thế đầu',
    body: '“Đi lại” lùi về lượt gần nhất của bạn để thử phương án khác. “Về thế đầu” trở lại thế bắt đầu buổi luyện, “Ván mới” về khai cuộc.' },
  { target: '[data-tour="sound"]', title: 'Âm thanh và hướng dẫn',
    body: 'Bật/tắt tiếng và chỉnh âm lượng ở nút loa. Cần xem lại, bấm “Hướng dẫn” bất cứ lúc nào.' },
];

export const QUICK_GUIDE = [
  ['Chơi với máy', 'Chọn bên mình cầm và thời gian máy tính mỗi nước ở “Đấu với máy”. Nếu bạn cầm Đen, máy đi trước; bấm “Ván mới” bất cứ lúc nào để đánh lại từ đầu.'],
  ['Luyện theo thế', 'Chọn “Luyện theo thế”, đặt hoặc xóa quân, chọn bên đi trước và bên bạn cầm, rồi bấm “Bắt đầu luyện thế”. Thế sai luật sẽ được báo lỗi cụ thể.'],
  ['Đi lại, về thế đầu', '“Đi lại” lùi về lượt gần nhất của bạn, kể cả khi máy đang tính. “Về thế đầu” trở lại thế bắt đầu buổi luyện, “Lật bàn” đổi góc nhìn.'],
  ['Nhập / xuất FEN', 'Mở mục “Nhập / xuất thế FEN” để sao chép thế hiện tại, hoặc dán FEN rồi bấm “Nạp vào bàn xếp thế”.'],
  ['Âm thanh', 'Nút loa ở góc trên: bật/tắt tiếng, chỉnh âm lượng. Tùy chọn được lưu trên trình duyệt này.'],
  ['Ký hiệu trên bàn cờ', 'Khung vuông bo góc: quân đang chọn. Chấm tròn: ô đi được. Vòng đỏ nét đứt: quân ăn được. Hình thoi nhỏ ở ô đi, khung góc ở ô đến: nước vừa đi. Khung thoi đỏ quanh Tướng kèm dòng thông báo: đang bị chiếu. Tọa độ a–i, 0–9 tính từ phía Đỏ.'],
  ['Luật cần biết', 'Hết nước hợp lệ là thua, kể cả khi không bị chiếu. Bản này chưa phân xử lặp nước, chiếu dai hay đuổi dai.'],
];
