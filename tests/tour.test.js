import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOUR_KEY,
  createTour,
  tourTransition,
  tourStepProgress,
  computeTourPlacement,
  computeScrollDelta,
} from '../src/tour.js';
import { TOUR_STEPS, QUICK_GUIDE } from '../src/guide.js';
import { createStorage } from '../src/storage.js';

function overlaps(a, b) {
  return a.left < b.left + b.width
    && a.left + a.width > b.left
    && a.top < b.top + b.height
    && a.top + a.height > b.top;
}

test('tourTransition walks steps, skips hidden targets both ways, and records outcome', () => {
  const visible = new Set([1, 3, 4]);
  const opts = { count: 6, isAvailable: i => visible.has(i) };

  let s = tourTransition({ phase: 'closed', index: -1 }, 'welcome', opts);
  assert.deepEqual(s, { phase: 'welcome', index: -1 });

  s = tourTransition(s, 'start', opts);
  assert.deepEqual(s, { phase: 'step', index: 1 });

  assert.deepEqual(tourTransition(s, 'back', opts), s, 'back on first visible step stays put');

  s = tourTransition(s, 'next', opts);
  assert.deepEqual(s, { phase: 'step', index: 3 }, 'hidden step 2 is skipped forward');

  assert.deepEqual(tourTransition(s, 'back', opts), { phase: 'step', index: 1 }, 'hidden step 2 is skipped backward');

  s = tourTransition(s, 'next', opts);
  assert.deepEqual(s, { phase: 'step', index: 4 });

  s = tourTransition(s, 'next', opts);
  assert.deepEqual(s, { phase: 'closed', index: -1, outcome: 'completed' }, 'hidden step 5 completes tour');

  assert.deepEqual(tourTransition({ phase: 'welcome', index: -1 }, 'skip', opts), { phase: 'closed', index: -1, outcome: 'skipped' });
  assert.deepEqual(tourTransition({ phase: 'step', index: 3 }, 'skip', opts), { phase: 'closed', index: -1, outcome: 'skipped' });
  assert.deepEqual(tourTransition({ phase: 'closed', index: -1 }, 'start', { count: 3, isAvailable: () => false }), { phase: 'closed', index: -1, outcome: 'completed' });
  assert.throws(() => tourTransition({ phase: 'welcome', index: -1 }, 'bogus', opts), /Unknown tour action/);
});

test('tourStepProgress computes continuous 1-based numbering without gaps', () => {
  const all = { count: 6, isAvailable: () => true };
  assert.deepEqual(tourStepProgress(0, all), { current: 1, total: 6, isFirst: true, isLast: false });
  assert.deepEqual(tourStepProgress(5, all), { current: 6, total: 6, isFirst: false, isLast: true });

  // Setup mode hides step 1 ([data-tour="setup"]): remaining 5 steps number 1/5..5/5.
  const withoutSetup = { count: 6, isAvailable: i => i !== 1 };
  assert.deepEqual(tourStepProgress(0, withoutSetup), { current: 1, total: 5, isFirst: true, isLast: false });
  assert.deepEqual(tourStepProgress(2, withoutSetup), { current: 2, total: 5, isFirst: false, isLast: false });
  assert.deepEqual(tourStepProgress(5, withoutSetup), { current: 5, total: 5, isFirst: false, isLast: true });
});

test('computeTourPlacement places card beside tall desktop board without covering it', () => {
  const targetRect = { left: 180, top: 140, right: 760, bottom: 780, width: 580, height: 640 };
  const result = computeTourPlacement({
    targetRect,
    cardSize: { width: 360, height: 190 },
    viewport: { width: 1440, height: 900 },
  });
  assert.equal(result.placement, 'right');
  assert.equal(overlaps(result.card, result.spot), false, 'card must not overlap spotlight');
  assert.ok(result.card.left >= result.spot.left + result.spot.width);
  assert.ok(result.card.left + result.card.width <= 1440 - 12);
});

test('computeTourPlacement picks left for tall target on right edge, top for bottom target, bottom for top target', () => {
  const rightTall = computeTourPlacement({
    targetRect: { left: 960, top: 120, right: 1380, bottom: 780, width: 420, height: 660 },
    cardSize: { width: 360, height: 200 },
    viewport: { width: 1440, height: 900 },
  });
  assert.equal(rightTall.placement, 'left');
  assert.equal(overlaps(rightTall.card, rightTall.spot), false);

  const bottomTarget = computeTourPlacement({
    targetRect: { left: 200, top: 800, right: 760, bottom: 852, width: 560, height: 52 },
    cardSize: { width: 360, height: 180 },
    viewport: { width: 1440, height: 900 },
  });
  assert.equal(bottomTarget.placement, 'top');
  assert.equal(overlaps(bottomTarget.card, bottomTarget.spot), false);

  const topRightTarget = computeTourPlacement({
    targetRect: { left: 1200, top: 16, right: 1380, bottom: 60, width: 180, height: 44 },
    cardSize: { width: 360, height: 170 },
    viewport: { width: 1440, height: 900 },
  });
  assert.equal(topRightTarget.placement, 'bottom');
  assert.equal(overlaps(topRightTarget.card, topRightTarget.spot), false);
  assert.ok(topRightTarget.card.left + topRightTarget.card.width <= 1440 - 12);
});

test('computeTourPlacement never overflows a 360 px screen', () => {
  const viewport = { width: 360, height: 640 };
  const cases = [
    { left: 12, top: 80, right: 348, bottom: 130, width: 336, height: 50 },
    { left: 240, top: 12, right: 348, bottom: 56, width: 108, height: 44 },
    { left: 12, top: 40, right: 348, bottom: 480, width: 336, height: 440 },
    { left: 12, top: 560, right: 348, bottom: 616, width: 336, height: 56 },
  ];
  for (const targetRect of cases) {
    const { card, spot } = computeTourPlacement({ targetRect, cardSize: { width: 360, height: 190 }, viewport });
    assert.ok(card.left >= 12, `left ${card.left} inside margin`);
    assert.ok(card.left + card.width <= viewport.width - 12, `right ${card.left + card.width} inside 360 px`);
    assert.ok(card.top >= 12, `top ${card.top} inside margin`);
    assert.ok(card.top + card.height <= viewport.height - 12, `bottom ${card.top + card.height} inside viewport`);
    assert.equal(overlaps(card, spot), false);
  }
});

test('computeScrollDelta skips scrolling when target and card already fit, scrolls when offscreen', () => {
  const viewport = { width: 1440, height: 900 };
  const visibleBoard = { left: 180, top: 140, right: 760, bottom: 780, width: 580, height: 640 };
  assert.equal(computeScrollDelta({ targetRect: visibleBoard, cardSize: { width: 360, height: 190 }, viewport }), 0);

  const mobile = { width: 375, height: 812 };
  const belowFold = { left: 12, top: 920, right: 363, bottom: 970, width: 351, height: 50 };
  assert.ok(computeScrollDelta({ targetRect: belowFold, cardSize: { width: 351, height: 180 }, viewport: mobile }) > 0);

  const aboveFold = { left: 12, top: -300, right: 363, bottom: -250, width: 351, height: 50 };
  assert.ok(computeScrollDelta({ targetRect: aboveFold, cardSize: { width: 351, height: 180 }, viewport: mobile }) < 0);
});

test('a tall board on a 360 px screen leaves room for a compact card without overlap', () => {
  const targetRect = { left: 12, top: 18, right: 348, bottom: 398, width: 336, height: 380 };
  const cardSize = { width: 336, height: 252 };
  const viewport = { width: 360, height: 640 };
  const { spot, card } = computeTourPlacement({ targetRect, cardSize, viewport });

  assert.equal(card.height, 210);
  assert.equal(card.top + card.height, viewport.height - 12);
  assert.equal(overlaps(card, spot), false);
});

test('scroll makes room for the card when a tall target cannot fully fit beside it', () => {
  const targetRect = { left: 12, top: 18, right: 348, bottom: 398, width: 336, height: 380 };
  const cardSize = { width: 336, height: 184 };
  const viewport = { width: 360, height: 568 };
  const delta = computeScrollDelta({ targetRect, cardSize, viewport });
  const scrolledTarget = { ...targetRect, top: targetRect.top - delta, bottom: targetRect.bottom - delta };
  const { spot, card } = computeTourPlacement({ targetRect: scrolledTarget, cardSize, viewport });

  assert.equal(card.height, cardSize.height);
  assert.equal(overlaps(card, spot), false);
  assert.ok(scrolledTarget.bottom > 0);
});

test('TOUR_KEY and storage memory fallback prevent re-showing when localStorage throws', () => {
  assert.equal(TOUR_KEY, 'qfa.tour:v1');
  const storage = createStorage(() => { throw new DOMException('blocked', 'SecurityError'); });
  const tour = createTour({ document: {}, storage });
  assert.equal(tour.shouldAutoStart(), true);
  storage.set(TOUR_KEY, 'skipped');
  assert.equal(tour.shouldAutoStart(), false);
});

test('only absent storage opens the welcome automatically', () => {
  const storage = createStorage(() => null);
  const tour = createTour({ document: {}, storage });
  assert.equal(tour.shouldAutoStart(), true);
  for (const value of ['', 'completed', 'skipped']) {
    storage.set(TOUR_KEY, value);
    assert.equal(tour.shouldAutoStart(), false, JSON.stringify(value));
  }
});

test('guide copy covers all 6 tour targets and quick guide sections', () => {
  assert.equal(TOUR_STEPS.length, 6);
  assert.deepEqual(
    TOUR_STEPS.map(s => s.target),
    ['[data-tour="modes"]', '[data-tour="setup"]', '[data-tour="board"]', '[data-tour="fen"]', '[data-tour="actions"]', '[data-tour="sound"]'],
  );
  for (const step of TOUR_STEPS) {
    assert.ok(step.title.length > 0 && step.body.length > 0);
  }
  assert.equal(QUICK_GUIDE.length, 7);
  for (const [title, body] of QUICK_GUIDE) {
    assert.ok(title.length > 0 && body.length > 0);
  }
});
