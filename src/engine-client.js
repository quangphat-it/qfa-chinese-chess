import { parseFen, applyMove, legalMoves } from './rules.js';

export class EngineClient {
  constructor({ workerFactory = null, isolated = globalThis.crossOriginIsolated === true } = {}) {
    this.workerFactory = workerFactory;
    this.preferWasm = isolated;
    this.worker = null;
    this.pending = null;
    this.label = isolated ? 'Fairy-Stockfish WASM' : 'Bot cơ bản · JavaScript';
    this.lastWarning = isolated ? '' : 'Host chưa bật cô lập trình duyệt; đang dùng bot JavaScript cơ bản.';
  }

  stop() {
    if (this.worker) this.worker.terminate();
    this.worker = null;
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new DOMException('Đã hủy lượt tính.', 'AbortError'));
      this.pending = null;
    }
  }

  search(request) {
    this.stop();
    let state;
    try {
      state = parseFen(request.fen);
      for (const move of request.moves || []) state = applyMove(state, move);
    } catch (error) { return Promise.reject(error); }
    const allowed = legalMoves(state);
    if (!allowed.length) return Promise.resolve({ bestmove: null, pv: [], score: null, requestId: request.requestId, engine: this.label });
    const useWasm = this.preferWasm;
    const base = import.meta.env?.BASE_URL || '/';
    const url = useWasm ? new URL(`${base}engine/bridge.js`, globalThis.location?.origin || 'http://localhost') : new URL('./engine-worker.js', import.meta.url);
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = this.workerFactory ? this.workerFactory(url, useWasm ? undefined : { type: 'module' })
          : useWasm ? new Worker(url)
            : new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
      }
      catch (error) { reject(error); return; }
      this.worker = worker;
      const fail = (error) => {
        if (!this.pending || this.pending.worker !== worker) return;
        clearTimeout(this.pending.timer);
        this.pending = null; worker.terminate(); this.worker = null;
        if (useWasm) {
          this.preferWasm = false;
          this.label = 'Bot cơ bản · JavaScript';
          this.lastWarning = 'Không tải được Fairy-Stockfish. Chọn thử lại để dùng bot JavaScript cơ bản.';
        }
        reject(error);
      };
      this.pending = { reject, worker, timer: setTimeout(() => fail(new Error('Engine quá thời gian phản hồi. Vui lòng thử lại.')), (useWasm ? 20000 : 3000) + Math.max(25, Number(request.timeMs) || 500)) };
      worker.onerror = event => fail(new Error(event.message || 'Không khởi động được engine.'));
      worker.onmessage = ({ data }) => {
        if (!this.pending || this.pending.worker !== worker || data.requestId !== request.requestId) return;
        if (data.error) { fail(new Error(data.error)); return; }
        if (!allowed.includes(data.bestmove)) { fail(new Error('Engine trả nước đi không hợp lệ.')); return; }
        clearTimeout(this.pending.timer); this.pending = null;
        worker.terminate(); this.worker = null;
        resolve({ ...data, engine: this.label });
      };
      worker.postMessage({ ...request, allowed, timeMs: Math.max(25, Math.min(10000, Number(request.timeMs) || 500)) });
    });
  }
}
