/* Classic worker wrapper. The GPL engine is kept unmodified beside this adapter. */
importScripts('./stockfish.js');

const NO_MOVE = new Set(['(none)', '0000']);

/* UCCI prints "score 35" (no "cp") or "score mate 2". Bound and secondary-multipv lines are not final results. */
function parseInfo(line) {
  const variation = line.match(/\bpv (.+)$/);
  const evaluation = line.match(/\bscore (?:(cp|mate) )?(-?\d+)/);
  const secondary = /\bmultipv (\d+)/.exec(line)?.[1] > 1;
  if (!variation || !evaluation || secondary || /\b(lower|upper)bound\b/.test(line)) return null;
  const value = Number(evaluation[2]);
  return { pv: variation[1].trim().split(/\s+/), score: evaluation[1] === 'mate' ? { mate: value } : value };
}

self.onmessage = async ({ data }) => {
  try {
    const engine = await Stockfish({
      locateFile: path => new URL(path, self.location.href).href,
      // Inside a worker Emscripten cannot infer its own URL, so pthread workers would get undefined.
      mainScriptUrlOrBlob: new URL('./stockfish.js', self.location.href).href,
    });
    let final = { pv: [], score: null };
    engine.addMessageListener(line => {
      if (line === 'ucciok') {
        engine.postMessage('setoption Threads 1');
        engine.postMessage('setoption Use_NNUE false');
        engine.postMessage('isready');
      } else if (line === 'readyok') {
        self.postMessage({ requestId: data.requestId, ready: true });
        engine.postMessage(`position fen ${data.fen}${data.moves?.length ? ` moves ${data.moves.join(' ')}` : ''}`);
        engine.postMessage(`go movetime ${data.timeMs} searchmoves ${data.allowed.join(' ')}`);
      } else if (line.startsWith('info ')) {
        final = parseInfo(line) || final;
      } else if (line.startsWith('bestmove ')) {
        const move = line.split(/\s+/)[1];
        const bestmove = NO_MOVE.has(move) ? null : move;
        const pv = bestmove && final.pv[0] === bestmove ? final.pv : bestmove ? [bestmove] : [];
        self.postMessage({ bestmove, pv, score: final.score, requestId: data.requestId, engine: 'Fairy-Stockfish WASM' });
      }
    });
    engine.postMessage('ucci');
  } catch (error) { self.postMessage({ requestId: data.requestId, error: error.message || String(error) }); }
};
