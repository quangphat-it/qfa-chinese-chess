import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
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

const BRIDGE_SOURCE = readFileSync(new URL('../public/engine/bridge.js', import.meta.url), 'utf8');

/** Runs the real bridge.js worker script against a scripted fake engine and returns its single reply. */
function runBridge(searchLines, request = { fen: INITIAL_FEN, moves: [], timeMs: 50, allowed: ['b0c2', 'h2e2', 'b1f1'], requestId: 7 }) {
  return new Promise((resolve) => {
    const sent = [];
    const engine = {
      listener: null,
      addMessageListener(listener) { this.listener = listener; },
      postMessage(command) {
        sent.push(command);
        const reply = command === 'ucci' ? ['ucciok'] : command === 'isready' ? ['readyok'] : command.startsWith('go ') ? searchLines : [];
        queueMicrotask(() => reply.forEach(line => this.listener(line)));
      },
    };
    const self = { location: { href: 'http://localhost/engine/bridge.js' }, postMessage: data => resolve({ data: structuredClone(data), sent }) };
    vm.runInNewContext(BRIDGE_SOURCE, { self, URL, importScripts() {}, Stockfish: async () => engine });
    self.onmessage({ data: request });
  });
}

test('bridge parses UCCI scores, which carry no "cp" token', async () => {
  const { data } = await runBridge([
    'info string classical evaluation enabled',
    'info depth 1 seldepth 1 multipv 1 score 60 nodes 50 nps 3333 tbhits 0 time 15 pv b0c2',
    'info depth 2 seldepth 2 multipv 1 score 223 nodes 99 nps 6187 tbhits 0 time 16 pv b0c2 a9a8 b2b9',
    'bestmove b0c2 ponder a9a8',
  ]);
  assert.deepEqual(data, { bestmove: 'b0c2', pv: ['b0c2', 'a9a8', 'b2b9'], score: 223, requestId: 7, engine: 'Fairy-Stockfish WASM' });
});

test('bridge reports mate scores', async () => {
  const { data } = await runBridge(['info depth 10 seldepth 4 multipv 1 score mate 2 nodes 377 pv b1f1 e9e8 a1e1', 'bestmove b1f1 ponder e9e8']);
  assert.deepEqual(data.score, { mate: 2 });
  assert.deepEqual(data.pv, ['b1f1', 'e9e8', 'a1e1']);
});

test('bridge takes pv and score together from the last exact line, ignoring bounds', async () => {
  const { data } = await runBridge([
    'info depth 5 seldepth 7 multipv 1 score 30 nodes 900 pv h2e2 h9g7',
    'info depth 6 seldepth 8 multipv 1 score 95 lowerbound nodes 1200 pv b0c2',
    'info depth 6 seldepth 8 multipv 1 score mate 0',
    'bestmove h2e2 ponder h9g7',
  ]);
  assert.equal(data.bestmove, 'h2e2');
  assert.deepEqual(data.pv, ['h2e2', 'h9g7']);
  assert.equal(data.score, 30);
});

test('bridge maps "bestmove (none)" and "0000" to null instead of a move string', async () => {
  for (const none of ['(none)', '0000']) {
    const { data } = await runBridge(['info depth 0 score mate 0', `bestmove ${none}`]);
    assert.equal(data.bestmove, null);
    assert.deepEqual(data.pv, []);
  }
});

test('bridge sends root FEN, full history and searchmoves restricted to the allowed list', async () => {
  const { sent } = await runBridge(['bestmove a6a5'], { fen: INITIAL_FEN, moves: ['a3a4'], timeMs: 80, allowed: ['a6a5', 'c6c5'], requestId: 1 });
  assert.deepEqual(sent, ['ucci', 'setoption Threads 1', 'setoption Use_NNUE false', 'isready',
    `position fen ${INITIAL_FEN} moves a3a4`, 'go movetime 80 searchmoves a6a5 c6c5']);
});

test('real WASM through bridge.js: options accepted, numeric score, script URLs passed to Emscripten', () => {
  const script = `global.fetch=undefined;
    const vm=require('vm'),fs=require('fs'),real=require('./public/engine/stockfish.js');
    const lines=[];let options;
    const self={location:{href:'http://localhost/engine/bridge.js'},postMessage(data){
      console.log(JSON.stringify({data,options:{script:options.mainScriptUrlOrBlob,wasm:options.locateFile('stockfish.wasm')},lines}));process.exit(0)}};
    const Stockfish=async opts=>{options=opts;const e=await real();e.addMessageListener(l=>lines.push(l));return e};
    vm.runInNewContext(fs.readFileSync('./public/engine/bridge.js','utf8'),{self,URL,importScripts(){},Stockfish});
    self.onmessage({data:{fen:${JSON.stringify(INITIAL_FEN)},moves:[],timeMs:100,allowed:['h2e2','b0c2'],requestId:9}});
    setTimeout(()=>process.exit(2),10000);`;
  const result = spawnSync(process.execPath, ['-e', script], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  const { data, options, lines } = JSON.parse(result.stdout.trim().split('\n').pop());
  assert.ok(['h2e2', 'b0c2'].includes(data.bestmove));
  assert.equal(data.requestId, 9);
  assert.equal(data.pv[0], data.bestmove);
  assert.equal(typeof data.score, 'number');
  assert.equal(options.script, 'http://localhost/engine/stockfish.js');
  assert.equal(options.wasm, 'http://localhost/engine/stockfish.wasm');
  assert.ok(lines.includes('info string classical evaluation enabled'));
  assert.ok(!lines.some(line => /No such option|Unknown command/.test(line)), lines.join('\n'));
});

test('watchdog uses the clamped budget, so huge timeMs cannot disable it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { client } = fakeClient();
  let outcome = 'pending';
  client.search({ fen: INITIAL_FEN, moves: [], timeMs: 1e9, requestId: 1 }).then(() => { outcome = 'resolved'; }, error => { outcome = error.message; });
  t.mock.timers.tick(3000 + 10000);
  await Promise.resolve();
  assert.match(outcome, /quá thời gian/);
  client.stop();
});

test('engine returning no move while rules still have legal moves is a clear error', async () => {
  const { client, workers } = fakeClient();
  const pending = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 1 });
  workers[0].onmessage({ data: { bestmove: null, pv: [], score: null, requestId: 1 } });
  await assert.rejects(pending, /không tìm được nước/);
});

test('WASM failure rejects, relabels honestly, and the retry uses the JavaScript bot worker', async () => {
  const calls = [];
  const workers = [];
  const client = new EngineClient({ isolated: true, workerFactory(url, options) {
    calls.push({ url: String(url), options });
    const worker = { terminate() { this.terminated = true; }, postMessage() {} };
    workers.push(worker); return worker;
  } });
  assert.equal(client.label, 'Fairy-Stockfish WASM');
  const first = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 1 });
  workers[0].onerror({ message: 'wasm failed' });
  await assert.rejects(first, /wasm failed/);
  assert.equal(workers[0].terminated, true);
  assert.equal(client.label, 'Bot cơ bản · JavaScript');
  assert.match(client.lastWarning, /Fairy-Stockfish/);
  const second = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 2 });
  assert.match(calls[0].url, /\/engine\/bridge\.js$/);
  assert.match(calls[1].url, /engine-worker\.js$/);
  assert.deepEqual(calls[1].options, { type: 'module' });
  workers[1].onmessage({ data: { bestmove: 'h2e2', pv: ['h2e2'], score: 0, requestId: 2 } });
  assert.equal((await second).engine, 'Bot cơ bản · JavaScript');
});

test('WASM rules disagreement gets its own warning, distinct from a load failure', async () => {
  for (const bestmove of ['a0a9', null]) {
    const workers = [];
    const client = new EngineClient({ isolated: true, workerFactory() {
      const worker = { terminate() {}, postMessage() {} };
      workers.push(worker); return worker;
    } });
    const pending = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 1 });
    workers[0].onmessage({ data: { bestmove, pv: [], score: null, requestId: 1 } });
    await assert.rejects(pending);
    assert.equal(client.label, 'Bot cơ bản · JavaScript');
    assert.match(client.lastWarning, /không khớp luật/);
    assert.doesNotMatch(client.lastWarning, /Không tải được/);
  }
});

test('stop during start-up rejects with AbortError and ignores late replies and errors', async () => {
  const { client, workers } = fakeClient();
  const pending = client.search({ fen: INITIAL_FEN, moves: [], timeMs: 50, requestId: 1 });
  client.stop();
  await assert.rejects(pending, { name: 'AbortError' });
  workers[0].onmessage({ data: { bestmove: 'h2e2', requestId: 1 } });
  workers[0].onerror({ message: 'late' });
  assert.equal(client.pending, null);
});
