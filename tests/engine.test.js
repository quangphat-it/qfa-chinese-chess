import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { INITIAL_FEN, parseFen, legalMoves, applyMove } from '../src/rules.js';
import { searchPosition } from '../src/engine-worker.js';
import { EngineClient } from '../src/engine-client.js';

test('fallback returns a legal move within a bounded budget and echoes requestId', () => {
  const result = searchPosition({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 42 });
  assert.ok(legalMoves(parseFen(INITIAL_FEN)).includes(result.bestmove));
  assert.equal(result.requestId, 42);
  assert.equal(result.pv[0], result.bestmove);
});

test('history is applied once before searching for Black', () => {
  const result = searchPosition({ fen: INITIAL_FEN, moves: ['a3a4'], timeMs: 50, requestId: 3 });
  assert.ok(legalMoves(applyMove(parseFen(INITIAL_FEN), 'a3a4')).includes(result.bestmove));
});

function fakeClient() {
  const workers = [];
  const client = new EngineClient({ isolated: false, workerFactory() {
    const worker = { terminate() { this.terminated = true; }, postMessage(request) { this.request = request; } };
    workers.push(worker); return worker;
  } });
  return { client, workers };
}

test('stop terminates worker and rejects pending search with AbortError', async () => {
  const { client, workers } = fakeClient();
  const pending = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 1 });
  client.stop();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(workers[0].terminated, true);
});

test('old worker replies cannot settle a replacement search', async () => {
  const { client, workers } = fakeClient();
  const first = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 1 });
  const rejected = assert.rejects(first, { name: 'AbortError' });
  const second = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 2 });
  workers[0].onmessage({ data: { bestmove: 'a3a4', requestId: 1 } });
  workers[1].onmessage({ data: { bestmove: 'a3a4', requestId: 1 } });
  assert.equal(client.pending.worker, workers[1]);
  workers[1].onmessage({ data: { bestmove: 'a3a4', pv: ['a3a4'], requestId: 2 } });
  assert.equal((await second).requestId, 2);
  await rejected;
});

test('client rejects illegal engine output', async () => {
  const { client, workers } = fakeClient();
  const pending = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 1 });
  workers[0].onmessage({ data: { bestmove: 'a0a9', requestId: 1 } });
  await assert.rejects(pending, /không hợp lệ/);
});

test('vendored real WASM engine loads Xiangqi and honors root searchmoves', () => {
  const script = `global.fetch=undefined;
    const Stockfish=require('./public/engine/stockfish.js');
    Stockfish().then(e=>{
      e.addMessageListener(line=>{
        if(line==='ucciok'){e.postMessage('setoption Use_NNUE false');e.postMessage('isready')}
        if(line==='readyok'){e.postMessage('position startpos');e.postMessage('go movetime 50 searchmoves a3a4')}
        if(line.startsWith('bestmove ')){console.log(line);process.exit(line.split(' ')[1]==='a3a4'?0:3)}
      });e.postMessage('ucci');
    });setTimeout(()=>process.exit(2),10000);`;
  const result = spawnSync(process.execPath, ['-e', script], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /bestmove a3a4/);
});

test('real WASM accepts initial FEN plus history and searches for Black', () => {
  const script = `global.fetch=undefined;
    const Stockfish=require('./public/engine/stockfish.js');
    Stockfish().then(e=>{
      e.addMessageListener(line=>{
        if(line==='ucciok'){e.postMessage('setoption Use_NNUE false');e.postMessage('isready')}
        if(line==='readyok'){e.postMessage('position fen ${INITIAL_FEN} moves a3a4');e.postMessage('go movetime 50 searchmoves a6a5')}
        if(line.startsWith('bestmove ')){console.log(line);process.exit(line.split(' ')[1]==='a6a5'?0:3)}
      });e.postMessage('ucci');
    });setTimeout(()=>process.exit(2),10000);`;
  const result = spawnSync(process.execPath, ['-e', script], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /bestmove a6a5/);
});
