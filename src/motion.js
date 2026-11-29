// Board feedback motion. The app re-renders #app from state on every change, which would restart
// any CSS animation, so effects live here with their start time and are re-applied after each render
// at the elapsed offset. Effects never touch game state: the board already shows the final position
// and an effect only decorates it, so cancelling one at any point is always safe.
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
// Must match `.square.selected .piece` in style.css: the effect ends exactly on the CSS state.
export const PIECE_LIFT = 'translateY(-4%) scale(1.04)';
const SELECT_MS = 120, TARGET_MS = 140, CAPTURE_MS = 220, CHECK_MS = 520, RESULT_MS = 2400;
const LANDING = 0.8; // Matches the sound cue in feedback().
const CHECK_PEAK = 80 / CHECK_MS, CHECK_FADE = 220 / CHECK_MS;
const RESULT_ENTER = 160 / RESULT_MS, RESULT_EXIT = 1 - 220 / RESULT_MS;

export function slideDuration(from, to) {
  const distance = Math.hypot(from % 9 - to % 9, Math.floor(from / 9) - Math.floor(to / 9));
  return Math.round(Math.min(280, 150 + distance * 16));
}

const RECIPES = {
  select: { duration: () => SELECT_MS, run(ctx, { square }) {
    const piece = ctx.piece(square);
    if (!piece) return;
    const frames = ctx.reduced
      ? [{ opacity: .7 }, { opacity: 1 }]
      : [{ transform: 'none' }, { transform: PIECE_LIFT }];
    ctx.animate(piece, frames, { duration: SELECT_MS, easing: EASE_OUT });
  } },
  targets: { duration: () => TARGET_MS, run(ctx) {
    for (const marker of ctx.root.querySelectorAll('.marker')) {
      ctx.animate(marker, ctx.reduced ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: TARGET_MS, easing: EASE_OUT });
    }
  } },
  move: { duration: ({ from, to, captured }, reduced) => {
    if (reduced) return captured ? CAPTURE_MS : SELECT_MS;
    const slide = slideDuration(from, to);
    return captured ? slide * LANDING + CAPTURE_MS : slide;
  }, run(ctx, { from, to, captured }) {
    const piece = ctx.piece(to), toSquare = ctx.square(to);
    if (!piece || !toSquare) return;
    const slide = slideDuration(from, to);
    if (captured) {
      const frames = ctx.reduced
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8%) scale(.9)' }];
      ctx.ghost(toSquare, captured, frames, {
        duration: CAPTURE_MS, delay: ctx.reduced ? 0 : slide * LANDING, easing: EASE_OUT,
      });
    }
    if (ctx.reduced) {
      ctx.animate(piece, [{ opacity: .35 }, { opacity: 1 }], { duration: SELECT_MS, easing: EASE_OUT });
      return;
    }
    const fromSquare = ctx.square(from);
    if (!fromSquare || ctx.elapsed >= slide) return;
    const a = fromSquare.getBoundingClientRect(), b = toSquare.getBoundingClientRect();
    const offset = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
    toSquare.classList.add('moving');
    const frames = captured
      ? [{ transform: `${offset} scale(1.04)`, easing: EASE_OUT },
         { transform: 'scale(.97)', offset: LANDING, easing: EASE_OUT }, { transform: 'none' }]
      : [{ transform: `${offset} scale(1.04)`, easing: EASE_OUT }, { transform: 'none' }];
    ctx.animate(piece, frames, { duration: slide }, () => toSquare.classList.remove('moving'));
  } },
  check: { duration: ({ delay }) => delay + CHECK_MS * 2, run(ctx, { king, delay }) {
    const square = ctx.square(king);
    if (!square?.classList.contains('in-check')) return;
    // Each short pulse is followed by a pause. The static diamond remains visible.
    const frames = [
      { opacity: 0, easing: EASE_OUT }, { opacity: .9, offset: CHECK_PEAK, easing: EASE_OUT },
      { opacity: 0, offset: CHECK_FADE }, { opacity: 0 },
    ];
    if (!ctx.reduced) {
      frames[0].transform = 'scale(1)';
      frames[1].transform = 'scale(1.08)';
      frames[2].transform = frames[3].transform = 'scale(1.25)';
    }
    ctx.ghost(square, null, frames, { duration: CHECK_MS, delay, iterations: 2 }, 'check-ring');
  } },
  result: { duration: ({ delay }) => delay + RESULT_MS, run(ctx, { delay }) {
    const banner = ctx.root.querySelector('.result-banner');
    if (!banner) return;
    const frames = [
      { opacity: 0, easing: EASE_OUT }, { opacity: 1, offset: RESULT_ENTER },
      { opacity: 1, offset: RESULT_EXIT, easing: EASE_OUT }, { opacity: 0 },
    ];
    if (!ctx.reduced) {
      frames[0].transform = frames[3].transform = 'translateY(6px)';
      frames[1].transform = frames[2].transform = 'none';
    }
    ctx.animate(banner, frames, { duration: RESULT_MS, delay });
  } },
};

export function createMotion({ now = () => performance.now(), reducedMotion = defaultReducedMotion } = {}) {
  let effects = [];
  const running = new Map();

  function cancelRunning() {
    for (const [animation, cleanup] of running) {
      animation.cancel();
      cleanup?.();
    }
    running.clear();
  }

  return {
    get pending() { return effects.map(effect => effect.kind); },
    get reduced() { return reducedMotion(); },
    play(kind, data = {}) {
      const recipe = RECIPES[kind];
      if (!recipe) throw new Error(`Unknown motion effect: ${kind}`);
      effects = effects.filter(effect => effect.kind !== kind);
      effects.push({ kind, data, startedAt: now() });
    },
    drop(...kinds) { effects = effects.filter(effect => !kinds.includes(effect.kind)); },
    // Undo, reset, new game, flip and resize call this so no stale effect lands on the new position.
    clear() { effects = []; cancelRunning(); },
    apply(root) {
      cancelRunning();
      const time = now();
      if (!effects.length) return;
      const reduced = reducedMotion();
      effects = effects.filter(({ kind, data, startedAt }) => time - startedAt < RECIPES[kind].duration(data, reduced));
      for (const effect of effects) {
        const elapsed = time - effect.startedAt;
        RECIPES[effect.kind].run(context(root, reduced, elapsed), effect.data);
      }
    },
  };

  function context(root, reduced, elapsed) {
    const active = ({ delay = 0, duration, iterations = 1 }) => elapsed < delay + duration * iterations;
    const animate = (element, frames, options, cleanup) => {
      if (!active(options)) return;
      const animation = element.animate(frames, { fill: 'backwards', ...options });
      animation.currentTime = elapsed;
      running.set(animation, cleanup);
      animation.finished.then(() => {
        if (running.delete(animation)) cleanup?.();
      }, () => {});
    };
    return {
      root, reduced, elapsed, animate,
      square: index => root.querySelector(`[data-square="${index}"]`),
      piece: index => root.querySelector(`[data-square="${index}"] .piece`),
      ghost(square, glyph, frames, options, className = 'piece ghost') {
        if (!active(options)) return;
        const ghost = root.ownerDocument.createElement('span');
        ghost.className = glyph ? `${className} ${glyph.red ? 'red' : 'black'}` : className;
        ghost.setAttribute('aria-hidden', 'true');
        if (glyph) ghost.textContent = glyph.text;
        square.appendChild(ghost);
        animate(ghost, frames, options, () => ghost.remove());
      },
    };
  }
}

function defaultReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}
