# Fairy-Stockfish WASM: license and corresponding source

This application distributes the unmodified official npm package
`fairy-stockfish-nnue.wasm@1.1.12`, licensed under GNU GPL version 3.
Fairy-Stockfish is by Fabian Fichter and its contributors, derived from Stockfish.
See [AUTHORS](./AUTHORS) and [GNU GPL](./Copying.txt).

Download the complete corresponding source, including build scripts:
[fairy-stockfish-source-b2e693ef.tar.gz](./fairy-stockfish-source-b2e693ef.tar.gz).

Exact upstream revision: `b2e693ef1e111233ce3fb40685921708b3276ed6`.
Upstream: https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/b2e693ef1e111233ce3fb40685921708b3276ed6

The archive is GitHub's own archive of that revision (byte-identical to
`https://codeload.github.com/fairy-stockfish/fairy-stockfish.wasm/tar.gz/b2e693ef1e111233ce3fb40685921708b3276ed6`,
SHA-256 `5c10e40812e1045cb13677ff84b3cdd3fca5c381df76245cd4d8eb5312a61bea`).
The repository has no git submodules: the full engine C++ source (`src/*.cpp`,
`src/nnue/`, `src/syzygy/`, `src/emscripten/`) is inside, together with
`src/emscripten/README.md`, `src/emscripten/Makefile`, `src/Makefile` and CI/build
configuration. The npm registry records `gitHead` = this revision, and the
distributed engine reports `commit: b2e693ef`, Emscripten 2.0.26 and largeboard support.

Build as the upstream npm publish job does (`.github/workflows/ci.yml`, job
`test-no-embedded-nnue`): Emscripten 2.0.26 (`emscripten/emsdk:2.0.26` in
`src/emscripten/docker-compose.yml`), then from `src/emscripten`:
`make -C .. emscripten_build ARCH=wasm embedded_nnue=no`. Without
`embedded_nnue=no` the Makefile downloads and embeds a Stockfish NNUE network,
which is not what is distributed here. We verified the distributed WASM runs; we
have not reproduced a byte-identical binary from source in this project.

SHA-256 of the distributed files (identical to the npm tarball, integrity
`sha512-E0z5fvgZgIK0NoLmI6krWt5g362G4mZguANy8obTXL7EFPzyOyQn9A8OmBcjRe/s4see2s9okfULTGVnCu+1XQ==`):

- `stockfish.js` `9080a62e3133e50da0c47b88b186d9c29ed37cc5129401bdeed8bffb5b9a4ca9`
- `stockfish.wasm` `7cea742b8ca1a324fbc500f89112f168134cf68eb49475df23be6c42336255c6`
- `stockfish.worker.js` `067be484ac62f728b0dad28496997e5862f3c61f9091f59bb35d9d1b1ed14573`

No NNUE network is distributed or downloaded (the WASM data section is about 72 KB;
it contains only the default network file name). The application sets Use_NNUE false.
The original engine binary/JavaScript are unchanged. `bridge.js` is this project's
adapter. The application's independent JavaScript fallback uses the repository's
MIT license; the Fairy-Stockfish assets retain GPL-3.0.
