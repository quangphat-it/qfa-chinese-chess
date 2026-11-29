// First-run welcome and guided tour. The DOM lives outside #app so app re-renders never rebuild it;
// targets are looked up by selector every time because #app replaces its elements on render.
export const TOUR_KEY = 'qfa.tour:v1';
const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const CARD_MAX_WIDTH = 360;
const SPOT_PAD = 6;
const CARD_GAP = 14;
const VIEW_MARGIN = 12;

const clamp = (value, min, max) => (min > max ? min : Math.min(Math.max(value, min), max));

// Pure step logic, kept apart from the DOM so the lifecycle can be unit tested.
export function tourTransition(state, action, { count, isAvailable }) {
  const seek = (from, direction) => {
    for (let i = from; i >= 0 && i < count; i += direction) if (isAvailable(i)) return i;
    return -1;
  };
  const closed = outcome => ({ phase: 'closed', index: -1, outcome });
  switch (action) {
    case 'welcome': return { phase: 'welcome', index: -1 };
    case 'start': { const index = seek(0, 1); return index < 0 ? closed('completed') : { phase: 'step', index }; }
    case 'next': { const index = seek(state.index + 1, 1); return index < 0 ? closed('completed') : { phase: 'step', index }; }
    case 'back': { const index = seek(state.index - 1, -1); return index < 0 ? state : { phase: 'step', index }; }
    case 'skip': return closed('skipped');
    default: throw new Error(`Unknown tour action: ${action}`);
  }
}

// Computes visible step numbering (1-based) so hidden steps never leave gaps in "Bước X/Y".
export function tourStepProgress(index, { count, isAvailable }) {
  let current = 0, total = 0;
  for (let i = 0; i < count; i++) {
    if (!isAvailable(i)) continue;
    total++;
    if (i <= index) current++;
  }
  return { current, total, isFirst: current <= 1, isLast: current >= total };
}

// Pure placement math for the spotlight cutout and tour card.
// Tries bottom, top, right, left in order so the card never covers the explained element when space exists,
// and always clamps inside the viewport so it never overflows a 360 px screen.
export function computeTourPlacement({ targetRect, cardSize, viewport, pad = SPOT_PAD, gap = CARD_GAP, margin = VIEW_MARGIN }) {
  const width = Math.min(cardSize.width, Math.max(0, viewport.width - margin * 2));
  const height = cardSize.height;
  const spot = {
    left: Math.round(targetRect.left - pad),
    top: Math.round(targetRect.top - pad),
    width: Math.round(targetRect.width + pad * 2),
    height: Math.round(targetRect.height + pad * 2),
  };
  const spotRight = spot.left + spot.width;
  const spotBottom = spot.top + spot.height;
  const maxLeft = viewport.width - width - margin;
  const maxTop = viewport.height - height - margin;
  const centerX = clamp(targetRect.left + targetRect.width / 2 - width / 2, margin, maxLeft);
  const centerY = clamp(targetRect.top + targetRect.height / 2 - height / 2, margin, maxTop);

  let placement, top, left;
  if (spotBottom + gap + height <= viewport.height - margin) {
    placement = 'bottom';
    top = spotBottom + gap;
    left = centerX;
  } else if (spot.top - gap - height >= margin) {
    placement = 'top';
    top = spot.top - gap - height;
    left = centerX;
  } else if (spotRight + gap + width <= viewport.width - margin) {
    placement = 'right';
    top = centerY;
    left = spotRight + gap;
  } else if (spot.left - gap - width >= margin) {
    placement = 'left';
    top = centerY;
    left = spot.left - gap - width;
  } else {
    placement = 'inset';
    const spaceAbove = spot.top;
    const spaceBelow = viewport.height - spotBottom;
    top = spaceAbove > spaceBelow ? margin : clamp(maxTop, margin, viewport.height - margin);
    left = centerX;
  }

  return {
    placement,
    spot,
    card: {
      top: Math.round(clamp(top, margin, maxTop)),
      left: Math.round(clamp(left, margin, maxLeft)),
      width: Math.round(width),
    },
  };
}

// Returns the vertical scroll delta needed to bring the target and a non-overlapping card into view.
export function computeScrollDelta({ targetRect, cardSize, viewport, pad = SPOT_PAD, gap = CARD_GAP, margin = VIEW_MARGIN }) {
  const spotTop = targetRect.top - pad;
  const spotBottom = targetRect.bottom + pad;
  const inView = spotTop >= margin && spotBottom <= viewport.height - margin;
  if (inView) {
    const { placement } = computeTourPlacement({ targetRect, cardSize, viewport, pad, gap, margin });
    if (placement !== 'inset') return 0;
  }
  const totalHeight = targetRect.height + pad * 2 + gap + cardSize.height + margin * 2;
  const desiredTop = totalHeight <= viewport.height
    ? Math.max(margin + pad, (viewport.height - (targetRect.height + pad * 2 + gap + cardSize.height)) / 2 + pad)
    : margin + pad;
  const delta = targetRect.top - desiredTop;
  return Math.abs(delta) > 1 ? Math.round(delta) : 0;
}

export function createTour({ document, steps, storage, onOpen, onClose, fallbackFocus = () => {} }) {
  const window = document.defaultView;
  let state = { phase: 'closed', index: -1 }, root = null, opener = null, frame = 0;

  const isAvailable = index => Boolean(visibleTarget(steps[index]));
  function visibleTarget(step) {
    if (!step?.target) return null;
    const element = document.querySelector(step.target);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (window.getComputedStyle?.(element)?.visibility === 'hidden') return null;
    return element;
  }

  function open(phase) {
    if (state.phase !== 'closed') return;
    opener = document.activeElement;
    onOpen();
    root = build();
    document.body.appendChild(root);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('keydown', onKeydown, true);
    dispatch(phase);
  }

  function dispatch(action) {
    state = tourTransition(state, action, { count: steps.length, isAvailable });
    if (state.phase === 'closed') { finish(state.outcome); return; }
    show(true);
  }

  function finish(outcome) {
    if (storage.get(TOUR_KEY) !== 'completed') storage.set(TOUR_KEY, outcome);
    window.cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('keydown', onKeydown, true);
    root?.remove();
    root = null;
    const restore = opener;
    opener = null;
    onClose(outcome);
    const canRestore = restore
      && restore !== document.body
      && restore !== document.documentElement
      && restore.isConnected
      && !restore.disabled
      && !restore.closest?.('.tour')
      && !restore.closest?.('dialog:not([open])')
      && typeof restore.focus === 'function';
    if (canRestore) restore.focus({ preventScroll: true });
    else fallbackFocus();
  }

  function build() {
    const element = document.createElement('div');
    element.className = 'tour';
    element.innerHTML = `<div class="tour-backdrop"></div><div class="tour-spot" aria-hidden="true"></div>
      <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body" tabindex="-1">
        <p class="tour-progress"></p><h2 id="tour-title"></h2><p id="tour-body"></p><div class="tour-actions"></div></div>`;
    element.addEventListener('click', event => {
      const button = event.target.closest('[data-tour]');
      if (button) dispatch(button.dataset.tour);
    });
    return element;
  }

  function show(moveFocus) {
    const card = root.querySelector('.tour-card'), welcome = state.phase === 'welcome';
    const step = welcome ? null : steps[state.index];
    const progress = card.querySelector('.tour-progress');
    root.dataset.phase = state.phase;
    if (welcome) {
      progress.hidden = true;
      progress.textContent = '';
    } else {
      const info = tourStepProgress(state.index, { count: steps.length, isAvailable });
      progress.hidden = false;
      progress.textContent = `Bước ${info.current}/${info.total}`;
    }
    card.querySelector('#tour-title').textContent = welcome ? 'Chào mừng bạn!' : step.title;
    card.querySelector('#tour-body').textContent = welcome
      ? 'Một phút làm quen với bàn cờ, chế độ chơi và các nút luyện tập. Bạn có thể xem lại bất cứ lúc nào bằng nút Hướng dẫn.'
      : step.body;
    const last = !welcome && tourTransition(state, 'next', { count: steps.length, isAvailable }).phase === 'closed';
    const first = !welcome && tourTransition(state, 'back', { count: steps.length, isAvailable }).index === state.index;
    card.querySelector('.tour-actions').innerHTML = welcome
      ? '<button type="button" data-tour="skip">Bỏ qua</button><button type="button" class="primary" data-tour="start">Bắt đầu hướng dẫn</button>'
      : `<button type="button" data-tour="skip" class="tour-skip">Bỏ qua</button>${first ? '' : '<button type="button" data-tour="back">Quay lại</button>'}<button type="button" class="primary" data-tour="next">${last ? 'Hoàn tất' : 'Tiếp'}</button>`;
    card.classList.remove('entering');
    void card.offsetWidth;
    card.classList.add('entering');
    place(true);
    if (moveFocus) card.querySelector('.primary')?.focus({ preventScroll: true });
  }

  // Scrolls the target into view with room for the card, then positions spotlight and card.
  function place(scroll) {
    if (!root) return;
    const card = root.querySelector('.tour-card'), spot = root.querySelector('.tour-spot');
    if (state.phase === 'welcome') { card.removeAttribute('style'); spot.removeAttribute('style'); return; }
    const target = visibleTarget(steps[state.index]);
    if (!target) { dispatch('next'); return; }
    const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
    const cardWidth = Math.min(CARD_MAX_WIDTH, Math.max(0, viewport.width - VIEW_MARGIN * 2));
    card.style.width = `${cardWidth}px`;
    const cardSize = { width: cardWidth, height: card.offsetHeight };
    let rect = target.getBoundingClientRect();
    if (scroll) {
      const delta = computeScrollDelta({ targetRect: rect, cardSize, viewport });
      if (delta !== 0) { window.scrollBy(0, delta); rect = target.getBoundingClientRect(); }
    }
    const { spot: spotBox, card: cardBox } = computeTourPlacement({ targetRect: rect, cardSize, viewport });
    Object.assign(spot.style, {
      transform: `translate(${spotBox.left}px, ${spotBox.top}px)`,
      width: `${spotBox.width}px`,
      height: `${spotBox.height}px`,
    });
    Object.assign(card.style, {
      top: `${cardBox.top}px`,
      left: `${cardBox.left}px`,
      width: `${cardBox.width}px`,
    });
  }

  function onResize() { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(() => place(true)); }
  function onScroll() { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(() => place(false)); }

  function onKeydown(event) {
    if (!root) return;
    if (event.key === 'Escape') { event.preventDefault(); dispatch('skip'); return; }
    if (event.key !== 'Tab') return;
    const items = [...root.querySelectorAll(FOCUSABLE)];
    if (!items.length) { event.preventDefault(); root.querySelector('.tour-card')?.focus({ preventScroll: true }); return; }
    const index = items.indexOf(document.activeElement);
    const next = event.shiftKey ? (index <= 0 ? items.length - 1 : index - 1) : (index + 1) % items.length;
    event.preventDefault();
    items[next].focus();
  }

  return {
    get isOpen() { return state.phase !== 'closed'; },
    // Auto-start only when this browser has neither completed nor skipped the tour.
    shouldAutoStart: () => !storage.get(TOUR_KEY),
    welcome: () => open('welcome'),
    start: () => open('start'),
    skip: () => { if (state.phase !== 'closed') dispatch('skip'); },
    reposition: () => place(false),
  };
}
