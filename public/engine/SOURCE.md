# Fairy-Stockfish WASM: license and corresponding source

This application distributes the unmodified official npm package
`fairy-stockfish-nnue.wasm@1.1.12`, licensed under GNU GPL version 3.
Fairy-Stockfish is by Fabian Fichter and its contributors, derived from Stockfish.
See [AUTHORS](./AUTHORS) and [GNU GPL](./Copying.txt).

Download the complete corresponding source, including build scripts:
[fairy-stockfish-source-b2e693ef.tar.gz](./fairy-stockfish-source-b2e693ef.tar.gz).

Exact upstream revision: `b2e693ef1e111233ce3fb40685921708b3276ed6`.
Upstream: https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/b2e693ef1e111233ce3fb40685921708b3276ed6

The archive is the complete upstream source at that revision. It contains
`src/emscripten/README.md`, `src/emscripten/Makefile`, `src/Makefile` and CI/build
configuration. The distributed engine identifies Emscripten 2.0.26 and largeboard
support. Follow those included upstream instructions to build, including setting
up the Emscripten SDK, then `make -C src emscripten_build ARCH=wasm`.
We verified the distributed WASM runs; we have not reproduced a byte-identical
binary from source in this project.

No NNUE network is distributed or downloaded. The application sets Use_NNUE false.
The original engine binary/JavaScript are unchanged. `bridge.js` is this project's
adapter. The application's independent JavaScript fallback uses the repository's
MIT license; the Fairy-Stockfish assets retain GPL-3.0.
