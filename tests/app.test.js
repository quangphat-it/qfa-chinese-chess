import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import * as rules from '../src/rules.js';

// Run the actual controller with browser and engine boundaries replaced. Search
// intentionally ignores cancellation so these tests exercise late-reply guards.
async function controller() {
  const calls = [], listeners = {};
  const app = { innerHTML: '', addEventListener(name, callback) { listeners[name] = callback; } };
  const fenInput = { value: '' };
  class FakeEngine {
    label = 'Test engine';
    stopCount = 0;
    stop() { this.stopCount++; }
    search(request) { return new Promise((resolve, reject) => calls.push({ request, resolve, reject })); }
  }
  const context = vm.createContext({
    ...rules, EngineClient: FakeEngine,
    document: { querySelector(selector) { return selector === '#app' ? app : selector === '#fen' ? fenInput : null; } },
    window: { addEventListener() {} }, navigator: {},
  });
  const source = (await readFile(new URL('../src/app.js', import.meta.url), 'utf8')).replace(/^import .*;\n/gm, '');
  vm.runInContext(source + `\nglobalThis.controller = { chooseSquare, handleAction, snapshot: () => ({ fen: toFen(state), moves: history.map(h => h.move), player, editing, thinking, requestId, error, fenError, failedFen, stops: engine.stopCount }) };`, context);
  return { app, fenInput, calls, ...context.controller,
    clickSide(side) { listeners.click({ target: { closest(selector) { return selector === '[data-side]' ? { dataset: { side } } : null; } } }); },
  };
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };
const reply = call => {
  let state = rules.parseFen(call.request.fen);
  for (const move of call.request.moves) state = rules.applyMove(state, move);
  call.resolve({ bestmove: rules.legalMoves(state)[0], requestId: call.request.requestId });
};

test('undo during bot search restores player turn and ignores a late reply', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36); // a3a4
  assert.equal(ui.calls.length, 1);
  assert.equal(ui.snapshot().thinking, true);
  await ui.handleAction('undo');
  assert.equal(ui.snapshot().fen, rules.INITIAL_FEN);
  assert.equal(ui.snapshot().thinking, false);
  reply(ui.calls[0]); await settle();
  assert.equal(ui.snapshot().moves.length, 0);
  assert.equal(ui.snapshot().fen, rules.INITIAL_FEN);
});

test('player Black makes the engine play Red first', async () => {
  const ui = await controller();
  ui.clickSide('b');
  assert.equal(ui.calls.length, 1);
  assert.equal(ui.calls[0].request.fen, rules.INITIAL_FEN);
  assert.equal(ui.snapshot().player, 'b');
  reply(ui.calls[0]); await settle();
  assert.equal(rules.parseFen(ui.snapshot().fen).turn, 'b');
  assert.equal(ui.snapshot().thinking, false);
  assert.equal(ui.snapshot().moves.length, 1);
});

test('training turn is independent of player side and imported FEN starts the correct bot', async () => {
  const ui = await controller();
  ui.fenInput.value = rules.INITIAL_FEN.replace(' w ', ' b ');
  await ui.handleAction('import');
  assert.equal(ui.snapshot().editing, true);
  assert.equal(ui.calls.length, 0);
  await ui.handleAction('start-practice');
  assert.equal(ui.snapshot().player, 'r');
  assert.equal(ui.calls.length, 1);
  assert.equal(rules.parseFen(ui.calls[0].request.fen).turn, 'b');
  reply(ui.calls[0]); await settle();
  assert.equal(rules.parseFen(ui.snapshot().fen).turn, 'r');
});

test('invalid FEN preserves input and the running bot search', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  const before = ui.snapshot();
  ui.fenInput.value = 'invalid <FEN>';
  await ui.handleAction('import');
  assert.equal(ui.snapshot().fen, before.fen);
  assert.equal(ui.snapshot().requestId, before.requestId);
  assert.equal(ui.snapshot().thinking, true);
  assert.equal(ui.snapshot().error, '');
  assert.equal(ui.snapshot().failedFen, 'invalid <FEN>');
  assert.match(ui.app.innerHTML, /invalid &lt;FEN&gt;/);
  assert.match(ui.app.innerHTML, /FEN không hợp lệ/);
  reply(ui.calls[0]); await settle();
  assert.equal(ui.snapshot().moves.length, 2);
  assert.equal(ui.snapshot().thinking, false);
});

test('valid FEN import cancels a pending bot and ignores its late result', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  ui.fenInput.value = rules.INITIAL_FEN;
  await ui.handleAction('import');
  assert.equal(ui.snapshot().editing, true);
  assert.equal(ui.snapshot().thinking, false);
  reply(ui.calls[0]); await settle();
  assert.equal(ui.snapshot().moves.length, 1);
  assert.equal(ui.snapshot().editing, true);
});

test('engine failure can be retried with a fresh request ID', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  ui.calls[0].reject(new Error('Offline')); await settle();
  assert.equal(ui.snapshot().thinking, false);
  assert.match(ui.snapshot().error, /Offline/);
  await ui.handleAction('retry');
  assert.equal(ui.calls.length, 2);
  assert.ok(ui.calls[1].request.requestId > ui.calls[0].request.requestId);
  reply(ui.calls[1]); await settle();
  assert.equal(ui.snapshot().error, '');
  assert.equal(ui.snapshot().moves.length, 2);
});
