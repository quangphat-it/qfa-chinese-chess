import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFen, applyMove, INITIAL_FEN } from '../src/rules.js';
import { describeMove, soundFor } from '../src/game-events.js';
import { createStorage } from '../src/storage.js';
import { createSound } from '../src/audio.js';
import { createMotion, slideDuration } from '../src/motion.js';
import { tourTransition } from '../src/tour.js';

const event = (fen, move) => { const before = parseFen(fen); return describeMove(before, move, applyMove(before, move)); };

test('a plain move, a capture, a check and a mate each map to one sound with the documented priority', () => {
  assert.equal(soundFor(event(INITIAL_FEN, 'h2e2'), 'r'), 'move');
  const capture = event(INITIAL_FEN, 'b2b9');
  assert.equal(capture.captured, 'n');
  assert.equal(soundFor(capture, 'r'), 'capture');
  const check = event('3k5/9/9/9/9/9/9/9/9/R4K3 w - - 0 1', 'a0d0');
  assert.equal(check.check, true);
  assert.equal(check.checkedKing, 3 + 9 * 9);
  assert.equal(soundFor(check, 'r'), 'check');
  const mate = event('3k5/7R1/9/9/9/9/9/9/9/R3K4 w - - 0 1', 'a0a9');
  assert.equal(mate.check, false, 'a finished game reports the result, not a check');
  assert.equal(soundFor(mate, 'r'), 'win');
  assert.equal(soundFor(mate, 'b'), 'lose');
});

test('storage keeps working in memory when localStorage throws', () => {
  const blocked = createStorage(() => { throw new DOMException('denied', 'SecurityError'); });
  assert.equal(blocked.get('k'), null);
  assert.equal(blocked.set('k', 'v'), false);
  assert.equal(blocked.get('k'), 'v');
  const quota = createStorage(() => ({ getItem() { throw new Error('x'); }, setItem() { throw new Error('quota'); } }));
  assert.equal(quota.set('k', '1'), false);
  assert.equal(quota.get('k'), '1');
  assert.deepEqual(createStorage(() => ({ getItem: () => '{bad json', setItem() {} })).getJson('k', { a: 1 }), { a: 1 });
});

function fakeAudioContext() {
  const log = { sources: [], created: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = extra => ({ connect() {}, ...extra });
  const source = () => {
    const s = node({ frequency: param(), started: false, stopped: false, start() { s.started = true; }, stop(when) { if (when === undefined) { s.stopped = true; s.onended?.(); } } });
    log.sources.push(s); return s;
  };
  const ctx = {
    state: 'running', currentTime: 1, sampleRate: 8000, destination: {},
    resume: () => Promise.resolve(),
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createBuffer: (_, length) => ({ getChannelData: () => new Float32Array(length) }),
    createBufferSource: source, createOscillator: source,
  };
  return { log, create: () => { log.created++; return ctx; }, ctx };
}

test('audio waits for a user gesture, respects mute, caps voices and stops on demand', () => {
  const audio = fakeAudioContext(), storage = createStorage(() => null);
  const sound = createSound({ storage, createContext: audio.create, random: () => 0.5 });
  assert.equal(sound.play('move'), false, 'nothing plays before unlock');
  assert.equal(audio.log.created, 0);
  sound.unlock();
  assert.equal(sound.play('move'), true);
  for (let i = 0; i < 6; i++) sound.play('capture');
  assert.equal(sound.activeVoices, 4);
  sound.stopAll();
  assert.equal(sound.activeVoices, 0);
  assert.ok(audio.log.sources.filter(s => s.stopped).length > 0);
  sound.setMuted(true);
  assert.equal(sound.play('check'), false);
  assert.throws(() => sound.play('fanfare'), /Unknown sound cue/);
});

test('audio settings persist and are clamped; a missing Web Audio API never throws into the game', () => {
  const storage = createStorage(() => null);
  createSound({ storage, createContext: fakeAudioContext().create }).setVolume(4);
  const restored = createSound({ storage, createContext: fakeAudioContext().create });
  assert.deepEqual(restored.settings, { muted: false, volume: 1 });
  const broken = createSound({ storage, createContext: () => { throw new Error('no audio'); } });
  assert.equal(broken.unlock(), false);
  assert.equal(broken.play('move'), false);
  assert.match(broken.lastError.message, /no audio/);
});

test('audio ignores a context the browser keeps suspended', () => {
  const audio = fakeAudioContext();
  audio.ctx.state = 'suspended';
  const sound = createSound({ storage: createStorage(() => null), createContext: audio.create });
  sound.unlock();
  assert.equal(sound.play('move'), false);
});

function fakeBoard() {
  const animations = [];
  const element = (name) => ({
    name, children: [], classList: { add() {}, remove() {} },
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    appendChild(child) { this.children.push(child); child.parent = this; },
    animate(frames, options) {
      const animation = { name, frames, options, currentTime: 0, cancelled: false, cancel() { animation.cancelled = true; }, finished: new Promise(() => {}) };
      animations.push(animation); return animation;
    },
  });
  const squares = new Map(), pieces = new Map();
  const root = {
    ownerDocument: { createElement: () => ({ ...element('ghost'), setAttribute() {}, remove() { this.removed = true; } }) },
    querySelector(selector) {
      const match = selector.match(/data-square="(\d+)"\](.*)/);
      if (!match) return null;
      const map = match[2] ? pieces : squares, key = match[1];
      if (!map.has(key)) map.set(key, element(`${match[2] ? 'piece' : 'square'}-${key}`));
      return map.get(key);
    },
    querySelectorAll: () => [],
  };
  return { root, animations };
}

test('motion re-applies a running effect at its elapsed time and drops it once finished', () => {
  let now = 0;
  const motion = createMotion({ now: () => now, reducedMotion: () => false });
  const board = fakeBoard();
  motion.play('move', { from: 1, to: 19 });
  now = 50; motion.apply(board.root);
  const slide = board.animations.find(a => a.name === 'piece-19');
  assert.equal(slide.currentTime, 50);
  now = 100; motion.apply(board.root);
  assert.equal(slide.cancelled, true, 'the previous render\'s animation is cancelled before re-applying');
  assert.equal(board.animations.at(-1).currentTime, 100);
  now = slideDuration(1, 19) + 1; motion.apply(board.root);
  assert.deepEqual(motion.pending, []);
});

test('clearing motion cancels running animations and stale effects never replay', () => {
  let now = 0;
  const motion = createMotion({ now: () => now, reducedMotion: () => false });
  const board = fakeBoard();
  motion.play('move', { from: 1, to: 19, captured: { text: '馬', red: false } });
  motion.apply(board.root);
  const count = board.animations.length;
  assert.ok(count >= 2, 'slide and captured ghost');
  motion.clear();
  assert.ok(board.animations.every(a => a.cancelled));
  motion.apply(board.root);
  assert.equal(board.animations.length, count);
});

test('reduced motion swaps travel for a fade but keeps the feedback', () => {
  const motion = createMotion({ now: () => 0, reducedMotion: () => true });
  const board = fakeBoard();
  motion.play('move', { from: 1, to: 19 });
  motion.apply(board.root);
  const frames = board.animations[0].frames;
  assert.ok(frames.every(frame => !('transform' in frame)));
  assert.ok(frames.some(frame => 'opacity' in frame));
});

test('tour steps advance, go back, skip hidden targets and record how they ended', () => {
  const visible = new Set([0, 2, 3]);
  const options = { count: 4, isAvailable: i => visible.has(i) };
  let state = tourTransition({ phase: 'closed' }, 'welcome', options);
  assert.equal(state.phase, 'welcome');
  state = tourTransition(state, 'start', options);
  assert.deepEqual(state, { phase: 'step', index: 0 });
  state = tourTransition(state, 'next', options);
  assert.equal(state.index, 2, 'hidden step 1 is skipped');
  assert.equal(tourTransition(state, 'back', options).index, 0);
  state = tourTransition(tourTransition(state, 'next', options), 'next', options);
  assert.deepEqual(state, { phase: 'closed', index: -1, outcome: 'completed' });
  assert.equal(tourTransition({ phase: 'step', index: 2 }, 'skip', options).outcome, 'skipped');
  assert.equal(tourTransition({ phase: 'welcome' }, 'start', { count: 2, isAvailable: () => false }).outcome, 'completed');
});
