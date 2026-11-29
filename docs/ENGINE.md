# Engine và hợp đồng tích hợp

Ứng dụng dùng engine tìm kiếm, không dùng LLM, không quy đổi thời gian thành Elo.

## Hai đường chạy

- Khi `crossOriginIsolated === true`: Fairy-Stockfish WASM chính thức, gói `fairy-stockfish-nnue.wasm@1.1.12`, upstream commit `b2e693ef1e111233ce3fb40685921708b3276ed6`. Bản largeboard hỗ trợ Xiangqi. Chạy `ucci`, `Threads=1`, `Use_NNUE=false`; không tải mạng NNUE. Chưa đo sức chơi và không gán trình độ.
- Khi trình duyệt/host không hỗ trợ: bot JavaScript cơ bản do dự án viết, iterative deepening alpha-beta và lượng giá vật chất/Tốt. Bot này yếu hơn engine chuyên dụng; giao diện hiển thị đúng tên. Luật lấy trực tiếp từ `rules.js`.
- WASM lỗi khởi động/phản hồi: trả lỗi để người dùng biết; lần thử lại dùng bot cơ bản. Không giả vờ vẫn đang dùng Fairy-Stockfish.

Bản WASM được biên dịch với pthread nên vẫn cần `SharedArrayBuffer` ngay cả khi đặt `Threads=1`. Host cần COOP `same-origin` và COEP `require-corp`, HTTPS (hoặc localhost). Nếu không đặt được header thì dùng bot cơ bản đơn luồng trong Web Worker. Tệp `_headers` chỉ có hiệu lực trên nhà cung cấp hỗ trợ nó. Tài nguyên engine khoảng 1,7 MB chưa nén, không gồm mã nguồn phân phối. Khởi động worker mới mỗi lượt tăng thời gian tải/khởi tạo nhưng bảo đảm terminate được toàn bộ lượt cũ.

`bridge.js` chạy trong worker cổ điển nên Emscripten không tự suy ra URL của `stockfish.js`; adapter truyền `locateFile` và `mainScriptUrlOrBlob` (URL tuyệt đối của `stockfish.js`) để các worker pthread khởi tạo được. Thiếu tham số này, trình duyệt thật lỗi `createObjectURL` dù test Node vẫn qua.

Cú pháp UCCI đã kiểm bằng WASM thật: `setoption <tên> <giá trị>` (không có `name`/`value`; dạng `setoption name ...` bị báo `No such option: name`). `setoption MultiPV 2` và `Threads 2` có tác dụng quan sát được, nên `Threads 1` và `Use_NNUE false` được nhận đúng; engine báo `info string classical evaluation enabled`. Điểm UCCI có dạng `score 35` (không có `cp`) hoặc `score mate 2`. Adapter lấy `pv` và `score` cùng một dòng `info` chính xác cuối cùng (bỏ dòng `lowerbound`/`upperbound` và `multipv` > 1); `bestmove (none)`/`0000` thành `bestmove: null`, client báo lỗi vì luật vẫn còn nước.

## Hợp đồng

`EngineClient.search({ fen, moves, timeMs, requestId })` trả Promise `{ bestmove, pv, score, requestId, engine }`. `fen` là thế gốc, `moves` là toàn bộ lịch sử kể từ thế đó; không truyền đồng thời FEN hiện tại và lịch sử cũ. Tọa độ UCCI `a0–i9`, Đỏ dưới, quân Đỏ viết hoa; FEN dùng `w` cho Đỏ và `b` cho Đen.

`timeMs` chặn trong 25–10000 ms. Đường WASM có hai mốc: sau khi engine khởi tạo xong (`readyok`), `bridge.js` gửi `{ requestId, ready: true }` trước lệnh `go`. Chưa nhận `ready` trong 10 s (đủ cho tải ~1,6 MB WASM và biên dịch trên điện thoại chậm) thì coi là không tải được: terminate, `lastWarning` báo không tải được Fairy-Stockfish, lần thử lại dùng bot cơ bản. Sau `ready`, watchdog là `timeMs` đã chặn cộng 5 s. Bot JS không gửi `ready`, watchdog giữ nguyên `timeMs` cộng 3 s. `ready` sai requestId hoặc từ worker đã terminate bị bỏ qua. Cùng ngân sách, thiết bị khác nhau có sức chơi khác nhau. `stop()` terminate worker, từ chối Promise bằng `AbortError`. UI tăng requestId mỗi lần đổi trạng thái; client cũng gạt bỏ kết quả sai requestId/worker và có watchdog. Kết quả cũ không được áp dụng lại.

`rules.js` là nguồn quyết định nước hợp lệ và kết quả trong ứng dụng. Engine chuyên dụng buộc phải có bộ luật nội bộ để duyệt cây; không thể thực hiện tìm kiếm chỉ từ FEN mà không diễn giải luật. Adapter gửi danh sách root hợp lệ bằng `searchmoves` và kiểm tra `bestmove` lại với thư viện luật trước khi giao UI. Bất đồng trả lỗi, không đi nước sai. Quy tắc truy đuổi/lặp lại ở cấp giải đấu chưa được mô hình hóa đầy đủ; MVP phục vụ luyện tập, không tuyên bố là trọng tài thi đấu.

## Giấy phép và mã nguồn tương ứng

Mã dự án gốc giữ giấy phép MIT của repo. Fairy-Stockfish là thành phần riêng, GPL-3.0, giữ nguyên tài sản tại `public/engine/`; xem `Copying.txt` và `AUTHORS`. Không thay nhãn engine thành mã MIT.

- [Upstream đúng commit](https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/b2e693ef1e111233ce3fb40685921708b3276ed6)
- Mã nguồn tương ứng được phân phối cùng tại `public/engine/fairy-stockfish-source-b2e693ef.tar.gz`, truy cập từ `/engine/fairy-stockfish-source-b2e693ef.tar.gz` trên bản chạy; chứa mã nguồn và hướng dẫn build upstream `src/emscripten/README.md`.
- Gói nhị phân lấy từ npm chính thức; npm integrity `sha512-E0z5fvgZgIK0NoLmI6krWt5g362G4mZguANy8obTXL7EFPzyOyQn9A8OmBcjRe/s4see2s9okfULTGVnCu+1XQ==`, `gitHead` trùng commit trên. `stockfish.js`, `stockfish.wasm`, `stockfish.worker.js`, `uci.js`, `AUTHORS`, `Copying.txt` giống từng byte với gói npm (SHA-256 ghi trong `public/engine/SOURCE.md`).
- Archive nguồn giống từng byte với archive GitHub tạo cho commit đó (SHA-256 `5c10e40812e1045cb13677ff84b3cdd3fca5c381df76245cd4d8eb5312a61bea`). Repo không dùng submodule; mã C++ của engine nằm đủ trong archive. Bản npm được build bằng `make -C .. emscripten_build ARCH=wasm embedded_nnue=no` với Emscripten 2.0.26 (job publish trong `.github/workflows/ci.yml`); chưa tự build lại để so từng byte.
- Nếu thay engine, thêm NNUE hoặc sửa binary, cần cập nhật nguồn tương ứng, giấy phép, thông báo phân phối và kiểm tra build thực tế.

## Bằng chứng kiểm thử

`tests/engine.test.js` chạy engine WASM thật trong Node: handshake UCCI, Xiangqi startpos, tìm trong `searchmoves a3a4`, xác nhận `bestmove a3a4`; sau đó kiểm tra hợp đồng FEN gốc cộng lịch sử `a3a4`, tìm cho Đen trong `searchmoves a6a5`, xác nhận `bestmove a6a5`. Một test chạy chính `bridge.js` với WASM thật trong Node: không có `No such option`, `score` là số, `pv[0]` trùng `bestmove`, Emscripten nhận đúng URL `stockfish.js`/`stockfish.wasm`. Các test khác chạy `bridge.js` với dòng output engine ghi lại (điểm UCCI, mate, dòng bound, `bestmove (none)`). Cũng kiểm thử fallback, tái dựng lịch sử, terminate (kể cả khi đang khởi động), bỏ kết quả cũ, watchdog, chuyển sang bot cơ bản khi WASM lỗi và từ chối kết quả không hợp lệ. Node test không chứng minh được header/worker của bản host; cần kiểm tra trình duyệt bản phát hành riêng.

## Quan sát trình duyệt

Trên Playwright WebKit (Windows), worker pthread lồng `stockfish.worker.js` thỉnh thoảng bị COEP chặn ("Refused to load … worker because of Cross-Origin-Embedder-Policy"); lỗi tái hiện cả với một worker con tối giản tạo từ worker, không riêng engine. Khi đó `Stockfish()` không bao giờ resolve; mốc khởi động 10 s ở trên giúp chuyển sang báo lỗi nhanh thay vì chờ watchdog dài. Chrome và Firefox chạy bình thường. Đây là Playwright WebKit trên Windows, không phải Safari thật; hành vi trên Safari thật chưa được kiểm chứng.
