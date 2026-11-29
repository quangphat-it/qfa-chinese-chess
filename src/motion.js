// Board feedback motion. The app re-renders #app from state on every change, which would restart
// any CSS animation, so effects live here with their start time and are re-applied after each render
// at the elapsed offset. Effects never touch game state: the board already shows the final position
// and an effect only decorates it, so cancelling one at any point is always safe.
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
// Must match `.square.selected .piece` in style.css: the effect ends exactly on the CSS state.
export const PIECE_LIFT = 'translateY(-4%) scale(1.04)';
const SELECT_MS = 120, TARGET_MS = 140, CAPTURE_MS = 220, CHECK_MS = 520, RESULT_MS = 2400;

export function slideDuration(from, to) {
  const distance = Math.hypot(from % 9 - to % 9, Math.floor(from / 9) - Math.floor(to / 9));
  return Math.round(Math.min(280, 150 + distance * 16));
}

const RECIPES = {
  select: { duration: () => SELECT_MS, run(ctx, { square }) {
    const piece = ctx.piece(square);
    if (piece && !ctx.reduced) ctx.animate(piece, [{ transform: 'none' }, { transform: PIECE_LIFT }], { duration: SELECT_MS, easing: EASE_OUT });
  } },
  targets: { duration: () => TARGET_MS, run(ctx) {
    for (const marker of ctx.root.querySelectorAll('.marker')) {
      ctx.animate(marker, ctx.reduced ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: TARGET_MS, easing: EASE_OUT });
    }
  } },
  move: { duration: ({ from, to, captured }) => slideDuration(from, to) + (captured ? CAPTURE_MS : 0), run(ctx, { from, to, captured }) {
    const piece = ctx.piece(to), fromSquare = ctx.square(from), toSquare = ctx.square(to);
    if (!piece || !fromSquare || !toSquare) return;
    const slide = slideDuration(from, to);
    if (captured) ctx.ghost(toSquare, captured, ctx.reduced
      ? { frames: [{ opacity: 1 }, { opacity: 0 }], options: { duration: CAPTURE_MS } }
      // The captured piece stays visible until the attacker lands, then drops away under it.
      : { frames: [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.72) translateY(6%)' }], options: { duration: CAPTURE_MS, delay: slide * 0.7 } });
    if (ctx.reduced) { ctx.animate(piece, [{ opacity: 0.35 }, { opacity: 1 }], { duration: SELECT_MS }); return; }
    const a = fromSquare.getBoundingClientRect(), b = toSquare.getBoundingClientRect();
    const offset = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
    toSquare.classList.add('moving');
    const frames = captured
      ? [{ transform: `${offset} scale(1.06)` }, { transform: 'scale(1.06)', offset: 0.8 }, { transform: 'scale(.97)', offset: 0.9 }, { transform: 'none' }]
      : [{ transform: `${offset} scale(1.05)` }, { transform: 'none' }];
    ctx.animate(piece, frames, { duration: slide, easing: EASE_OUT }).finished.then(() => toSquare.classList.remove('moving'), () => {});
  } },
  check: { duration: ({ delay }) => delay + CHECK_MS * 2, run(ctx, { king, delay }) {
    const square = ctx.square(king);
    if (!square) return;
    // Two pulses then the static ring from CSS stays: noticeable, never a continuous flash.
    ctx.ghost(square, null, ctx.reduced
      ? { frames: [{ opacity: 0 }, { opacity: 0.9 }, { opacity: 0 }], options: { duration: CHECK_MS, delay } }
      : { frames: [{ opacity: 0.9, transform: 'scale(.85)' }, { opacity: 0, transform: 'scale(1.45)' }], options: { duration: CHECK_MS, delay, iterations: 2, easing: EASE_OUT } }, 'check-ring');
  } },
  result: { duration: ({ delay }) => delay + RESULT_MS, run(ctx, { delay }) {
    const banner = ctx.root.querySelector('.result-banner');
    if (!banner) return;
    const lift = ctx.reduced ? 'none' : 'translateY(12px) scale(.97)';
    ctx.animate(banner, [
      { opacity: 0, transform: lift }, { opacity: 1, transform: 'none', offset: 0.12 },
      { opacity: 1, transform: 'none', offset: 0.85 }, { opacity: 0, transform: 'none' },
    ], { duration: RESULT_MS, delay, easing: EASE_OUT });
  } },
};

export function createMotion({ now = () => performance.now(), reducedMotion = defaultReducedMotion } = {}) {
  let effects = [], running = [], ghosts = [];

  function cancelRunning() {
    for (const animation of running) animation.cancel();
    for (const ghost of ghosts) ghost.remove();
    running = []; ghosts = [];
  }

  return {
    get pending() { return effects.map(effect => effect.kind); },
    get reduced() { return reducedMotion(); },
    play(kind, data = {}) {
      const recipe = RECIPES[kind];
      if (!recipe) throw new Error(`Unknown motion effect: ${kind}`);
      effects = effects.filter(effect => effect.kind !== kind);
      effects.push({ kind, data, startedAt: now(), duration: recipe.duration(data) });
    },
    drop(...kinds) { effects = effects.filter(effect => !kinds.includes(effect.kind)); },
    // Undo, reset, new game, flip and resize call this so no stale effect lands on the new position.
    clear() { effects = []; cancelRunning(); },
    apply(root) {
      cancelRunning();
      const time = now();
      effects = effects.filter(effect => time - effect.startedAt < effect.duration);
      if (!effects.length) return;
      const reduced = reducedMotion();
      for (const effect of effects) {
        const elapsed = time - effect.startedAt;
        RECIPES[effect.kind].run(context(root, reduced, elapsed), effect.data);
      }
    },
  };

  function context(root, reduced, elapsed) {
    const animate = (element, frames, options) => {
      const animation = element.animate(frames, { fill: 'both', ...options });
      animation.currentTime = elapsed;
      running.push(animation);
      return animation;
    };
    return {
      root, reduced, animate,
      square: index => root.querySelector(`[data-square="${index}"]`),
      piece: index => root.querySelector(`[data-square="${index}"] .piece`),
      ghost(square, glyph, { frames, options }, className = 'piece ghost') {
        const ghost = root.ownerDocument.createElement('span');
        ghost.className = glyph ? `${className}${glyph.red ? ' red' : ''}` : className;
        ghost.setAttribute('aria-hidden', 'true');
        if (glyph) ghost.textContent = glyph.text;
        square.appendChild(ghost);
        ghosts.push(ghost);
        animate(ghost, frames, options).finished.then(() => ghost.remove(), () => {});
      },
    };
  }
}

function defaultReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}
