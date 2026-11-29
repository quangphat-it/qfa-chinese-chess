// Real-browser acceptance checks for the handoff checklist (needs Playwright installed with --no-save; Chrome by default).
// Usage: node scripts/browser-acceptance.mjs <baseUrl> [--fallback]
import { chromium, firefox, webkit } from 'playwright';

const base = process.argv[2] || 'http://localhost:4173/';
const expectWasm = !process.argv.includes('--fallback');
const results = [];
const record = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
const idx = s => (s.charCodeAt(0) - 97) + Number(s[1]) * 9;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// BROWSER=firefox or BROWSER=webkit uses Playwright's bundled engines (npx playwright install firefox webkit).
const engines = { chrome: () => chromium.launch({ channel: 'chrome' }), firefox: () => firefox.launch(), webkit: () => webkit.launch() };
const browser = await engines[process.env.BROWSER || 'chrome']();

// The first-run tour would cover the board; these checks start as a returning visitor.
const markTourSeen = context => context.addInitScript(() => { try { localStorage.setItem('qfa.tour:v1', 'completed'); } catch {} });
async function openPage(options = {}) {
  const context = await browser.newContext(options);
  await markTourSeen(context);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  // The chatgpt.site host sets a Cloudflare bot cookie that Firefox rejects; that log is not an app error.
  page.on('console', m => { if (m.type() === 'error' && !/Cookie “__cf_bm”/.test(m.text())) page.errors.push(m.text()); });
  await page.goto(base);
  await page.waitForSelector('.square');
  return page;
}
const moveCount = page => page.$eval('.panel-heading span', e => parseInt(e.textContent, 10));
const status = page => page.$eval('.status', e => e.textContent.trim());
const thinking = page => page.$$eval('.turn-chip', els => els.some(e => e.textContent.includes('Đang tính')));
async function waitMoves(page, n, timeout = 30000) {
  await page.waitForFunction(n => parseInt(document.querySelector('.panel-heading span').textContent, 10) >= n, n, { timeout });
}
async function setBudget(page, ms) { await page.selectOption('#budget', String(ms)); }
async function playAnyMove(page, side) {
  const squares = await page.$$eval(`.square`, (els, side) => els.filter(e => { const p = e.querySelector('.piece'); return p && (side === 'r') === p.classList.contains('red'); }).map(e => e.dataset.square), side);
  for (const sq of squares) {
    await page.click(`[data-square="${sq}"]`);
    const target = await page.$('.square.legal');
    if (target) { await target.click(); return true; }
    await page.click(`[data-square="${sq}"]`);
  }
  return false;
}
async function loadPractice(page, fen, { player, turn }) {
  await page.click('[data-action="edit"]');
  await page.$eval('details.fen-box', d => { d.open = true; });
  await page.fill('#fen', fen);
  await page.click('[data-action="import"]');
  if (turn) await page.selectOption('#turn', turn);
  await page.click(`[data-side="${player}"]`);
  await page.click('[data-action="start-practice"]');
}

try {
  // 1. Engine selection and load time.
  {
    const t0 = Date.now();
    const page = await openPage();
    const loadMs = Date.now() - t0;
    const isolated = await page.evaluate(() => crossOriginIsolated);
    const label = await page.textContent('.player-line small');
    record('engine label matches isolation', expectWasm ? isolated && label.includes('Fairy-Stockfish') : !isolated && label.includes('Bot cơ bản'), `isolated=${isolated} label="${label}" load=${loadMs}ms`);
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    const t1 = Date.now(); await waitMoves(page, 2);
    record('bot replies to Red opening move', true, `${Date.now() - t1}ms for 0.5s budget`);
    const perf = await page.evaluate(() => performance.getEntriesByType('resource').map(r => [r.name.split('/').pop(), Math.round(r.duration), r.transferSize]));
    console.log('  resources', JSON.stringify(perf));
    record('no page errors on standard game', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // 2. Four combinations of player side × side to move in practice positions.
  const startBoard = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';
  for (const player of ['r', 'b']) for (const turn of ['r', 'b']) {
    const page = await openPage();
    await loadPractice(page, `${startBoard} ${turn === 'r' ? 'w' : 'b'} - - 0 1`, { player, turn });
    let expected = 0;
    if (turn !== player) { await waitMoves(page, 1); expected = 1; }
    const moved = await playAnyMove(page, player);
    await waitMoves(page, expected + 2);
    const st = await status(page);
    record(`practice player=${player} turn=${turn}`, moved && st.includes('Đến lượt bạn') && page.errors.length === 0, `moves=${await moveCount(page)} status="${st}"`);
    await page.context().close();
  }

  // 3. Black side in the standard game: bot (Red) opens automatically.
  {
    const page = await openPage();
    await page.click('[data-side="b"]');
    await waitMoves(page, 1);
    const moved = await playAnyMove(page, 'b');
    await waitMoves(page, 3);
    record('standard game as Black', moved, `moves=${await moveCount(page)}`);
    await page.context().close();
  }

  // 4. Cancelling while the bot thinks must never apply a stale move.
  const cancellations = {
    undo: async p => p.click('[data-action="undo"]'),
    reset: async p => p.click('[data-action="reset"]'),
    'new game': async p => p.click('[data-action="new"]'),
    'enter setup': async p => p.click('[data-action="edit"]'),
    'switch side': async p => p.click('[data-side="b"]'),
  };
  for (const [name, act] of Object.entries(cancellations)) {
    const page = await openPage();
    await setBudget(page, 3000);
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await sleep(300);
    const wasThinking = await thinking(page);
    await act(page);
    const after = await moveCount(page);
    await sleep(expectWasm ? 6000 : 4000);
    const later = await moveCount(page);
    const editing = await page.$('#turn') !== null;
    let ok = wasThinking && page.errors.length === 0;
    if (name === 'switch side') ok = ok && later === 1 && after === 1; // Black to move is now the user's turn
    else if (name === 'enter setup') ok = ok && editing && later === after;
    else ok = ok && after === 0 && later === 0;
    record(`cancel during thinking: ${name}`, ok, `thinking=${wasThinking} movesAfter=${after} movesLater=${later} status="${await status(page)}"`);
    await page.context().close();
  }

  // 5. FEN: invalid input keeps text and bot; valid import cancels the pending turn; typing survives a bot move.
  {
    const page = await openPage();
    await setBudget(page, 1500);
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await page.$eval('details.fen-box', d => { d.open = true; });
    await page.fill('#fen', 'not a fen');
    await page.click('[data-action="import"]');
    const kept = await page.inputValue('#fen');
    const stillThinking = await thinking(page);
    await waitMoves(page, 2);
    const keptAfterBot = await page.inputValue('#fen');
    record('invalid FEN keeps input and bot', kept === 'not a fen' && stillThinking && keptAfterBot === 'not a fen', `kept="${kept}" thinking=${stillThinking} afterBot="${keptAfterBot}"`);

    await page.click('[data-action="new"]');
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await page.$eval('details.fen-box', d => { d.open = true; });
    await page.fill('#fen', 'draft typed while bot thinks');
    await waitMoves(page, 2);
    const draft = await page.inputValue('#fen').catch(() => null);
    const open = await page.$eval('details.fen-box', d => d.open);
    record('unsaved FEN typing survives bot move', draft === 'draft typed while bot thinks' && open, `value="${draft}" open=${open}`);

    await page.click('[data-action="new"]');
    await setBudget(page, 3000);
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await page.$eval('details.fen-box', d => { d.open = true; });
    await page.fill('#fen', '3k5/9/7R1/9/9/9/9/9/9/4K4 w - - 0 1');
    await page.click('[data-action="import"]');
    await sleep(expectWasm ? 6000 : 4000);
    const editing = await page.$('#turn') !== null;
    record('valid FEN import cancels bot turn', editing && await moveCount(page) === 1, `editing=${editing} moves=${await moveCount(page)}`);
    await page.context().close();
  }

  // 6. Results: checkmate and no-legal-move without check.
  for (const [name, fen, move, reason] of [
    ['checkmate', '3k5/7R1/9/9/9/9/9/9/9/R3K4 w - - 0 1', ['a0', 'a9'], 'Chiếu hết'],
    ['no legal move without check', '3k5/9/7R1/9/9/9/9/9/9/4K4 w - - 0 1', ['h7', 'h8'], 'không còn nước hợp lệ'],
  ]) {
    const page = await openPage();
    await loadPractice(page, fen, { player: 'r', turn: 'r' });
    await page.click(`[data-square="${idx(move[0])}"]`); await page.click(`[data-square="${idx(move[1])}"]`);
    await sleep(500);
    const st = await status(page);
    record(`result: ${name}`, st.includes('Đỏ thắng') && st.includes(reason), `status="${st}"`);
    await page.click('[data-action="undo"]');
    const afterUndo = await status(page);
    record(`undo restores ongoing game after ${name}`, !afterUndo.includes('thắng') && await moveCount(page) === 0, `status="${afterUndo}"`);
    await page.context().close();
  }

  // 7. Engine failure then retry (only meaningful on the WASM path).
  if (expectWasm) {
    const context = await browser.newContext();
    await markTourSeen(context);
    await context.route('**/engine/stockfish.wasm', r => r.abort());
    const page = await context.newPage();
    await page.goto(base); await page.waitForSelector('.square');
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await page.waitForSelector('[data-action="retry"]', { timeout: 40000 });
    const err = await status(page);
    await page.click('[data-action="retry"]');
    await waitMoves(page, 2);
    const label = await page.textContent('.player-line small');
    record('engine failure shows error and retry uses basic bot', label.includes('Bot cơ bản'), `error="${err}" label="${label}"`);
    await context.close();
  }

  // 8. Narrow touch screen.
  {
    const page = await openPage({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: process.env.BROWSER !== 'firefox', deviceScaleFactor: 2 });
    const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    const cell = await page.$eval(`[data-square="${idx('h2')}"]`, e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    await page.tap(`[data-square="${idx('h2')}"]`); await page.tap(`[data-square="${idx('e2')}"]`);
    await waitMoves(page, 2);
    record('360px: no horizontal scroll, touch move works', width[0] <= width[1], `scrollWidth=${width[0]} innerWidth=${width[1]} square=${cell}`);
    await page.context().close();
  }

  // 9. Keyboard: focus stays on the activated control after re-render.
  {
    const page = await openPage();
    await page.focus(`[data-square="${idx('h2')}"]`);
    await page.keyboard.press('Enter');
    const focused = await page.evaluate(() => document.activeElement?.dataset?.square ?? document.activeElement?.tagName);
    await page.keyboard.press('Tab');
    const next = await page.evaluate(() => document.activeElement?.dataset?.square ?? document.activeElement?.tagName);
    record('keyboard focus survives re-render', focused === String(idx('h2')), `focused=${focused} afterTab=${next}`);
    await page.context().close();
  }

  // 11. First-run tour: welcome on first visit, skip at once, never again; bot resumes on close.
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
    await page.goto(base); await page.waitForSelector('.tour');
    const welcome = await page.isVisible('.tour-card');
    await page.click('[data-tour="skip"]');
    const cleared = await page.$('.tour') === null && await page.$('[inert]') === null;
    await page.reload(); await page.waitForSelector('.square'); await sleep(400);
    const notAgain = await page.$('.tour') === null;
    const stored = await page.evaluate(() => localStorage.getItem('qfa.tour:v1'));
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await waitMoves(page, 2);
    record('tour: welcome, one-click skip, not shown again, board usable', welcome && cleared && notAgain && stored === 'skipped' && page.errors.length === 0, `welcome=${welcome} cleared=${cleared} notAgain=${notAgain} stored=${stored}`);
    await context.close();
  }
  {
    const page = await openPage();
    await setBudget(page, 3000);
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await sleep(300);
    const wasThinking = await thinking(page);
    await page.click('[data-action="help"]');
    await page.click('.help-dialog [value="tour"]');
    await page.waitForSelector('.tour-card');
    const progress = await page.textContent('.tour-progress');
    const paused = !(await thinking(page));
    const focusInCard = await page.evaluate(() => document.activeElement?.closest('.tour-card') !== null);
    let steps = 0;
    while (await page.$('[data-tour="next"]') && steps < 10) { steps++; await page.click('[data-tour="next"]'); await sleep(60); }
    const gone = await page.$('.tour') === null && await page.$('[inert]') === null;
    await waitMoves(page, 2, 20000);
    const completed = await page.evaluate(() => localStorage.getItem('qfa.tour:v1'));
    record('tour from help: pauses bot, keyboard focus in card, completes, bot resumes once', wasThinking && paused && focusInCard && gone && await moveCount(page) === 2 && completed === 'completed',
      `progress="${progress}" steps=${steps} paused=${paused} focus=${focusInCard} gone=${gone} moves=${await moveCount(page)} stored=${completed}`);
    await page.click('[data-action="help"]');
    await page.click('.help-dialog [value="tour"]');
    await page.waitForSelector('.tour-card');
    await page.keyboard.press('Escape');
    const escaped = await page.$('.tour') === null;
    record('tour: Escape closes and returns control', escaped && page.errors.length === 0, `escaped=${escaped}`);
    await page.context().close();
  }

  // 12. Blocked localStorage: app works, welcome shows once per session only.
  {
    const context = await browser.newContext();
    await context.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
    const page = await context.newPage();
    page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
    await page.goto(base); await page.waitForSelector('.tour');
    await page.keyboard.press('Escape');
    await page.click('[data-action="help"]'); await page.keyboard.press('Escape');
    const noRepeat = await page.$('.tour') === null;
    await page.click(`[data-square="${idx('h2')}"]`); await page.click(`[data-square="${idx('e2')}"]`);
    await waitMoves(page, 2);
    record('blocked localStorage: no crash, no repeated welcome, game playable', noRepeat && page.errors.length === 0, `errors=${page.errors.length}`);
    await context.close();
  }

  // 13. Sound settings persist across reload; reduced motion keeps the game responsive.
  {
    const page = await openPage();
    await page.click('[data-action="sound"]');
    await page.click('.sound-panel [data-sound="toggle"]');
    const label = await page.getAttribute('[data-action="sound"]', 'aria-label');
    await page.reload(); await page.waitForSelector('.square');
    const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('qfa.audio:v1') || '{}').muted);
    const labelAfter = await page.getAttribute('[data-action="sound"]', 'aria-label');
    record('sound: mute persists across reload', persisted === true && /tắt/.test(labelAfter), `label="${label}" after="${labelAfter}"`);
    await page.context().close();
    const reduced = await openPage({ reducedMotion: 'reduce' });
    await reduced.click(`[data-square="${idx('h2')}"]`); await reduced.click(`[data-square="${idx('e2')}"]`);
    const moved = await reduced.$eval(`[data-square="${idx('e2')}"] .piece`, e => e.getAnimations().every(a => !JSON.stringify(a.effect.getKeyframes()).includes('translate')));
    await waitMoves(reduced, 2);
    record('reduced motion: no travel animation, bot still replies', moved && reduced.errors.length === 0);
    await reduced.context().close();
  }

  // 10. Distributed license/source assets are reachable on this host.
  {
    const page = await openPage();
    const links = await page.$$eval('footer a', as => as.map(a => a.href));
    const checks = [];
    for (const url of [...links, new URL('engine/fairy-stockfish-source-b2e693ef.tar.gz', base).href, new URL('engine/AUTHORS', base).href]) {
      const r = await page.request.get(url); checks.push(`${url.split('/').pop()}=${r.status()}`);
    }
    record('license and source assets served', checks.every(c => c.endsWith('=200')), checks.join(' '));
    await page.context().close();
  }
} catch (error) {
  record('run aborted', false, error.message.split('\n')[0]);
} finally {
  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exitCode = failed.length ? 1 : 0;
}
