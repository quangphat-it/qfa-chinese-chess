import { parseFen, applyMove, legalMoves, inCheck } from './rules.js';

const VALUES = { K: 100000, R: 900, C: 450, N: 400, B: 200, A: 200, P: 100 };
const MATE = 1000000;
const TIMEOUT = Symbol('timeout');
const index = (s) => (Number(s[1]) * 9) + s.charCodeAt(0) - 97;

function evaluate(state) {
  let score = 0;
  state.board.forEach((p, i) => {
    if (!p) return;
    const red = p === p.toUpperCase();
    const rank = red ? Math.floor(i / 9) : 9 - Math.floor(i / 9);
    let value = VALUES[p.toUpperCase()];
    if (p.toUpperCase() === 'P') value += rank * 12 + (rank >= 5 ? 65 : 0);
    score += red ? value : -value;
  });
  return state.turn === 'r' ? score : -score;
}

function ordered(state, moves, preferred) {
  const priority = move => {
    const victim = state.board[index(move.slice(2))];
    const attacker = state.board[index(move)];
    return (move === preferred ? 10000000 : 0) + (victim ? VALUES[victim.toUpperCase()] * 10 - VALUES[attacker.toUpperCase()] : 0);
  };
  return moves.sort((a, b) => priority(b) - priority(a));
}

/** Portable fallback: iterative-deepening alpha-beta, using exactly the application rules. */
export function searchPosition({ fen, moves = [], timeMs = 500, requestId }, clock = () => performance.now()) {
  let state = parseFen(fen);
  for (const move of moves) state = applyMove(state, move);
  const budget = Math.max(25, Math.min(10000, Number(timeMs) || 500));
  const deadline = clock() + budget;
  const roots = legalMoves(state);
  if (!roots.length) return { bestmove: null, pv: [], score: -MATE, requestId, engine: 'Bot cơ bản · JavaScript', depth: 0 };
  let bestmove = roots[0], pv = [bestmove], score = 0, completedDepth = 0, nodes = 0;
  function negamax(position, depth, alpha, beta, ply) {
    nodes++;
    if (clock() >= deadline) throw TIMEOUT;
    const available = legalMoves(position);
    if (!available.length) return { score: -MATE + ply, pv: [] };
    if (!depth) return { score: evaluate(position) - (inCheck(position, position.turn) ? 25 : 0), pv: [] };
    let best = -Infinity, line = [];
    for (const move of ordered(position, available)) {
      const result = negamax(applyMove(position, move), depth - 1, -beta, -alpha, ply + 1);
      const value = -result.score;
      if (value > best) { best = value; line = [move, ...result.pv]; }
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return { score: best, pv: line };
  }
  for (let depth = 1; depth <= 12; depth++) {
    try {
      let iterationBest = -Infinity, iterationPv = [];
      for (const move of ordered(state, roots.slice(), bestmove)) {
        const result = negamax(applyMove(state, move), depth - 1, -Infinity, -iterationBest, 1);
        if (-result.score > iterationBest) { iterationBest = -result.score; iterationPv = [move, ...result.pv]; }
      }
      bestmove = iterationPv[0]; pv = iterationPv; score = iterationBest; completedDepth = depth;
      if (Math.abs(score) > MATE - 100) break;
    } catch (error) { if (error !== TIMEOUT) throw error; break; }
  }
  return { bestmove, pv, score, requestId, engine: 'Bot cơ bản · JavaScript', depth: completedDepth, nodes };
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof document === 'undefined') {
  self.onmessage = ({ data }) => {
    try { self.postMessage(searchPosition(data)); }
    catch (error) { self.postMessage({ requestId: data.requestId, error: error.message }); }
  };
}
