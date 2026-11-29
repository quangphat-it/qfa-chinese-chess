/* Classic worker wrapper. The GPL engine is kept unmodified beside this adapter. */
importScripts('./stockfish.js');
self.onmessage = async ({ data }) => {
  try {
    const engine = await Stockfish({
      locateFile: path => new URL(path, self.location.href).href,
      // Inside a worker Emscripten cannot infer its own URL, so pthread workers would get undefined.
      mainScriptUrlOrBlob: new URL('./stockfish.js', self.location.href).href,
    });
    let pv = [], score = null;
    engine.addMessageListener(line => {
      if (line === 'ucciok') {
        engine.postMessage('setoption Threads 1');
        engine.postMessage('setoption Use_NNUE false');
        engine.postMessage('isready');
      } else if (line === 'readyok') {
        engine.postMessage(`position fen ${data.fen}${data.moves?.length ? ` moves ${data.moves.join(' ')}` : ''}`);
        engine.postMessage(`go movetime ${data.timeMs} searchmoves ${data.allowed.join(' ')}`);
      } else if (line.startsWith('info ')) {
        const variation = line.match(/\bpv (.+)$/);
        if (variation) pv = variation[1].trim().split(/\s+/);
        const evaluation = line.match(/\bscore (cp|mate) (-?\d+)/);
        if (evaluation) score = evaluation[1] === 'cp' ? Number(evaluation[2]) : { mate: Number(evaluation[2]) };
      } else if (line.startsWith('bestmove ')) {
        const bestmove = line.split(/\s+/)[1];
        self.postMessage({ bestmove, pv, score, requestId: data.requestId, engine: 'Fairy-Stockfish WASM' });
      }
    });
    engine.postMessage('ucci');
  } catch (error) { self.postMessage({ requestId: data.requestId, error: error.message || String(error) }); }
};
