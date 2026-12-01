# Giao diện, hiệu ứng, âm thanh và hướng dẫn

Hướng thiết kế: phòng luyện cờ hiện đại — nền mực xanh dưới ánh đèn ấm, bàn gỗ phong sáng trong khung gỗ óc chó, quân ngà nổi vừa phải. Bàn cờ là trung tâm; mọi hàng điều khiển trong cột bàn cờ cùng chiều rộng với bàn. Hợp đồng kỹ thuật giữa các phần: [UI_CONTRACT.md](UI_CONTRACT.md).

## Design tokens (`src/style.css`, `:root`)

| Nhóm | Token | Ghi chú |
| --- | --- | --- |
| Bề mặt | `--color-bg`, `--color-bg-lamp`, `--color-surface`, `--color-surface-raised`, `--color-surface-sunken`, `--color-surface-hover`, `--color-border`, `--color-border-strong` | Nền tối thiết kế riêng, không đảo từ nền sáng |
| Chữ | `--color-text`, `--color-text-muted`, `--color-text-subtle` | Tương phản ≥ 4,5:1 trên bề mặt |
| Nhấn | `--color-accent` (ngọc: hành động, chọn), `--color-danger` (son: chiếu, lỗi), `--color-brass` (đồng: nước vừa đi), `--color-focus` | Màu nhấn dùng tiết kiệm |
| Vật liệu bàn/quân | `--color-wood*`, `--color-frame*`, `--color-board-ink`, `--color-piece-*`, `--color-mark-*` | |
| Khoảng cách | `--space-1` … `--space-10` (lưới 4 px) | |
| Bo góc, bóng | `--radius-sm/md/lg/full`, `--shadow-1/2/overlay/board/piece/piece-lift` | Bóng luôn có độ lệch và độ nhòe |
| Chữ | `--font-ui` (Be Vietnam Pro, hỗ trợ tiếng Việt), `--font-piece` (Noto Serif SC, chỉ tải 19 ký tự cần dùng; dự phòng Songti SC / STSong / SimSun / Noto Serif CJK SC), `--font-code` (chỉ ô FEN), `--text-xs` … `--text-xl` | Số liệu dùng `tabular-nums` |
| Chuyển động | `--ease-out` `cubic-bezier(.23,1,.32,1)`, `--ease-in-out`, `--duration-press` 140 ms, `--duration-fast` 160 ms, `--duration-base` 220 ms, `--duration-overlay` 260 ms | Giá trị JS tương ứng ở `src/motion.js` |

`src/overlays.css` (bảng âm thanh, hộp thoại hướng dẫn, tour) chỉ dùng token của `style.css`.

## Ký hiệu trên bàn cờ

Phân biệt bằng hình dạng, không chỉ bằng màu: quân đang chọn có khung vuông bo góc; ô đi được là chấm tròn đặc; quân ăn được có vòng đỏ nét đứt; nước vừa đi có khung góc ở điểm đến và hình thoi nhỏ ở điểm đi; Tướng bị chiếu có khung thoi đỏ, kèm dòng trạng thái. Đỏ có một vòng viền, Đen hai vòng.

## Hiệu ứng (`src/motion.js`)

Trạng thái ván là nguồn sự thật; `render()` dựng lại bàn cờ từ trạng thái, hiệu ứng chỉ trang trí lên vị trí cuối. Mỗi hiệu ứng lưu thời điểm bắt đầu và được áp lại theo thời gian đã trôi sau mỗi lần render, nên một lần render giữa chừng (ví dụ "máy đang tính") không làm giật. Đi lại, về thế đầu, ván mới, xếp thế, nạp FEN, đổi bên, lật bàn và đổi chiều rộng cửa sổ hủy hiệu ứng; không callback nào ghi trạng thái ván.

| Sự kiện | Hiệu ứng | Thời lượng |
| --- | --- | --- |
| Chọn quân | quân nhấc nhẹ + khung chọn | 120 ms |
| Nước hợp lệ | điểm đến hiện dần | 140 ms |
| Đi quân | trượt từ ô cũ, giảm tốc | 150–280 ms theo quãng đường |
| Ăn quân | quân bị ăn lún xuống và mờ khi quân tấn công chạm bàn | 220 ms |
| Chiếu | hai nhịp quanh Tướng, sau đó khung tĩnh | 2 × 520 ms |
| Kết thúc ván | băng kết quả ngắn trên bàn, kết quả cố định ở dòng trạng thái | 2,4 s |
| Hộp thoại, tour, bảng âm thanh | hiện dần/nhích nhẹ | 160–260 ms |

`prefers-reduced-motion`: bỏ di chuyển, xoay và nhịp phóng to; giữ mờ dần và mọi trạng thái tĩnh.

## Âm thanh (`src/audio.js`)

Tự tổng hợp bằng Web Audio API, không có tệp âm thanh hay giấy phép bên ngoài. Tiếng đặt quân: tiếng gõ gỗ (nhiễu lọc dải + âm trầm ngắn). Ăn quân: gõ nặng hơn, có tiếng va thứ hai. Chiếu: tiếng đặt quân + hai nốt báo. Thắng/thua: tiếng đặt quân + chuỗi nốt đi lên/đi xuống.

- `AudioContext` chỉ tạo sau thao tác chuột/chạm/phím đầu tiên.
- Mỗi nước đã xác nhận phát đúng một cue: kết thúc > chiếu > ăn quân > đi quân. Render, chọn quân, đi lại, về thế đầu không phát lại; đổi ván dừng mọi cue đang phát hoặc đã lên lịch.
- Cue được lên lịch theo đồng hồ audio, khớp lúc quân chạm bàn.
- Tối đa 4 voice; bus SFX (âm lượng bình phương) → limiter; biến thiên ±5% cao độ, ±2 dB.
- Nút loa: bật/tắt, âm lượng, nghe thử; lưu `qfa.audio:v1`. Lỗi audio hoặc localStorage không ảnh hưởng ván cờ. Không có nhạc nền trong bản này.

## Hướng dẫn và tour (`src/tour.js`, `src/guide.js`, `src/overlays.js`)

- Lần đầu (chưa có `qfa.tour:v1`): lời chào với "Bắt đầu hướng dẫn" / "Bỏ qua". Tour 6 bước: chế độ, bên và thời gian máy, chọn và đi quân, xếp thế/FEN, đi lại/về thế đầu, âm thanh và hướng dẫn.
- Hoàn tất lưu `completed`, bỏ qua (nút hoặc Escape) lưu `skipped`. localStorage bị chặn: không lặp lại trong phiên, không cam kết qua lần tải lại.
- Khi tour hoặc hộp thoại hướng dẫn mở: bàn cờ khóa (`inert`), tìm kiếm của máy bị hủy và bỏ kết quả cũ; khi đóng, nếu đến lượt máy và ván chưa xong thì tính lại từ thế hiện tại đúng một lần. Tour không đổi thế, bên hay tùy chọn đã lưu; bảng thiết lập mobile được mở tạm và khôi phục.
- Nút "Hướng dẫn": hướng dẫn nhanh (chơi với máy, luyện thế, đi lại, FEN, âm thanh, ký hiệu, luật) và nút mở lại tour.

## Chạy và kiểm thử

Nút “Nhập / xuất thế FEN” mở hộp thoại giữa màn hình, rộng tối đa 760 px và có vùng nội dung cuộn riêng. Nút đóng luôn ở phần đầu; Escape, bấm nền ngoài hoặc nút đóng đều trả focus về nút mở. Tab/Shift+Tab giữ focus trong hộp thoại. Nạp FEN thành công đóng hộp thoại để hiện bàn xếp thế; nhập sai giữ hộp thoại và báo lỗi ngay tại ô FEN.

Trong hộp thoại FEN, mục “Nhờ GPT soạn bài luyện” có hai prompt: tạo thế theo yêu cầu và giáo trình 5 buổi. Người dùng chỉnh thông tin trong ngoặc vuông, sao chép sang GPT rồi nhập riêng dòng FEN trả về. Prompt ghi rõ quy ước Xiangqi của ứng dụng và yêu cầu phân biệt lời giải chưa được engine kiểm chứng. Bản chỉnh sửa của từng mẫu được giữ qua các lần render và đóng/mở hộp thoại trong phiên trang, không lưu sau tải lại. Nếu clipboard bị chặn, vùng prompt được chọn để sao chép thủ công. Không có kết nối GPT/API tự động.

```sh
npm ci && npm test && npm run build
npx vite preview --port 4173
npm i --no-save playwright@1   # hoặc dùng bản đã cài sẵn
node scripts/browser-acceptance.mjs http://localhost:4173/
```

## Nguồn skill và phụ thuộc

Không thêm dependency. Skill dùng làm nguyên tắc thiết kế (cài trong phạm vi project, ngoài repo, không hook):

| Skill | Nguồn | Commit | Giấy phép |
| --- | --- | --- | --- |
| impeccable | github.com/pbakaus/impeccable `plugin/skills/impeccable` | `89dd7ea` | Apache-2.0 |
| animate, choreograph, review-animations, animation-performance, mobile-native | github.com/emilkowalski/skills | `64eb3de` | MIT |
| audio-design | github.com/gamedev-skills/awesome-gamedev-agent-skills `skills/disciplines/audio-design` | `c6ca6c4` | Apache-2.0 |

Font tải từ Google Fonts (Be Vietnam Pro, Noto Serif SC; SIL Open Font License), như bản trước.
