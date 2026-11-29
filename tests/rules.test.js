import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_FEN, parseFen, toFen, legalMoves, applyMove, inCheck, validatePosition, outcome } from '../src/rules.js';

const idx = square => Number(square[1]) * 9 + 'abcdefghi'.indexOf(square[0]);
function position(pieces = {}, turn = 'r') {
  const board = Array(90).fill(null);
  for (const [square, piece] of Object.entries({ e0: 'K', e9: 'k', e5: 'p', ...pieces })) board[idx(square)] = piece;
  return { board, turn, halfmove: 0, fullmove: 1 };
}
const from = (state, square) => legalMoves(state).filter(move => move.startsWith(square));

test('initial FEN round trip, coordinates, validation and known perft counts', () => {
  const state = parseFen(INITIAL_FEN);
  assert.equal(state.board[idx('a0')], 'R');
  assert.equal(state.board[idx('h2')], 'C');
  assert.equal(state.board[idx('i9')], 'r');
  assert.equal(toFen(state), INITIAL_FEN);
  assert.deepEqual(validatePosition(state), []);
  assert.equal(legalMoves(state).length, 44);
  const secondPly = legalMoves(state).reduce((count, move) => count + legalMoves(applyMove(state, move)).length, 0);
  assert.equal(secondPly, 1920);
});

test('initial position depth-3 perft matches the published 79,666 leaves', () => {
  // Independent reference: https://talkchess.com/viewtopic.php?t=26837
  function perft(state, depth) {
    const moves = legalMoves(state);
    if (depth === 1) return moves.length;
    return moves.reduce((count, move) => count + perft(applyMove(state, move), depth - 1), 0);
  }
  assert.equal(perft(parseFen(INITIAL_FEN), 3), 79666);
});

test('malformed FEN is rejected and horse/elephant aliases normalize', () => {
  for (const fen of ['', '9/9 w', INITIAL_FEN.replace('rnbakabnr', 'rnbakabnrr'), INITIAL_FEN.replace(' w ', ' x '), INITIAL_FEN.replace(' 0 1', ' -1 1')]) assert.throws(() => parseFen(fen));
  assert.equal(toFen(parseFen(INITIAL_FEN.replaceAll('n', 'h').replaceAll('N', 'H').replaceAll('b', 'e').replaceAll('B', 'E'))), INITIAL_FEN);
});

test('horse leg blocks both corresponding destinations', () => {
  const state = position({ b0: 'N', b1: 'P' });
  assert(!from(state, 'b0').includes('b0a2'));
  assert(!from(state, 'b0').includes('b0c2'));
  assert(from(state, 'b0').includes('b0d1'));
});

test('elephant eye blocks and elephants cannot cross the river', () => {
  assert(!from(position({ c0: 'B', d1: 'P' }), 'c0').includes('c0e2'));
  assert(from(position({ c0: 'B' }), 'c0').includes('c0e2'));
  assert(!from(position({ c4: 'B' }), 'c4').some(move => Number(move[3]) > 4));
});

test('advisors and generals remain in their palaces', () => {
  assert.deepEqual(from(position({ d0: 'A' }), 'd0'), ['d0e1']);
  const state = position({ e0: null, d0: 'K' });
  assert(!from(state, 'd0').includes('d0c0'));
  assert(from(state, 'd0').includes('d0d1'));
});

test('cannon captures require exactly one screen; ordinary travel cannot jump', () => {
  const state = position({ a0: 'C', a2: 'P', a4: 'n', a6: 'r' });
  const moves = from(state, 'a0');
  assert(moves.includes('a0a1'));
  assert(moves.includes('a0a4'));
  for (const move of ['a0a2', 'a0a3', 'a0a5', 'a0a6']) assert(!moves.includes(move));
  assert(!from(position({ a0: 'C', a4: 'n' }), 'a0').includes('a0a4'));
});

test('rook cannot jump or capture its own side', () => {
  const moves = from(position({ a0: 'R', a2: 'P', c0: 'n' }), 'a0');
  assert(moves.includes('a0a1'));
  assert(moves.includes('a0c0'));
  assert(!moves.includes('a0a2'));
  assert(!moves.includes('a0a3'));
  assert(!moves.includes('a0d0'));
});

test('pawns advance, gain sideways movement only after river, and never retreat', () => {
  assert.deepEqual(from(position({ a3: 'P' }), 'a3'), ['a3a4']);
  assert.deepEqual(new Set(from(position({ a5: 'P' }), 'a5')), new Set(['a5a6', 'a5b5']));
  assert.deepEqual(from(position({ a6: 'p' }, 'b'), 'a6'), ['a6a5']);
  assert.deepEqual(new Set(from(position({ a4: 'p' }, 'b'), 'a4')), new Set(['a4a3', 'a4b4']));
});

test('flying generals and moving a pinned screen expose check', () => {
  const state = position({ e5: 'R' });
  assert(!inCheck(state, 'r'));
  assert(!legalMoves(state).includes('e5d5'));
  assert(legalMoves(state).includes('e5e6'));
  const exposed = position({ e5: null });
  assert(inCheck(exposed, 'r'));
  assert(inCheck(exposed, 'b'));
});

test('removing or inserting a cannon screen cannot expose the own general', () => {
  const twoScreens = position({ e8: 'c', e3: 'R' });
  assert(!inCheck(twoScreens));
  assert(!legalMoves(twoScreens).includes('e3d3'));
  const noScreen = position({ e8: 'c', e5: null, d3: 'R' });
  assert(!inCheck(noScreen));
  assert(!legalMoves(noScreen).includes('d3e3'));
});

test('edge moves do not wrap files or ranks', () => {
  for (const [square, piece, side, expected] of [
    ['a0', 'N', 'r', ['a0b2', 'a0c1']],
    ['i0', 'N', 'r', ['i0h2', 'i0g1']],
    ['a9', 'n', 'b', ['a9b7', 'a9c8']],
    ['i9', 'n', 'b', ['i9h7', 'i9g8']],
    ['a2', 'B', 'r', ['a2c0', 'a2c4']],
    ['i2', 'B', 'r', ['i2g0', 'i2g4']],
    ['a7', 'b', 'b', ['a7c5', 'a7c9']],
    ['i7', 'b', 'b', ['i7g5', 'i7g9']],
    ['a9', 'P', 'r', ['a9b9']],
    ['i9', 'P', 'r', ['i9h9']],
    ['a0', 'p', 'b', ['a0b0']],
    ['i0', 'p', 'b', ['i0h0']],
  ]) assert.deepEqual(new Set(from(position({ [square]: piece }, side), square)), new Set(expected), `${piece} at ${square}`);
  for (const type of ['R', 'C', 'N', 'P']) for (const square of ['a0', 'i0', 'a9', 'i9']) {
    for (const move of from(position({ [square]: type }), square)) assert.match(move, /^[a-i][0-9][a-i][0-9]$/);
  }
});

test('being in check requires resolving it; a king cannot move into attack', () => {
  const state = position({ a0: 'r', e5: 'p' });
  assert(inCheck(state));
  assert(!legalMoves(state).includes('e0d0'));
  assert(legalMoves(state).includes('e0e1'));
  assert(!legalMoves(position({ e2: 'r' })).includes('e0e1'));
});

test('move application is immutable, validates moves and maintains counters', () => {
  const state = parseFen(INITIAL_FEN), before = toFen(state);
  const next = applyMove(state, 'h2e2');
  assert.equal(toFen(state), before);
  assert.equal(next.turn, 'b');
  assert.equal(next.board[idx('e2')], 'C');
  assert.equal(next.halfmove, 1);
  assert.equal(applyMove(next, 'h7e7').fullmove, 2);
  assert.equal(applyMove(state, 'a3a4').halfmove, 0);
  assert.throws(() => applyMove(state, 'a0a9'));
  assert.throws(() => applyMove(state, 'invalid'));
});

test('stalemate is a loss even when the side to move is not checked', () => {
  const state = position({ d1: 'r', f1: 'r' });
  assert(!inCheck(state));
  assert.deepEqual(legalMoves(state), []);
  assert.deepEqual(outcome(state), { winner: 'b', reason: 'stalemate' });
});

test('checkmate is a loss and the initial position is ongoing', () => {
  const state = position({ d1: 'p', e1: 'r', f1: 'p' });
  assert(inCheck(state));
  assert.deepEqual(outcome(state), { winner: 'b', reason: 'checkmate' });
  assert.equal(outcome(parseFen(INITIAL_FEN)), null);
});

test('position validation enforces king count, material and reachable squares', () => {
  assert(validatePosition(position({ e0: null })).some(error => error.includes('đúng 1')));
  assert(validatePosition(position({ a0: 'K' })).some(error => error.includes('đúng 1')));
  assert.deepEqual(validatePosition(position({ a0: 'R', b0: 'R', c0: 'R' })), ['Đỏ: quá số Xe (tối đa 2).']);
  for (const [extra, name] of [[{ d9: 'a', f9: 'a', e8: 'a' }, 'Sĩ'], [{ c9: 'b', g9: 'b', a7: 'b' }, 'Tượng'], [{ a9: 'n', b9: 'n', c9: 'n' }, 'Mã'], [{ a9: 'c', b9: 'c', c9: 'c' }, 'Pháo'], [{ a6: 'p', c6: 'p', g6: 'p', i6: 'p', a5: 'p' }, 'Tốt']]) {
    assert(validatePosition(position(extra, 'b')).includes(`Đen: quá số ${name} (tối đa ${name === 'Tốt' ? 5 : 2}).`), name);
  }
  assert(validatePosition(position({ e0: null, a0: 'K' })).some(error => error.includes('trong cung')));
  assert(validatePosition(position({ d1: 'A' })).some(error => error.includes('Sĩ')));
  assert(validatePosition(position({ d2: 'B' })).some(error => error.includes('Tượng')));
  for (const square of ['a2', 'b3', 'd4']) assert(validatePosition(position({ [square]: 'P' })).some(error => error.includes('Tốt')));
  assert(!validatePosition(position({ b5: 'P' })).some(error => error.includes('Tốt')));
  assert(validatePosition(position({ a7: 'p' })).some(error => error.includes('Tốt')));
});

test('a checked moving side is valid; a checked nonmoving side is invalid', () => {
  assert.deepEqual(validatePosition(position({ a0: 'r' })), []);
  assert(validatePosition(position({ a9: 'R' })).some(error => error.includes('không đến lượt')));
});

test('facing generals get a specific error instead of the generic check message', () => {
  const facing = 'Hai Tướng đang đối mặt trực tiếp (lộ mặt Tướng); thế cờ không hợp lệ.';
  assert.deepEqual(validatePosition(position({ e5: null })), [facing]);
  assert.deepEqual(validatePosition(position({ e5: null }, 'b')), [facing]);
  assert.deepEqual(validatePosition(parseFen('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1')), [facing]);
  assert.deepEqual(validatePosition(position({ e5: null, a9: 'R' })), [facing, 'Bên không đến lượt đang bị chiếu; thế cờ không hợp lệ.']);
  assert.deepEqual(validatePosition(position({ e0: null, d0: 'K' })), []);
});

test('FEN field and counter edge cases', () => {
  const board = INITIAL_FEN.split(' ')[0];
  for (const tail of [' w', ' w -', ' w - -', '  w	-  -  0  1 ', ' b - - 12 30']) assert.doesNotThrow(() => parseFen(board + tail), tail);
  assert.equal(parseFen(`${board} b - - 12 30`).turn, 'b');
  assert.deepEqual([parseFen(`${board} w -`).halfmove, parseFen(`${board} w -`).fullmove], [0, 1]);
  for (const tail of ['', ' w x -', ' w - x', ' w - - 0x10 1', ' w - - 1e2 1', ' w - - +3 1', ' w - - 0 1.0', ' w - - 0 0', ' w - - 0 1 extra']) assert.throws(() => parseFen(board + tail), tail);
});
