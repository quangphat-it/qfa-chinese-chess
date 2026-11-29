import { inCheck, outcome } from './rules.js';

const indexOf = square => (square.charCodeAt(0) - 97) + Number(square[1]) * 9;

// Describes one confirmed move so feedback (sound, motion) is derived from game state, never from renders.
export function describeMove(before, move, after) {
  const from = indexOf(move.slice(0, 2)), to = indexOf(move.slice(2, 4));
  const captured = before.board[to] || null;
  const result = outcome(after);
  const check = !result && inCheck(after, after.turn);
  return { move, from, to, piece: before.board[from], captured, check, result, checkedKing: check ? kingSquare(after, after.turn) : null };
}

export function kingSquare(state, side) {
  return state.board.indexOf(side === 'r' ? 'K' : 'k');
}

// Several things can happen on one move; only the most important one is heard so cues never stack:
// game end > check > capture > plain move.
export function soundFor(event, player) {
  if (event.result) return event.result.winner === player ? 'win' : 'lose';
  if (event.check) return 'check';
  return event.captured ? 'capture' : 'move';
}
