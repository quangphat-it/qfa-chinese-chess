import assert from 'node:assert/strict';
import test from 'node:test';
import { createMotion, EASE_OUT, PIECE_LIFT, slideDuration } from '../src/motion.js';

function boardFixture() {
  const animations = [];
  const decorations = new Set();
  function element(left = 0, top = 0) {
    return {
      classList: new Set(),
      getBoundingClientRect: () => ({ left, top }),
      setAttribute() {},
      appendChild(child) { decorations.add(child); },
      remove() { decorations.delete(this); },
      animate(frames, options) {
        const { promise, resolve, reject } = Promise.withResolvers();
        const animation = {
          element: this, frames, options, finished: promise,
          finish: resolve,
          cancel() { this.cancelled = true; reject(new Error('Cancelled')); },
        };
        animations.push(animation);
        return animation;
      },
    };
  }
  const from = element(10, 30), to = element(40, 90), piece = element(), marker = element(), banner = element();
  to.classList.remove = name => to.classList.delete(name);
  to.classList.contains = name => to.classList.has(name);
  const selectors = new Map([
    ['[data-square="1"]', from], ['[data-square="19"]', to], ['[data-square="19"] .piece', piece],
    ['.result-banner', banner],
  ]);
  const root = {
    ownerDocument: { createElement: () => element() },
    querySelector: selector => selectors.get(selector),
    querySelectorAll: selector => selector === '.marker' ? [marker] : [],
  };
  return { root, from, to, piece, marker, banner, animations, decorations };
}

test('selection settles within 120 ms and replays its elapsed time on a replacement board', () => {
  let now = 0;
  const motion = createMotion({ now: () => now, reducedMotion: () => false });
  const first = boardFixture(), replacement = boardFixture();
  motion.play('select', { square: 19 });
  motion.play('targets');
  motion.apply(first.root);
  const [selection, targets] = first.animations;
  assert.equal(selection.element, first.piece);
  assert.equal(selection.options.duration, 120);
  assert.equal(selection.frames.at(-1).transform, PIECE_LIFT);
  assert.equal(targets.element, first.marker);

  now = 70;
  motion.apply(replacement.root);
  assert.ok(first.animations.every(animation => animation.cancelled));
  assert.ok(replacement.animations.every(animation => animation.currentTime === 70));
  motion.drop('select', 'targets');
  motion.apply(replacement.root);
  assert.ok(replacement.animations.every(animation => animation.cancelled));
  assert.equal(replacement.animations.length, 2);
  assert.deepEqual(motion.pending, []);
});

test('capture decelerates to the sound cue and re-renders only the ghost after landing', () => {
  let now = 0;
  const motion = createMotion({ now: () => now, reducedMotion: () => false });
  const first = boardFixture(), replacement = boardFixture();
  motion.play('move', { from: 1, to: 19, captured: { text: '馬', red: false } });
  motion.apply(first.root);
  const [capture, slide] = first.animations;
  assert.equal(capture.element.className, 'piece ghost black');
  assert.equal(capture.options.fill, 'backwards');
  assert.equal(slide.frames[0].transform, 'translate(-30px, -60px) scale(1.04)');
  assert.equal(slide.frames[0].easing, EASE_OUT);
  assert.equal(capture.options.delay, slide.options.duration * slide.frames[1].offset);
  assert.ok(first.to.classList.has('moving'));

  now = slideDuration(1, 19) + 10;
  replacement.from.getBoundingClientRect = () => assert.fail('the slide has expired');
  motion.apply(replacement.root);
  assert.equal(first.decorations.size, 0);
  assert.equal(first.to.classList.has('moving'), false);
  assert.equal(replacement.animations.length, 1);
  assert.equal(replacement.animations[0].currentTime, now);
  assert.equal(replacement.to.classList.has('moving'), false);

  now = capture.options.delay + capture.options.duration;
  motion.apply(replacement.root);
  assert.deepEqual(motion.pending, []);
  assert.equal(replacement.decorations.size, 0);
  assert.equal(replacement.animations.length, 1);
});

test('check and result start at landing, replay through their hold window, and clean up after finishing', async () => {
  let now = 0;
  const motion = createMotion({ now: () => now, reducedMotion: () => false });
  const board = boardFixture();
  board.to.classList.add('in-check');
  motion.play('check', { king: 19, delay: 170 });
  motion.play('result', { delay: 170 });
  motion.apply(board.root);
  const [check, result] = board.animations;
  assert.equal(check.element.className, 'check-ring');
  assert.equal(check.options.iterations, 2);
  assert.deepEqual([check.options.delay, result.options.delay], [170, 170]);
  assert.deepEqual([check.frames[0].opacity, result.frames[0].opacity], [0, 0]);
  assert.equal(result.element, board.banner);
  assert.equal(result.options.duration, 2400);
  assert.equal(result.frames[1].opacity, 1);
  assert.equal(result.frames.at(-1).opacity, 0);
  now = 180;
  motion.apply(board.root);
  const [freshCheck, freshResult] = board.animations.slice(2);
  assert.equal(freshCheck.currentTime, 180);
  assert.equal(freshResult.currentTime, 180);
  assert.equal(board.decorations.size, 1);
  freshCheck.finish();
  await freshCheck.finished;
  assert.equal(board.decorations.size, 0);

  now = 170 + 2400;
  motion.apply(board.root);
  assert.deepEqual(motion.pending, []);
  assert.equal(board.animations.length, 4);
});

test('a re-render after the check is resolved does not pulse the old square', () => {
  const motion = createMotion({ now: () => 0, reducedMotion: () => false });
  const board = boardFixture();
  board.to.classList.add('in-check');
  motion.play('check', { king: 19, delay: 170 });
  motion.apply(board.root);

  board.to.classList.remove('in-check');
  motion.apply(board.root);
  assert.equal(board.animations.length, 1);
  assert.equal(board.animations[0].cancelled, true);
  assert.equal(board.decorations.size, 0);
});

test('clear immediately cancels a move and removes all transient DOM state', async () => {
  const motion = createMotion({ now: () => 0, reducedMotion: () => false });
  const board = boardFixture();
  board.to.classList.add('in-check');
  motion.play('move', { from: 1, to: 19, captured: { text: '俥', red: true } });
  motion.play('check', { king: 19, delay: 170 });
  motion.play('result', { delay: 170 });
  motion.apply(board.root);
  assert.equal(board.animations[0].element.className, 'piece ghost red');
  assert.equal(board.decorations.size, 2);
  motion.clear();
  assert.ok(board.animations.every(animation => animation.cancelled));
  assert.equal(board.to.classList.has('moving'), false);
  assert.equal(board.decorations.size, 0);
  assert.deepEqual(motion.pending, []);
  motion.apply(board.root);
  assert.equal(board.animations.length, 4);
});

test('reduced motion gives every feedback recipe an opacity-only animation', () => {
  const motion = createMotion({ now: () => 0, reducedMotion: () => true });
  const board = boardFixture();
  board.to.classList.add('in-check');
  board.from.getBoundingClientRect = () => assert.fail('reduced motion has no slide');
  motion.play('select', { square: 19 });
  motion.play('targets');
  motion.play('move', { from: 1, to: 19, captured: { text: '馬', red: false } });
  motion.play('check', { king: 19, delay: 0 });
  motion.play('result', { delay: 0 });
  motion.apply(board.root);
  assert.equal(board.animations.length, 6);
  for (const { frames } of board.animations) {
    assert.ok(frames.every(frame => 'opacity' in frame && !('transform' in frame)));
  }
  assert.equal(board.animations[2].options.delay, 0);
  assert.equal(board.animations[4].options.iterations, 2);
  assert.equal(board.to.classList.has('moving'), false);
});
