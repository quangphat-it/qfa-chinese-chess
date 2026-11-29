// First-run welcome and guided tour. The DOM lives outside #app so app re-renders never rebuild it;
// targets are looked up by selector every time because #app replaces its elements on render.
export const TOUR_KEY = 'qfa.tour:v1';
const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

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

export function createTour({ document, steps, storage, onOpen, onClose, fallbackFocus = () => {} }) {
  const window = document.defaultView;
  let state = { phase: 'closed', index: -1 }, root = null, opener = null, frame = 0;

  const isAvailable = index => Boolean(visibleTarget(steps[index]));
  function visibleTarget(step) {
    const element = document.querySelector(step.target);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? element : null;
  }

  function open(phase) {
    if (state.phase !== 'closed') return;
    opener = document.activeElement;
    onOpen();
    root = build();
    document.body.appendChild(root);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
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
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll, true);
    root?.remove();
    root = null;
    onClose(outcome);
    if (opener?.isConnected && !opener.closest?.('.tour')) opener.focus({ preventScroll: true });
    else fallbackFocus();
    opener = null;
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
    element.addEventListener('keydown', onKeydown);
    return element;
  }

  function show(moveFocus) {
    const card = root.querySelector('.tour-card'), welcome = state.phase === 'welcome';
    const step = welcome ? null : steps[state.index];
    root.dataset.phase = state.phase;
    card.querySelector('.tour-progress').textContent = welcome ? 'Lần đầu ghé phòng luyện' : `Bước ${state.index + 1}/${steps.length}`;
    card.querySelector('#tour-title').textContent = welcome ? 'Chào mừng bạn!' : step.title;
    card.querySelector('#tour-body').textContent = welcome
      ? 'Một phút làm quen với bàn cờ, chế độ chơi và các nút luyện tập. Bạn có thể xem lại bất cứ lúc nào bằng nút Hướng dẫn.'
      : step.body;
    const last = !welcome && tourTransition(state, 'next', { count: steps.length, isAvailable }).phase === 'closed';
    const first = !welcome && tourTransition(state, 'back', { count: steps.length, isAvailable }).index === state.index;
    card.querySelector('.tour-actions').innerHTML = welcome
      ? '<button data-tour="skip">Bỏ qua</button><button class="primary" data-tour="start">Bắt đầu hướng dẫn</button>'
      : `<button data-tour="skip" class="tour-skip">Bỏ qua</button>${first ? '' : '<button data-tour="back">Quay lại</button>'}<button class="primary" data-tour="next">${last ? 'Hoàn tất' : 'Tiếp'}</button>`;
    card.classList.remove('entering');
    void card.offsetWidth;
    card.classList.add('entering');
    place(true);
    if (moveFocus) card.querySelector('.primary').focus({ preventScroll: true });
  }

  // Scrolls the target into view with room for the card, then positions spotlight and card.
  function place(scroll) {
    if (!root) return;
    const card = root.querySelector('.tour-card'), spot = root.querySelector('.tour-spot');
    if (state.phase === 'welcome') { card.removeAttribute('style'); spot.removeAttribute('style'); return; }
    const target = visibleTarget(steps[state.index]);
    if (!target) { dispatch('next'); return; }
    const gap = 14, margin = 12, viewHeight = window.innerHeight, viewWidth = document.documentElement.clientWidth;
    const width = Math.min(360, viewWidth - margin * 2);
    card.style.width = `${width}px`;
    const cardHeight = card.offsetHeight;
    let rect = target.getBoundingClientRect();
    if (scroll) {
      const fits = rect.height + gap + cardHeight + margin * 2 <= viewHeight;
      const desiredTop = fits ? Math.max(margin, (viewHeight - rect.height - gap - cardHeight) / 2) : margin;
      if (Math.abs(rect.top - desiredTop) > 1) { window.scrollBy(0, rect.top - desiredTop); rect = target.getBoundingClientRect(); }
    }
    const pad = 6;
    Object.assign(spot.style, { transform: `translate(${rect.left - pad}px, ${rect.top - pad}px)`, width: `${rect.width + pad * 2}px`, height: `${rect.height + pad * 2}px` });
    const below = rect.bottom + pad + gap, above = rect.top - pad - gap - cardHeight;
    let top;
    if (below + cardHeight <= viewHeight - margin) top = below;
    else if (above >= margin) top = above;
    // No room on either side: pin to the viewport edge away from the target's centre.
    else top = rect.top + rect.height / 2 > viewHeight / 2 ? margin : viewHeight - cardHeight - margin;
    const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - width / 2), viewWidth - width - margin);
    Object.assign(card.style, { top: `${Math.round(top)}px`, left: `${Math.round(left)}px` });
  }

  function onResize() { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(() => place(true)); }
  function onScroll() { window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(() => place(false)); }

  function onKeydown(event) {
    if (event.key === 'Escape') { event.preventDefault(); dispatch('skip'); return; }
    if (event.key !== 'Tab') return;
    const items = [...root.querySelectorAll(FOCUSABLE)];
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
