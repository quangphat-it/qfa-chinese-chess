# Hợp đồng tích hợp giao diện, hiệu ứng, âm thanh, tour

Nhánh tích hợp: `feat/ui-motion-audio-tour` (nền `7c25686`). Claude điều phối và sở hữu file dùng chung; mỗi bên triển khai chỉ sửa file trong phạm vi được giao, đề xuất thay đổi ở điểm tích hợp bằng ghi chú bàn giao.

## Nguồn sự thật

- Trạng thái ván nằm trong `src/app.js` (`state`, `history`, `initialFen`, `player`, `requestId`, `thinking`). `render()` dựng lại `#app` từ trạng thái mỗi lần thay đổi.
- Sự kiện đã xác nhận duy nhất: `commitMove(move)` → `describeMove(before, move, after)` (`src/game-events.js`) → `feedback(event)`. `event = { move, from, to, piece, captured, check, result, checkedKing }`. Không có nơi nào khác phát âm thanh hoặc khởi tạo hiệu ứng nước đi.
- Đi lại, về thế đầu, ván mới, vào xếp thế, nạp FEN, đổi bên gọi `resetFeedback()` = `motion.clear()` + `sound.stopAll()`.

## Motion (`src/motion.js`)

- `motion.play(kind, data)` ghi hiệu ứng kèm thời điểm bắt đầu; `motion.apply(root)` chạy sau mỗi `render()`, hủy animation của lần render trước rồi áp lại theo thời gian đã trôi. Hiệu ứng hết hạn tự bị loại.
- Loại: `select {square}`, `targets`, `move {from,to,captured?:{text,red}}`, `check {king,delay}`, `result {delay}`.
- `motion.clear()` khi đổi ngữ cảnh, lật bàn hoặc đổi chiều rộng cửa sổ; `motion.drop(...kinds)` khi bỏ chọn. Animation không có callback ghi trạng thái; chỉ dọn phần tử trang trí (ghost).
- Chỉ animate `transform`/`opacity`. Đường cong `--ease-out` = `cubic-bezier(.23,1,.32,1)`; thời lượng: chọn 120 ms, điểm đến 140 ms, trượt 150–280 ms theo khoảng cách, ăn quân 220 ms, chiếu 2 × 520 ms, kết quả 2,4 s. `prefers-reduced-motion`: bỏ di chuyển, giữ mờ dần.
- DOM hiệu ứng dựa vào: `[data-square="i"]`, `.piece` trong ô, `.marker`, `.result-banner`, lớp tạm `.moving`, phần tử tạm `.piece.ghost`, `.check-ring`. Đổi markup phải giữ các hook này.

## Âm thanh (`src/audio.js`)

- Tự tổng hợp bằng Web Audio, không có asset. `AudioContext` chỉ tạo trong `sound.unlock()` gọi từ `pointerdown`/`keydown`.
- `soundFor(event, player)` chọn đúng một cue theo ưu tiên: kết thúc (`win`/`lose`) > `check` > `capture` > `move`. Cue chiếu/kết thúc mở đầu bằng tiếng đặt quân.
- Phát trễ `0,8 × thời lượng trượt` theo đồng hồ audio để khớp lúc quân chạm bàn; `stopAll()` hủy cả cue đã lên lịch.
- Tối đa 4 voice; bus SFX (âm lượng bình phương) → limiter. Tùy chọn `{muted, volume}` lưu ở `qfa.audio:v1` qua `src/storage.js` (localStorage hỏng → bộ nhớ phiên).

## Tour và hộp thoại (`src/tour.js`, `src/overlays.js`, `src/guide.js`)

- DOM overlay nằm ngoài `#app`. Mục tiêu tìm lại theo selector mỗi lần định vị: `[data-tour="modes|setup|board|fen|actions|sound"]` (app.js phải giữ các thuộc tính này).
- `onOpen` → `lock('tour')`: hủy tìm kiếm (tăng `requestId`, bỏ kết quả cũ), `#app` được đặt `inert`, mở bảng thiết lập (mobile) và nhớ trạng thái cũ. `onClose` → khôi phục bảng, `unlock('tour')` → `render()` rồi `requestBot()` đúng một lần nếu đến lượt máy và ván chưa kết thúc.
- Hộp thoại hướng dẫn dùng `lock('help')`; chuyển sang tour giữ khóa liên tục nên bot không khởi động giữa chừng.
- Hộp thoại FEN dùng native `dialog.showModal()` bên ngoài `#app`, giữ nội dung cuộn và vùng nhập qua render. Chỉ xem/sao chép FEN không hủy tìm kiếm của bot; bản nháp và con trỏ được giữ khi bot trả nước. Nạp FEN thành công vẫn hủy tìm kiếm theo controller, chuyển sang xếp thế và đóng hộp thoại. Đóng/Escape/bấm nền ngoài trả focus về `#fen-toggle`.
- Lưu `qfa.tour:v1` = `completed` | `skipped`; chỉ tự hiện lời chào khi chưa có giá trị (bao gồm bộ nhớ phiên khi localStorage bị chặn).

## Design tokens

Toàn bộ trong `:root` của `src/style.css` (màu, khoảng cách 4 px, bo góc, bóng, chữ, motion). File khác chỉ dùng `var(--…)`, không thêm màu cứng. `src/overlays.css` dùng chung token và keyframes của `style.css`.

## Phân quyền file

| Bên | File được sửa | Không được sửa |
| --- | --- | --- |
| Claude (điều phối) | `src/app.js` (controller), `src/audio.js`, `src/storage.js`, `src/game-events.js`, `index.html`, `tests/app.test.js`, `tests/feedback.test.js`, `scripts/`, `docs/`, `package*.json` | — |
| Codex — bàn cờ, quân, responsive, motion | `src/style.css`, `src/motion.js`, trong `src/app.js` chỉ các hàm `boardSvg`, `squaresHtml`, `resultBanner`, `playerLine`, `boardActions`; `tests/motion.test.js` | controller, audio, tour, overlay, dependency |
| Antigravity — tour, hướng dẫn | `src/tour.js`, `src/guide.js`, `src/overlays.js`, `src/overlays.css`, `tests/tour.test.js` | `src/app.js`, `src/style.css`, dependency |

Không bên nào thêm dependency hay sửa lockfile. Mỗi bên làm trong worktree/nhánh riêng; Claude tích hợp tuần tự.

## Tiến độ

- 2026-11-30: Claude dựng nền (module, tokens, bố cục mới), test 79/79, build đạt, acceptance cập nhật để bỏ qua tour lần đầu. Giao Codex (bàn cờ/motion) và Antigravity (tour).
- Codex (`codex exec` 0.172, sandbox workspace-write, worktree `wt-codex`): bàn cờ/quân/motion, tự kiểm 85/85 + ảnh Chrome. Sandbox không cho ghi index của worktree nên Claude commit hộ (trailer Codex). Trong sandbox không tải được Google Fonts.
- Antigravity (`agy -p`, worktree `wt-agy`): chế độ headless từ chối mọi lệnh terminal (không có `--mode auto` cho tài khoản này; allow-rule qua `--settings` không khớp; agent thử vượt sandbox và bị monitor của nó chặn). Không cấp `--dangerously-skip-permissions`. Phần tour được lưu thành commit WIP chưa kiểm chứng, sau đó giao vai trò chỉ-đọc.
- Review chéo: Codex review + sửa tour của Antigravity (4 lỗi, 103/103 test, kiểm Playwright). Antigravity review bàn cờ/motion của Codex (3 lỗi CSS, Claude xác nhận lỗi bóng quân bằng computed style) và cập nhật mô tả ký hiệu trong `guide.js`. Codex sửa 3 lỗi CSS.
