/** Xiangqi rules. Rank 0 is Red's home rank; files a–i go left to right. */
export const INITIAL_FEN = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

const FILES = 'abcdefghi';
const sideOf = piece => piece === piece.toUpperCase() ? 'r' : 'b';
const opponent = side => side === 'r' ? 'b' : 'r';
const inside = (x, y) => x >= 0 && x < 9 && y >= 0 && y < 10;
const palace = (side, x, y) => x >= 3 && x <= 5 && (side === 'r' ? y <= 2 : y >= 7);
const square = index => FILES[index % 9] + Math.floor(index / 9);
const moveString = (from, to) => square(from) + square(to);

export function parseFen(fen) {
  if (typeof fen !== 'string') throw new Error('FEN phải là chuỗi.');
  const fields = fen.trim().split(/\s+/);
  const ranks = fields[0].split('/');
  if (ranks.length !== 10) throw new Error('FEN phải có 10 hàng.');
  const board = Array(90).fill(null);
  ranks.forEach((rank, row) => {
    let file = 0;
    for (const char of rank) {
      if (/^[1-9]$/.test(char)) file += Number(char);
      else {
        if (!/^[kabnrcpheKABNRCPHE]$/.test(char) || file >= 9) throw new Error('FEN chứa quân hoặc hàng không hợp lệ.');
        const piece = char.replace('h', 'n').replace('H', 'N').replace('e', 'b').replace('E', 'B');
        board[(9 - row) * 9 + file++] = piece;
      }
    }
    if (file !== 9) throw new Error('Mỗi hàng FEN phải có 9 cột.');
  });
  if (!['w', 'r', 'b'].includes(fields[1])) throw new Error('FEN phải chỉ rõ bên đến lượt (w hoặc b).');
  if ((fields[2] ?? '-') !== '-' || (fields[3] ?? '-') !== '-') throw new Error('FEN cờ tướng không có nhập thành hoặc bắt tốt qua đường.');
  if (fields.length > 6 || !fields.slice(4).every(field => /^\d+$/.test(field))) throw new Error('Bộ đếm FEN không hợp lệ.');
  const halfmove = Number(fields[4] ?? 0), fullmove = Number(fields[5] ?? 1);
  if (fullmove < 1) throw new Error('Bộ đếm FEN không hợp lệ.');
  return { board, turn: fields[1] === 'b' ? 'b' : 'r', halfmove, fullmove };
}

export function toFen(state) {
  const ranks = [];
  for (let y = 9; y >= 0; y--) {
    let rank = '', empty = 0;
    for (let x = 0; x < 9; x++) {
      const piece = state.board[y * 9 + x];
      if (!piece) empty++;
      else { if (empty) rank += empty; empty = 0; rank += piece; }
    }
    if (empty) rank += empty;
    ranks.push(rank);
  }
  return `${ranks.join('/')} ${state.turn === 'r' ? 'w' : 'b'} - - ${state.halfmove ?? 0} ${state.fullmove ?? 1}`;
}

function targets(board, from) {
  const piece = board[from];
  if (!piece) return [];
  const side = sideOf(piece), type = piece.toUpperCase(), x = from % 9, y = Math.floor(from / 9), result = [];
  const add = (nx, ny) => {
    if (!inside(nx, ny)) return;
    const to = ny * 9 + nx;
    if (!board[to] || sideOf(board[to]) !== side) result.push(to);
  };
  if (type === 'R' || type === 'C') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let screen = false;
      for (let nx = x + dx, ny = y + dy; inside(nx, ny); nx += dx, ny += dy) {
        const to = ny * 9 + nx, target = board[to];
        if (!target) { if (!screen) result.push(to); continue; }
        if (type === 'R') { if (sideOf(target) !== side) result.push(to); break; }
        if (!screen) screen = true;
        else { if (sideOf(target) !== side) result.push(to); break; }
      }
    }
  } else if (type === 'N') {
    for (const [dx, dy] of [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [-1, 2], [1, -2], [-1, -2]]) {
      const legX = x + (Math.abs(dx) === 2 ? Math.sign(dx) : 0);
      const legY = y + (Math.abs(dy) === 2 ? Math.sign(dy) : 0);
      if (inside(legX, legY) && !board[legY * 9 + legX]) add(x + dx, y + dy);
    }
  } else if (type === 'B') {
    for (const dx of [-2, 2]) for (const dy of [-2, 2]) {
      const ny = y + dy;
      if ((side === 'r' ? ny <= 4 : ny >= 5) && !board[(y + dy / 2) * 9 + x + dx / 2]) add(x + dx, ny);
    }
  } else if (type === 'A') {
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) if (palace(side, x + dx, y + dy)) add(x + dx, y + dy);
  } else if (type === 'K') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (palace(side, x + dx, y + dy)) add(x + dx, y + dy);
    // The flying-general attack also makes exposing the two generals illegal.
    for (const dy of [-1, 1]) for (let ny = y + dy; inside(x, ny); ny += dy) {
      const target = board[ny * 9 + x];
      if (!target) continue;
      if (target.toUpperCase() === 'K' && sideOf(target) !== side) result.push(ny * 9 + x);
      break;
    }
  } else if (type === 'P') {
    add(x, y + (side === 'r' ? 1 : -1));
    if (side === 'r' ? y >= 5 : y <= 4) { add(x - 1, y); add(x + 1, y); }
  }
  return result;
}

export function inCheck(state, side = state.turn) {
  const king = state.board.indexOf(side === 'r' ? 'K' : 'k');
  if (king < 0) return true;
  return state.board.some((piece, from) => piece && sideOf(piece) !== side && targets(state.board, from).includes(king));
}

function moved(state, from, to) {
  const board = state.board.slice(), piece = board[from], captured = board[to];
  board[to] = piece; board[from] = null;
  return {
    board, turn: opponent(state.turn),
    halfmove: captured || piece.toUpperCase() === 'P' ? 0 : (state.halfmove ?? 0) + 1,
    fullmove: (state.fullmove ?? 1) + (state.turn === 'b' ? 1 : 0),
  };
}

export function legalMoves(state) {
  const result = [];
  if (!state.board.includes('K') || !state.board.includes('k')) return result;
  state.board.forEach((piece, from) => {
    if (!piece || sideOf(piece) !== state.turn) return;
    for (const to of targets(state.board, from)) {
      if (state.board[to]?.toUpperCase() === 'K') continue;
      if (!inCheck(moved(state, from, to), state.turn)) result.push(moveString(from, to));
    }
  });
  return result;
}

export function applyMove(state, move) {
  if (!/^[a-i][0-9][a-i][0-9]$/.test(move) || !legalMoves(state).includes(move)) throw new Error('Nước đi không hợp lệ.');
  return moved(state, Number(move[1]) * 9 + FILES.indexOf(move[0]), Number(move[3]) * 9 + FILES.indexOf(move[2]));
}

export function outcome(state) {
  if (!legalMoves(state).length) return { winner: opponent(state.turn), reason: inCheck(state) ? 'checkmate' : 'stalemate' };
  return null;
}

function generalsFacing(board) {
  const red = board.indexOf('K'), black = board.indexOf('k');
  if (red < 0 || black < 0 || red % 9 !== black % 9) return false;
  for (let at = red + 9; at < black; at += 9) if (board[at]) return false;
  return true;
}

export function validatePosition(state) {
  const errors = [];
  if (!state || !Array.isArray(state.board) || state.board.length !== 90 || !['r', 'b'].includes(state.turn)) return ['Dữ liệu thế cờ không hợp lệ.'];
  if (state.board.some(piece => piece !== null && piece !== '' && !/^[KABNRCPkabnrcp]$/.test(piece))) return ['Thế cờ chứa quân không hợp lệ.'];
  const limits = { K: 1, A: 2, B: 2, R: 2, N: 2, C: 2, P: 5 };
  const names = { A: 'Sĩ', B: 'Tượng', R: 'Xe', N: 'Mã', C: 'Pháo', P: 'Tốt' };
  for (const side of ['r', 'b']) {
    const name = side === 'r' ? 'Đỏ' : 'Đen';
    for (const [type, limit] of Object.entries(limits)) {
      const count = state.board.filter(piece => piece && sideOf(piece) === side && piece.toUpperCase() === type).length;
      if (type === 'K' ? count !== 1 : count > limit) errors.push(`${name}: ${type === 'K' ? 'phải có đúng 1 Tướng' : `quá số ${names[type]} (tối đa ${limit})`}.`);
    }
    state.board.forEach((piece, index) => {
      if (!piece || sideOf(piece) !== side) return;
      const x = index % 9, y = Math.floor(index / 9), ownY = side === 'r' ? y : 9 - y, type = piece.toUpperCase();
      if (type === 'K' && !palace(side, x, y)) errors.push(`${name}: Tướng phải ở trong cung.`);
      if (type === 'A' && ![[3, 0], [5, 0], [4, 1], [3, 2], [5, 2]].some(([ax, ay]) => ax === x && ay === ownY)) errors.push(`${name}: Sĩ ở vị trí không hợp lệ.`);
      if (type === 'B' && ![[2, 0], [6, 0], [0, 2], [4, 2], [8, 2], [2, 4], [6, 4]].some(([bx, by]) => bx === x && by === ownY)) errors.push(`${name}: Tượng ở vị trí không hợp lệ.`);
      if (type === 'P' && (ownY < 3 || (ownY < 5 && x % 2 !== 0))) errors.push(`${name}: Tốt ở vị trí không hợp lệ (sau hàng xuất phát hoặc sai cột trước khi qua sông).`);
    });
  }
  if (!state.board.includes('K') || !state.board.includes('k')) return [...new Set(errors)];
  const waiting = opponent(state.turn), general = state.board.indexOf(waiting === 'r' ? 'K' : 'k');
  if (generalsFacing(state.board)) errors.push('Hai Tướng đang đối mặt trực tiếp (lộ mặt Tướng); thế cờ không hợp lệ.');
  // Generals are never adjacent, so a General can only "attack" via facing, which is reported above.
  const attacked = state.board.some((piece, from) => piece && sideOf(piece) === state.turn && piece.toUpperCase() !== 'K' && targets(state.board, from).includes(general));
  if (attacked) errors.push('Bên không đến lượt đang bị chiếu; thế cờ không hợp lệ.');
  return [...new Set(errors)];
}
