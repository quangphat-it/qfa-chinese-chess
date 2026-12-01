import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import * as rules from '../src/rules.js';
import { createStorage } from '../src/storage.js';
import { describeMove, kingSquare, soundFor } from '../src/game-events.js';
import { slideDuration } from '../src/motion.js';
import { TOUR_STEPS, QUICK_GUIDE, FEN_PROMPTS } from '../src/guide.js';

// Run the actual controller with browser and engine boundaries replaced. Search
// intentionally ignores cancellation so these tests exercise late-reply guards.
async function controller({ importMeta = {}, tourSeen = true, clipboard } = {}) {
  const calls = [], listeners = {}, focused = [];
  const app = { innerHTML: '', addEventListener(name, callback) { listeners[name] = callback; }, contains: el => Boolean(el?.inApp) };
  const fenInput = { id: 'fen', value: '', focus() { focused.push('#fen'); } };
  // Mirror the browser: a selector only matches if the rendered markup has it.
  const attribute = selector => selector.startsWith('#') ? `id="${selector.slice(1)}"` : selector.slice(1, -1);
  const document = { activeElement: null, addEventListener() {}, querySelector(selector) {
    if (selector === '#app') return app;
    if (selector === '#fen') return fenInput;
    return (app.innerHTML + (overlays.fen?.html || '')).includes(attribute(selector)) ? { focus() { focused.push(selector); } } : null;
  } };
  class FakeEngine {
    label = 'Test engine';
    stopCount = 0;
    stop() { this.stopCount++; }
    search(request) { return new Promise((resolve, reject) => calls.push({ request, resolve, reject })); }
  }
  // Feedback boundaries record what the controller asked for; the game-event logic itself is real.
  const sounds = [], effects = [], overlays = {};
  const fakeSound = { settings: { muted: false, volume: 0.7 }, unlock() {}, play(name, options) { sounds.push({ name, ...options }); return true; }, stopAll() { sounds.push({ name: 'stop-all' }); } };
  const fakeMotion = { reduced: false, play(kind, data) { effects.push({ kind, ...data }); }, drop() {}, clear() { effects.push({ kind: 'clear' }); }, apply() {} };
  const fakeTour = options => {
    const tour = overlays.tour = { isOpen: false, opened: 0,
      shouldAutoStart: () => !tourSeen, reposition() {},
      welcome() { if (tour.isOpen) return; tour.isOpen = true; tour.opened++; options.onOpen(); },
      start() { tour.welcome(); },
      skip() { if (!tour.isOpen) return; tour.isOpen = false; options.onClose('skipped'); } };
    return tour;
  };
  const fakeHelp = options => (overlays.help = { isOpen: false,
    open() { overlays.help.isOpen = true; options.onOpen(); },
    close(reason = 'close') { overlays.help.isOpen = false; options.onClose(reason); } });
  const context = vm.createContext({
    ...rules, EngineClient: FakeEngine, importMeta, document,
    window: { addEventListener() {}, innerWidth: 1280 }, navigator: { clipboard },
    createStorage: () => createStorage(() => null), createSound: () => fakeSound, createMotion: () => fakeMotion,
    describeMove, kingSquare, soundFor, slideDuration, TOUR_STEPS, QUICK_GUIDE, FEN_PROMPTS,
    createTour: fakeTour, createHelpDialog: fakeHelp, createSoundPanel: () => ({ open() {}, close() {}, toggle() {} }),
    createFenDialog: options => (overlays.fen = { html: '', isOpen: false,
      update(html) { this.html = html; }, open() { this.isOpen = true; },
      close() { if (this.isOpen) { this.isOpen = false; options.onClose(); } },
      contains: el => Boolean(el?.inFen),
    }),
  });
  const source = (await readFile(new URL('../src/app.js', import.meta.url), 'utf8')).replace(/^import .*;\r?\n/gm, '').replace(/import\.meta/g, 'importMeta');
  vm.runInContext(source + `\nglobalThis.controller = { engine, chooseSquare, handleAction, snapshot: () => ({ fen: toFen(state), moves: history.map(h => h.move), player, editing, thinking, requestId, error, fenError, fenText, stops: engine.stopCount }) };`, context);
  return { app, fenInput, calls, document, focused, sounds, effects, overlays, ...context.controller,
    get html() { return app.innerHTML + `<dialog class="fen-dialog"${overlays.fen.isOpen ? ' open' : ''}>${overlays.fen.html}</dialog>`; },
    clickSide(side) { listeners.click({ target: { closest(selector) { return selector === '[data-side]' ? { dataset: { side } } : null; } } }); },
    change(id, value) { listeners.change({ target: { id, value } }); },
    typeFen(value) { fenInput.value = value; listeners.input({ target: fenInput }); },
    typePrompt(value) { listeners.input({ target: { id: 'fen-prompt', value } }); },
    toggleFenBox(open) { if (open) overlays.fen.open(); else overlays.fen.close(); },
  };
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };
test('prompt drafts survive template changes and bot renders without changing the game', async () => {
  const copied = [];
  const ui = await controller({ clipboard: { async writeText(text) { copied.push(text); } } });
  ui.toggleFenBox(true);
  ui.chooseSquare(27); ui.chooseSquare(36);
  const before = ui.snapshot();
  ui.typeFen('unsaved FEN');
  ui.typePrompt('Custom <lesson> & tactics');
  ui.change('fen-prompt-kind', 'curriculum');
  await ui.handleAction('copy-fen-prompt');
  assert.equal(copied[0], FEN_PROMPTS.curriculum.text);
  assert.equal(ui.snapshot().requestId, before.requestId);
  assert.equal(ui.snapshot().fen, before.fen);
  assert.equal(ui.snapshot().thinking, true);
  ui.change('fen-prompt-kind', 'position');
  reply(ui.calls[0]); await settle();
  assert.match(ui.html, /Custom &lt;lesson&gt; &amp; tactics/);
  assert.equal(ui.snapshot().fenText, 'unsaved FEN');
  assert.match(ui.html, /<dialog class="fen-dialog"[^>]*open/);
  await ui.handleAction('copy-fen-prompt');
  assert.equal(copied[1], 'Custom <lesson> & tactics');
});

test('blocked prompt clipboard selects the prompt and keeps the position intact', async () => {
  const ui = await controller({ clipboard: { async writeText() { throw new Error('blocked'); } } });
  let selected = false;
  const query = ui.document.querySelector;
  ui.document.querySelector = selector => selector === '#fen-prompt'
    ? { focus() {}, select() { selected = true; } } : query(selector);
  await ui.handleAction('copy-fen-prompt');
  assert.equal(selected, true);
  assert.equal(ui.snapshot().fen, rules.INITIAL_FEN);
  assert.equal(ui.calls.length, 0);
  assert.match(ui.html, /sao chép thủ công/);
});

test('FEN dialog keeps invalid input visible and closes after a valid import', async () => {
  const ui = await controller();
  await ui.handleAction('fen');
  assert.equal(ui.overlays.fen.isOpen, true);
  assert.doesNotMatch(ui.app.innerHTML, /<textarea/);
  ui.fenInput.value = 'not a fen';
  await ui.handleAction('import');
  assert.equal(ui.overlays.fen.isOpen, true);
  assert.match(ui.overlays.fen.html, /FEN không hợp lệ/);
  assert.equal(ui.snapshot().editing, false);
  ui.fenInput.value = rules.INITIAL_FEN;
  await ui.handleAction('import');
  assert.equal(ui.overlays.fen.isOpen, false);
  assert.equal(ui.snapshot().editing, true);
  assert.equal(ui.focused.at(-1), '#fen-toggle');
});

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
  assert.equal(ui.snapshot().fenText, 'invalid <FEN>');
  assert.match(ui.html, /invalid &lt;FEN&gt;/);
  assert.match(ui.html, /FEN không hợp lệ/);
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
  assert.match(ui.html, /Offline/);
  await ui.handleAction('retry');
  assert.equal(ui.calls.length, 2);
  assert.ok(ui.calls[1].request.requestId > ui.calls[0].request.requestId);
  reply(ui.calls[1]); await settle();
  assert.equal(ui.snapshot().error, '');
  assert.equal(ui.snapshot().moves.length, 2);
});

const MATED = '3k5/9/9/9/4rr3/9/9/9/9/4K4 w - - 0 1';
const STALEMATED = '3k5/9/9/9/5r3/9/9/4p4/9/4K4 w - - 0 1';
const practice = async (ui, fen) => { ui.fenInput.value = fen; await ui.handleAction('import'); await ui.handleAction('start-practice'); };
const fenBox = html => html.match(/<dialog class="fen-dialog"[^>]*>/)[0];
const fenValue = html => html.match(/<textarea id="fen"[^>]*>([^<]*)<\/textarea>/)[1];

test('unsaved FEN text and open FEN box survive a bot move re-render', async () => {
  const ui = await controller();
  ui.toggleFenBox(true);
  ui.chooseSquare(27); ui.chooseSquare(36);
  ui.typeFen('3k5/9 typing');
  reply(ui.calls[0]); await settle();
  assert.equal(ui.snapshot().moves.length, 2);
  assert.equal(fenValue(ui.html), '3k5/9 typing');
  assert.match(fenBox(ui.html), / open/);
});

test('untouched FEN box follows the current position and stays closed', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  reply(ui.calls[0]); await settle();
  assert.equal(fenValue(ui.html), ui.snapshot().fen);
  assert.doesNotMatch(fenBox(ui.html), / open/);
});

test('invalid import keeps the FEN text and open box through later renders', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  ui.fenInput.value = 'bad'; await ui.handleAction('import');
  reply(ui.calls[0]); await settle();
  assert.equal(fenValue(ui.html), 'bad');
  assert.match(fenBox(ui.html), / open/);
});

test('focus returns to the equivalent control after a re-render', async () => {
  const ui = await controller();
  ui.document.activeElement = { inApp: true, dataset: { square: '27' } };
  ui.chooseSquare(27);
  assert.equal(ui.focused.at(-1), '[data-square="27"]');
  ui.document.activeElement = { inApp: true, dataset: {}, id: 'budget' };
  ui.change('budget', '1500');
  assert.equal(ui.focused.at(-1), '#budget');
  ui.document.activeElement = { inApp: true, dataset: { action: 'flip' } };
  await ui.handleAction('flip');
  assert.equal(ui.focused.at(-1), '[data-action="flip"]');
});

test('typing in the FEN box keeps focus and caret through a bot re-render', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  ui.typeFen('abc');
  Object.assign(ui.fenInput, { inApp: true, dataset: {}, selectionStart: 2, selectionEnd: 2, scrollTop: 0 });
  ui.document.activeElement = ui.fenInput;
  reply(ui.calls[0]); await settle();
  assert.equal(ui.focused.at(-1), '#fen');
  assert.equal(ui.fenInput.selectionStart, 2);
});

test('focus outside the app is left alone', async () => {
  const ui = await controller();
  ui.document.activeElement = { inApp: false, dataset: { square: '27' } };
  ui.chooseSquare(27);
  assert.equal(ui.focused.length, 0);
});

test('engine licence links honour the deploy base path', async () => {
  assert.match((await controller()).app.innerHTML, /href="\/engine\/Copying\.txt"/);
  const ui = await controller({ importMeta: { env: { BASE_URL: '/xiangqi/' } } });
  assert.match(ui.html, /href="\/xiangqi\/engine\/Copying\.txt"/);
  assert.match(ui.html, /href="\/xiangqi\/engine\/SOURCE\.md"/);
});

test('checkmate and no-legal-move positions show winner and reason without asking the engine', async () => {
  const ui = await controller();
  await practice(ui, MATED);
  assert.equal(ui.calls.length, 0);
  assert.match(ui.html, /Đen thắng\.<\/strong> Chiếu hết\./);
  await practice(ui, STALEMATED);
  assert.equal(ui.calls.length, 0);
  assert.match(ui.html, /Đen thắng\.<\/strong>[^<]*không còn nước hợp lệ/);
});

test('undo back to a root where the bot moves first restores it and lets the bot replay', async () => {
  const ui = await controller();
  const root = rules.INITIAL_FEN.replace(' w ', ' b ');
  await practice(ui, root);
  reply(ui.calls[0]); await settle();
  const afterBot = ui.snapshot().fen;
  ui.chooseSquare(27); ui.chooseSquare(36);
  assert.equal(ui.snapshot().thinking, true);
  await ui.handleAction('undo');
  assert.equal(ui.snapshot().fen, afterBot);
  assert.equal(ui.snapshot().moves.length, 1);
  assert.equal(ui.snapshot().thinking, false);
  reply(ui.calls[1]); await settle();
  assert.equal(ui.snapshot().fen, afterBot);
  await ui.handleAction('undo');
  assert.equal(ui.snapshot().fen, root);
  assert.equal(ui.snapshot().moves.length, 0);
  assert.equal(ui.snapshot().thinking, true);
  assert.equal(ui.calls.at(-1).request.fen, root);
  assert.equal(ui.calls.at(-1).request.moves.length, 0);
});

for (const [name, interrupt] of [
  ['reset', ui => ui.handleAction('reset')],
  ['new game', ui => ui.handleAction('new')],
  ['side change', ui => ui.clickSide('b')],
  ['budget change', ui => ui.change('budget', '3000')],
  ['entering setup', ui => ui.handleAction('edit')],
]) test(`${name} during bot search stops it and ignores the late reply`, async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  const stale = ui.calls[0], stops = ui.snapshot().stops;
  await interrupt(ui);
  assert.ok(ui.snapshot().stops > stops);
  const fen = ui.snapshot().fen, moves = ui.snapshot().moves.length, restarted = ui.calls.length > 1;
  reply(stale); await settle();
  assert.equal(ui.snapshot().fen, fen);
  assert.equal(ui.snapshot().moves.length, moves);
  assert.equal(ui.snapshot().thinking, restarted);
  if (!restarted) assert.doesNotMatch(ui.html, /Đang tính/);
});

test('a reply carrying the wrong request ID becomes a retryable error instead of a stuck search', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  ui.calls[0].resolve({ bestmove: 'a6a5', requestId: -1 }); await settle();
  assert.equal(ui.snapshot().thinking, false);
  assert.notEqual(ui.snapshot().error, '');
  assert.equal(ui.snapshot().moves.length, 1);
  assert.match(ui.html, /data-action="retry"/);
});

test('engine load failure shows the Vietnamese explanation before the technical detail', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  ui.engine.lastWarning = 'Không tải được Fairy-Stockfish. Chọn thử lại để dùng bot JavaScript cơ bản.';
  ui.calls[0].reject(new TypeError('Failed to fetch')); await settle();
  const html = ui.html;
  assert.match(ui.snapshot().error, /Không tải được Fairy-Stockfish/);
  assert.doesNotMatch(ui.snapshot().error, /Failed to fetch/);
  assert.ok(html.indexOf('Không tải được Fairy-Stockfish') < html.indexOf('Failed to fetch'));
});

test('invalid setup reports validation errors and does not start the bot', async () => {
  const ui = await controller();
  await ui.handleAction('edit');
  await ui.handleAction('clear');
  await ui.handleAction('start-practice');
  assert.equal(ui.snapshot().editing, true);
  assert.equal(ui.calls.length, 0);
  assert.notEqual(ui.snapshot().error, '');
  assert.match(ui.html, /class="status error" role="alert"/);
});

test('setup side-to-move and player side are chosen independently', async () => {
  const ui = await controller();
  await ui.handleAction('edit');
  ui.change('turn', 'b');
  ui.clickSide('b');
  assert.equal(ui.calls.length, 0);
  await ui.handleAction('start-practice');
  assert.equal(ui.snapshot().player, 'b');
  assert.equal(rules.parseFen(ui.snapshot().fen).turn, 'b');
  assert.equal(ui.calls.length, 0);
  assert.equal(ui.snapshot().thinking, false);
});

test('bot time budget uses a Vietnamese decimal comma', async () => {
  const ui = await controller();
  assert.match(ui.html, /0,5 giây \/ nước/);
  ui.change('budget', '1500');
  assert.match(ui.html, /1,5 giây \/ nước/);
});

test('entering setup keeps unsaved invalid FEN text and its error', async () => {
  const ui = await controller();
  ui.fenInput.value = 'bad <fen>'; await ui.handleAction('import');
  await ui.handleAction('edit');
  assert.equal(ui.snapshot().editing, true);
  assert.equal(ui.snapshot().fenText, 'bad <fen>');
  assert.match(ui.snapshot().fenError, /FEN không hợp lệ/);
  assert.equal(fenValue(ui.html), 'bad &lt;fen&gt;');
});

const historyRows = html => [...html.matchAll(/<li><span>([^<]*)<\/span><code>([^<]*)<\/code><code>([^<]*)<\/code><\/li>/g)].map(m => m.slice(1));

test('history numbers from the root fullmove and puts a first Black move in the Black column', async () => {
  const ui = await controller();
  await practice(ui, rules.INITIAL_FEN.replace(' w - - 0 1', ' b - - 0 7'));
  reply(ui.calls[0]); await settle();
  const black = ui.snapshot().moves[0];
  assert.deepEqual(historyRows(ui.html), [['7.', '…', black]]);
  ui.chooseSquare(27); ui.chooseSquare(36);
  assert.deepEqual(historyRows(ui.html), [['7.', '…', black], ['8.', 'a3a4', '—']]);
});

test('history from a Red-to-move root pairs moves from move 1', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  reply(ui.calls[0]); await settle();
  assert.deepEqual(historyRows(ui.html), [['1.', 'a3a4', ui.snapshot().moves[1]]]);
});

test('each confirmed move triggers exactly one sound and undo never replays it', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  assert.deepEqual(ui.sounds.map(s => s.name), ['move']);
  reply(ui.calls[0]); await settle();
  assert.deepEqual(ui.sounds.map(s => s.name), ['move', 'move']);
  ui.chooseSquare(19);
  assert.equal(ui.sounds.length, 2, 'selecting a piece and re-rendering is silent');
  await ui.handleAction('undo');
  assert.deepEqual(ui.sounds.map(s => s.name), ['move', 'move', 'stop-all']);
  assert.ok(ui.effects.some(e => e.kind === 'clear'), 'undo cancels running move effects');
});

test('capture and mate pick the highest-priority cue and sync to the landing', async () => {
  const ui = await controller();
  await practice(ui, '3k5/7R1/9/9/9/9/9/9/9/R3K4 w - - 0 1');
  ui.chooseSquare(0); ui.chooseSquare(81); // a0a9 mates
  assert.equal(ui.sounds.at(-1).name, 'win');
  assert.ok(ui.sounds.at(-1).delay > 0);
  assert.ok(ui.effects.some(e => e.kind === 'result'));
  assert.equal(ui.calls.length, 0, 'a finished game never asks the engine');
});

test('opening the tour while the bot thinks cancels the search and ignores its late reply', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  assert.equal(ui.snapshot().thinking, true);
  const id = ui.snapshot().requestId;
  ui.overlays.tour.start();
  assert.equal(ui.snapshot().thinking, false);
  assert.ok(ui.snapshot().requestId > id);
  assert.match(ui.html, /class="app-shell" inert/);
  reply(ui.calls[0]); await settle();
  assert.equal(ui.snapshot().moves.length, 1, 'stale reply is not applied');
  ui.chooseSquare(19);
  assert.match(ui.html, /Tạm dừng/);
  assert.doesNotMatch(ui.html, /square selected/, 'board is locked while the tour is open');
  ui.overlays.tour.skip();
  assert.equal(ui.calls.length, 2, 'closing restarts the bot exactly once');
  assert.equal(ui.calls[1].request.moves.length, 1);
  assert.doesNotMatch(ui.html, /inert/);
  reply(ui.calls[1]); await settle();
  assert.equal(ui.snapshot().moves.length, 2);
});

test('closing the tour on the player turn or after the game ended does not start the bot', async () => {
  const ui = await controller();
  ui.overlays.tour.start();
  ui.chooseSquare(19);
  assert.doesNotMatch(ui.html, /square selected/, 'pieces cannot be selected on the player turn while locked');
  ui.overlays.tour.skip();
  assert.equal(ui.calls.length, 0);
  ui.chooseSquare(27); ui.chooseSquare(36);
  assert.equal(ui.calls.length, 1);
});

test('first visit opens the welcome without touching the game; returning visitors are left alone', async () => {
  const fresh = await controller({ tourSeen: false });
  assert.equal(fresh.overlays.tour.isOpen, true);
  assert.equal(fresh.snapshot().fen, rules.INITIAL_FEN);
  assert.equal(fresh.calls.length, 0);
  const returning = await controller();
  assert.equal(returning.overlays.tour.opened, 0);
});

test('help dialog hands over to the tour without restarting the bot in between', async () => {
  const ui = await controller();
  ui.chooseSquare(27); ui.chooseSquare(36);
  await ui.handleAction('help');
  assert.equal(ui.snapshot().thinking, false);
  ui.overlays.help.close('tour');
  assert.equal(ui.overlays.tour.isOpen, true);
  assert.equal(ui.calls.length, 1, 'no search started during the hand-over');
  ui.overlays.tour.skip();
  assert.equal(ui.calls.length, 2);
});

test('the tour opens a collapsed settings panel and restores it when closed', async () => {
  const ui = await controller();
  await ui.handleAction('toggle-panel');
  assert.match(ui.html, /control-panel is-collapsed/);
  ui.overlays.tour.start();
  assert.doesNotMatch(ui.html, /is-collapsed/);
  ui.overlays.tour.skip();
  assert.match(ui.html, /control-panel is-collapsed/);
});
