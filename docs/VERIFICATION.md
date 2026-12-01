# Kiểm chứng bản MVP

## Hộp thoại nhập/xuất FEN — 2026-12-01 (Asia/Saigon)

- Thay mục xổ xuống bằng native dialog giữa màn hình. Giữ nhập/xuất, hai prompt GPT, báo lỗi và bản nháp. Khi nạp hợp lệ, đóng dialog và hiện bàn xếp thế.
- Kiểm thử local: 106 test Node đạt, build đạt. Acceptance Chrome 30/30 đã hoàn tất trước lần Orca khởi động lại; log `../handoff/fen-dialog-acceptance.log` được kiểm tra khi tiếp tục.
- Chrome desktop 1440×900 và mobile 360×812: modal căn giữa, không tràn màn hình; Escape/nút đóng/nền ngoài, trả focus, Tab/Shift+Tab, giữ bản nháp và con trỏ khi bot render, đổi/sao chép prompt, sao chép FEN, lỗi FEN và nạp thành công đều đạt. Script `../e2e-tools/fen-dialog-check.mjs`; ảnh `../e2e-tools/shots/fen-dialog/` đã xem.
- Bot tiếp tục tính trong lúc xem FEN như trước; modal ngăn thao tác bàn cờ bằng native inert. Chưa kiểm chứng Safari/Firefox hay thiết bị thật trong vòng thay đổi này.

## Triển khai UI và prompt FEN — 2026-11-30 (Asia/Saigon)

- Chủ dự án đã merge PR #3; GitHub `main` = `9813cb0af4de8a0efbfe84a73a33e631f26de008`.
- Sites phiên bản 5 triển khai thành công tại https://qfa-chinese-chess-training.truong-phat-3797.chatgpt.site/; giữ quyền public. Nguồn Sites = `4d981285554a7a89aec70edbd0e6725505e29cde`, deployment `appgdep_6b0c721f015c819180c1516a4f9cc935`.
- Kho Sites có lịch sử riêng, được nối trong checkout `../deploy-ui-9813cb0` bằng merge giữ nguyên cây nội dung GitHub. Điều chỉnh đóng gói sau đó khôi phục Worker phục vụ asset và COOP/COEP; không sửa luật, engine hay giao diện.
- Lần triển khai static (phiên bản 4) không áp dụng `public/_headers`, khiến bot dùng JavaScript cơ bản. Đã thay bằng `.openai/serve-dist.mjs` từ nguồn Sites cũ, sửa dấu phân cách đường dẫn cho Windows. `npm run build` tạo Worker ESM; bỏ `static` khỏi manifest để Sites sử dụng Worker.
- Test 105/105 và build đạt. Kiểm tra Worker trong Node: trang, asset JS, WASM và worker con trả 200 với COOP/COEP; bytes WASM khớp bản build. HTTP trên host thật đã có cả hai header.
- Chrome trên host thật: prompt FEN desktop 1440×900 và mobile 360×812 đạt (đổi mẫu, bản nháp, clipboard thật/bị chặn, nhập FEN, không tràn ngang, không lỗi JavaScript). Script `../e2e-tools/fen-prompt-check.mjs`, ảnh `../e2e-tools/shots/fen-prompts-host/`.
- Acceptance Chrome trên phiên bản 5: **30/30 đạt**, `crossOriginIsolated=true`, nhãn Fairy-Stockfish WASM, bot trả nước, hủy tìm kiếm, tour, storage bị chặn, âm thanh, reduced motion và tệp giấy phép/nguồn đều đạt. Log ngoài repo: `../handoff/deploy-ui-wasm-chrome.log`. Không chạy lại Firefox/WebKit trong vòng triển khai này.

## Bổ sung prompt FEN cho GPT — 2026-11-30

- Hai mẫu chỉnh sửa được ngay trong phần FEN: tạo thế theo yêu cầu và giáo trình GPT. Sao chép prompt có phản hồi tại chỗ và chọn văn bản để sao chép thủ công khi clipboard không khả dụng. Bản nháp từng mẫu và nội dung FEN giữ nguyên khi đổi mẫu hoặc bot render lại bàn.
- `npm test`: 105/105; `npm run build`: đạt; `git diff --check`: đạt.
- Chrome/Playwright tại `http://127.0.0.1:5173/`, desktop 1440×900 và mobile 360×812: đổi mẫu, sửa bản nháp, clipboard thật, clipboard bị chặn, render lại, nhập FEN và bắt đầu luyện đạt; không tràn ngang, không có lỗi JavaScript. Đã xem ảnh mobile. Script và ảnh ngoài repo: `../e2e-tools/fen-prompt-check.mjs`, `../e2e-tools/shots/fen-prompts/`.
- Chưa kiểm chứng chất lượng FEN/lời giải do GPT tạo; tính năng cung cấp prompt, không tự gọi GPT.

## Vòng nâng cấp giao diện, hiệu ứng, âm thanh, tour — 2026-11-30 (Asia/Saigon)

Nhánh `feat/ui-motion-audio-tour`. Điều phối: Claude (Opus 5.5). Triển khai: Codex CLI (bàn cờ, quân, responsive, motion; sau đó review + sửa tour), Antigravity CLI (bản đầu của tour/hướng dẫn chưa kiểm chứng vì chế độ headless từ chối lệnh; sau đó review chỉ-đọc phần bàn cờ và cập nhật nội dung ký hiệu). Chi tiết phân quyền, trở ngại và review chéo: [UI_CONTRACT.md](UI_CONTRACT.md). Thiết kế: [UI_DESIGN.md](UI_DESIGN.md).

- Baseline trước khi sửa (`7c25686`): build đạt; `npm test` 42/70 trên checkout Windows CRLF do regex của harness, 70/70 sau khi harness chấp nhận `
`; acceptance Chrome 24/24.
- Bản tích hợp `944dcf0`: `npm test` 103/103 (thêm test sự kiện âm thanh, ưu tiên cue, storage bị chặn, voice limit, motion áp lại/hủy/reduced motion, vòng đời tour, khóa bot khi tour/hộp thoại mở, chuyển hộp thoại → tour). `npm run build` đạt.
- Acceptance (Playwright, `scripts/browser-acceptance.mjs`, thêm 6 kiểm tra tour/Escape/localStorage bị chặn/lưu tắt tiếng/reduced motion): Chrome WASM 30/30, Firefox WASM 30/30, Chrome fallback 29/29, WebKit fallback 29/29 (WebKit Playwright vẫn không chạy pthread dưới COEP trên localhost, như vòng trước).
- Ảnh trước/sau cùng kích thước 1440×900 và 375×812, các bước tour, video demo: lưu ngoài repo trong thư mục bàn giao của phiên.
- Lỗi phát hiện qua review chéo và đã sửa: bóng quân bị vô hiệu do token tham chiếu biến cục bộ (xác nhận bằng computed style); khung chiếu cắt qua mặt quân; nhãn ẩn trên mobile vẫn giữ bề rộng; thẻ tour che bàn cờ ở 360×640; bộ đếm bước sai khi mục tiêu bị ẩn giữa chừng; giá trị storage rỗng vẫn bật lời chào; mất focus khi phần tử mở bị ẩn.

Chưa kiểm chứng: thiết bị thật (cảm ứng, Safari iOS/macOS, hiệu năng máy yếu), âm thanh nghe thực tế (chỉ kiểm chứng logic phát và lỗi qua test; trình duyệt headless không phát ra loa), preview công khai (không có quy trình preview riêng; production chưa cập nhật theo yêu cầu).

## Vòng tiếp quản bằng Claude CLI — 2026-11-29 (Asia/Saigon)

Mô hình thực hiện: Claude điều phối, ba agent con chạy song song với file tách biệt (luật: `src/rules.js` + test; engine: `src/engine-*.js`, `public/engine/bridge.js`, tài liệu engine + test; giao diện: `src/app.js`, `src/style.css`, `index.html` + test), sau đó một agent review độc lập chỉ đọc. Điều phối viên tự chạy test, build và kiểm thử trình duyệt; mọi commit do điều phối viên tạo sau khi review diff.

Nguồn: gói ZIP bàn giao (tương ứng commit `f54b82c`, chưa từng có trên origin), nhập nguyên trạng ở commit đầu của nhánh `feat/cli-takeover-mvp` trên nền `3000ebd` (origin chỉ có LICENSE; LICENSE trong ZIP chỉ khác ký tự xuống dòng).

### Lệnh tái kiểm thử

```sh
npm ci
npm test                       # 70 kiểm thử Node
npm run build
npx vite preview --port 4173   # có COOP/COEP → Fairy-Stockfish WASM
python -m http.server 4174 -d dist   # không header → bot JavaScript cơ bản
npm i --no-save playwright@1   # không ghi vào package.json; dùng Chrome đã cài
node scripts/browser-acceptance.mjs http://localhost:4173/
node scripts/browser-acceptance.mjs http://localhost:4174/ --fallback
npx playwright install firefox webkit   # tùy chọn: chạy lại với BROWSER=firefox hoặc BROWSER=webkit
```

### Kết quả

- `npm ci` đạt; `npm test` 70/70 đạt (luật, engine gồm binary WASM thật trong Node, controller giao diện qua DOM giả lập); `npm run build` đạt.
- Perft khai cuộc 44 / 1.920 / 79.666 (độ sâu 1/2/3) đạt.
- Trình duyệt thật (Playwright): Chrome và Firefox đạt 24/24 trên host có cô lập (WASM) và 23/23 trên host không header (fallback); WebKit đạt 23/23 trên fallback. Bao gồm: nhãn engine theo isolation; bot đáp nước; bốn tổ hợp người chơi Đỏ/Đen × lượt đầu Đỏ/Đen trong luyện thế; cầm Đen ở ván chuẩn; đi lại / về thế đầu / ván mới / vào xếp thế / đổi bên khi bot đang tính (không áp dụng kết quả cũ, không treo lượt); FEN sai giữ chuỗi và không ngắt bot, chuỗi đang gõ không mất khi bot đi, FEN đúng hủy lượt cũ; chiếu hết và hết nước không bị chiếu hiển thị bên thắng và lý do, đi lại khôi phục ván; chặn `stockfish.wasm` → thông báo tiếng Việt, "Thử lại" dùng bot cơ bản; màn hình 360px cảm ứng không cuộn ngang; focus bàn phím giữ sau khi render; tệp giấy phép/mã nguồn engine trả 200.
- Thời gian (máy phát triển, localhost): tải trang ~0,8–0,9 s; Fairy-Stockfish đáp ~1,25 s cho ngân sách 0,5 s (khởi tạo worker mới mỗi lượt); bot JavaScript bám sát ngân sách. Chưa đo trên mạng thật hay điện thoại thật.

### Lỗi tìm thấy và đã sửa

| Mức | Lỗi | Sửa |
| --- | --- | --- |
| Nghiêm trọng | Fairy-Stockfish WASM không chạy trong mọi trình duyệt: trong worker, Emscripten không suy ra URL script nên pthread nhận `undefined` (`createObjectURL` lỗi). Test Node vẫn đạt. | `bridge.js` truyền `mainScriptUrlOrBlob`; binary GPL giữ nguyên. |
| Trung bình | Bridge luôn trả `score: null` (UCCI in `score 35`, không có `cp`); pv/score có thể lấy từ hai dòng khác nhau; `bestmove (none)` bị coi là nước đi. | Phân tích dòng `info` cuối cùng hợp lệ; `(none)`/`0000` → không có nước, client báo lỗi. |
| Trung bình | Watchdog dùng `timeMs` chưa chặn; thông báo lỗi engine là tiếng Anh thô và cảnh báo không phân biệt lỗi tải với bất đồng luật. | Chặn 25–10000 ms; hiển thị `lastWarning` tiếng Việt, chi tiết kỹ thuật ở dòng phụ. |
| Trung bình | Chuỗi FEN đang gõ bị xóa và hộp FEN đóng lại mỗi lần render (ví dụ khi bot đi). | Giữ chuỗi và trạng thái mở. |
| Trung bình | Mất focus bàn phím sau mỗi thao tác. | Khôi phục focus vào phần tử tương ứng. |
| Trung bình | Link giấy phép GPL / mã nguồn engine bị ẩn trên màn hình hẹp. | Bỏ quy tắc ẩn, cho xuống dòng. |
| Thấp | Thế hai Tướng lộ mặt chỉ báo "bên không đến lượt đang bị chiếu"; lỗi vượt số quân dùng mã Latin (`R`); FEN 3 trường bị từ chối sai lý do; bộ đếm `0x10`, `1e2` được chấp nhận. | Thông báo riêng, tên quân tiếng Việt, kiểm tra bộ đếm chặt. |
| Thấp | Lượt "Đang tính" có thể treo nếu phản hồi sai requestId; kết quả hết nước không nêu bên thua; nhãn "0.5 giây"; link footer tuyệt đối; favicon 404. | Sửa tương ứng. |
| Thấp | (Review độc lập) Vào tab xếp thế làm mất chuỗi FEN sai đang giữ; lịch sử đặt nước Đen đầu tiên vào cột Đỏ và luôn đánh số từ 1. | Giữ chuỗi; ô Đỏ hiển thị "…", đánh số từ fullmove của thế gốc. |
| Trung bình | (Kiểm thử WebKit) Khi worker pthread của engine bị chặn, người dùng chờ 20 giây mới thấy lỗi. | Bắt tay `ready` từ bridge; hạn khởi động 10 giây, sau đó hạn tìm kiếm = thời gian + 5 giây. |

### Quyết định của điều phối viên (để chủ dự án xem lại)

- Đặt tên nhánh tiếp quản `feat/cli-takeover-mvp` thay vì tái dùng `feat/agent-training-mvp`, vì commit `f54b82c` của nhánh cũ không có trên origin.
- Giữ `.openai/hosting.json` từ gói bàn giao (cấu hình bản riêng tư hiện có), không đổi.
- Script trình duyệt nằm trong `scripts/`, không thêm Playwright vào `devDependencies` và không chạy trong CI để không đổi dependency/CI khi chưa cần.
- Không triển khai bản công khai mới; bản riêng tư chatgpt.site cần chủ dự án cập nhật từ `dist/` của nhánh này. Không thử được bản đó vì yêu cầu đăng nhập.
- Không đổi bố cục, tên mức bot hay lựa chọn mang tính sở thích.
- Không chuyển Fairy-Stockfish sang chạy trên main thread để né lỗi WebKit: bằng chứng chỉ từ WebKit của Playwright trên Windows và lỗi không ổn định; thiết kế lại sẽ đổi cơ chế hủy bằng terminate. Chọn phát hiện lỗi nhanh và giữ fallback.

### Giấy phép và mã nguồn engine

Agent engine đối chiếu: `stockfish.js`, `stockfish.wasm`, `stockfish.worker.js`, `uci.js`, `AUTHORS`, `Copying.txt`, `package.json` trùng byte với gói npm `fairy-stockfish-nnue.wasm@1.1.12` (integrity khớp `docs/ENGINE.md`); `gitHead` của gói là `b2e693ef`. Archive mã nguồn trùng byte với archive GitHub của commit đó (sha256 `5c10e408…1bea`), repo không dùng submodule, có đủ mã C++ engine. Lệnh build trong `SOURCE.md` đã sửa thành lệnh phát hành thật của upstream (`embedded_nnue=no`). Chưa tái tạo binary trùng byte từ mã nguồn.

### Khoảng trống và giới hạn còn lại

- WebKit của Playwright trên Windows (không phải Safari thật) chặn worker pthread lồng nhau của Fairy-Stockfish theo COEP, không ổn định nhưng 4/4 lần trong luồng thật; tái hiện được với worker con tối giản. Đã thêm bắt tay khởi động: engine không sẵn sàng sau 10 giây → thông báo tiếng Việt, "Thử lại" dùng bot cơ bản (đã xác minh trên WebKit, trước đây phải chờ 20 giây). Safari thật trên macOS/iOS chưa kiểm chứng.
- Chưa thử trên điện thoại thật, mạng chậm, hay host thật ngoài localhost; header COOP/COEP phụ thuộc nhà cung cấp host (`_headers`).
- Hủy lượt Fairy-Stockfish đúng lúc đang tải có thể để lại lỗi console `importScripts` từ worker phụ của engine; không ảnh hưởng người dùng trong các lần thử.
- Sau khi nạp FEN sai, ô FEN tiếp tục hiển thị chuỗi đã gõ (kể cả khi bấm "Sao chép") cho đến khi nạp đúng hoặc bắt đầu ván/thế mới — chủ ý giữ chuỗi nhập.
- Chưa phân xử lặp thế, chiếu dai, đuổi dai và hòa theo số nước của luật thi đấu. Không dùng bản này làm trọng tài giải đấu.
- Chưa đo sức chơi; không gán Elo. Gợi ý/PV trên giao diện thuộc giai đoạn 2.
- Kết quả trên là bằng chứng kỹ thuật, không thay cho nghiệm thu của chủ dự án.

## Triển khai bản riêng tư — 2026-11-29

Chủ dự án triển khai `main` (`ba4b5e8`) lên https://qfa-chinese-chess-training.truong-phat-3797.chatgpt.site/ (yêu cầu đăng nhập; agent nhận 401 nên không tự kiểm tra được). Chủ dự án chạy đoạn kiểm tra trong Console của trình duyệt đã đăng nhập và gửi lại kết quả:

- `crossOriginIsolated: true`; header `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`.
- Nhãn engine: `Fairy-Stockfish WASM · 0,5 giây / nước`.
- `engine/bridge.js`, `engine/stockfish.wasm`, `engine/Copying.txt`, `engine/SOURCE.md`, `engine/fairy-stockfish-source-b2e693ef.tar.gz` đều trả 200.
- Asset `index-BEf3nT3X.js`, `index-C6ZHPp0J.css`: trùng với bản build `main` từ mã nguồn xuống dòng LF (agent đã build lại để đối chiếu). Bản build trên Windows với `core.autocrlf=true` cho hash JS khác (`index-C0uAJ9sU.js`) vì ký tự xuống dòng nằm trong template string. Khác biệt này không ảnh hưởng chức năng, nhưng làm hash không tái lập được giữa các hệ điều hành.

Sau khi chủ dự án chuyển site sang public, agent kiểm tra trực tiếp:

- Header COOP/COEP có trên trang và mọi tệp `engine/`; `stockfish.wasm`, `stockfish.js`, `stockfish.worker.js`, `bridge.js` và archive nguồn trên host trùng sha256 với `main`.
- `scripts/browser-acceptance.mjs` trên host thật: Chrome 24/24, Firefox 24/24, WebKit (Playwright, Windows) 24/24, tất cả chạy Fairy-Stockfish WASM. Tải trang 1,3–2,2 s; bot đáp 2,2–2,9 s cho ngân sách 0,5 s (từ máy phát triển ở Việt Nam).
- WebKit chạy được WASM trên host thật, khác với localhost nơi worker pthread bị COEP chặn; lỗi WebKit ghi ở trên chỉ tái hiện trên localhost. Safari thật trên macOS/iOS vẫn chưa kiểm chứng.
- Host chèn script và cookie `__cf_bm` của Cloudflare; Firefox ghi lỗi console "cookie bị từ chối". Không ảnh hưởng ứng dụng; script kiểm thử bỏ qua đúng thông báo này.

Chưa có bằng chứng trên điện thoại thật.

## Vòng MVP ban đầu (phiên ChatGPT, 2026-11-29)

- `npm test`: 31 kiểm thử đạt; perft 44 / 1.920 / 79.666; `npm run build` đạt.
- Kiểm thử controller qua DOM/engine giả lập; review lifecycle requestId và terminate worker.
- `sites-preview` lỗi `preview relay unavailable`, nên chưa kiểm thử trình duyệt thật ở vòng này.

Không có thay đổi nào được ghi vào sổ tay tham khảo.
