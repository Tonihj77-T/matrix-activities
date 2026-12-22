// Checkers / Draughts (8x8) rule module with mandatory captures and multi-jumps.
const SIZE = 8;

function createState() {
  const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < SIZE; c++) {
      if ((r + c) % 2 === 1) board[r][c] = { side: 1, type: "P" };
    }
  }
  for (let r = 5; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if ((r + c) % 2 === 1) board[r][c] = { side: 0, type: "P" };
    }
  }
  return {
    board,
    currentPlayer: 0,
    winner: null,
    chainFrom: null,
    noProgressMoves: 0,
  };
}

function directions(piece) {
  if (piece.type === "K")
    return [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ];
  return piece.side === 0
    ? [
        [-1, -1],
        [-1, 1],
      ]
    : [
        [1, -1],
        [1, 1],
      ];
}

function inside(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function capturesForPiece(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const moves = [];
  for (const [dr, dc] of directions(piece)) {
    const mr = r + dr;
    const mc = c + dc;
    const tr = r + 2 * dr;
    const tc = c + 2 * dc;
    if (
      inside(tr, tc) &&
      board[mr][mc] &&
      board[mr][mc].side !== piece.side &&
      board[tr][tc] === null
    ) {
      moves.push({
        from: { row: r, col: c },
        to: { row: tr, col: tc },
        capture: { row: mr, col: mc },
      });
    }
  }
  return moves;
}

function legalMovesFor(state, side) {
  const captures = [];
  const steps = [];
  if (state.chainFrom) {
    return capturesForPiece(
      state.board,
      state.chainFrom.row,
      state.chainFrom.col,
    );
  }
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const piece = state.board[r][c];
      if (!piece || piece.side !== side) continue;
      captures.push(...capturesForPiece(state.board, r, c));
      for (const [dr, dc] of directions(piece)) {
        const tr = r + dr;
        const tc = c + dc;
        if (inside(tr, tc) && state.board[tr][tc] === null) {
          steps.push({ from: { row: r, col: c }, to: { row: tr, col: tc } });
        }
      }
    }
  }
  return captures.length ? captures : steps;
}

function handleMove(move, state, player) {
  if (state.winner !== null) return "Game over";
  if (player !== state.currentPlayer) return "Not your turn";
  const from = move?.from;
  const to = move?.to;
  if (
    !from ||
    !to ||
    !Number.isInteger(from.row) ||
    !Number.isInteger(from.col) ||
    !Number.isInteger(to.row) ||
    !Number.isInteger(to.col)
  )
    return "Invalid move";
  const legal = legalMovesFor(state, player);
  const match = legal.find(
    (m) =>
      m.from.row === from.row &&
      m.from.col === from.col &&
      m.to.row === to.row &&
      m.to.col === to.col,
  );
  if (!match) return "Illegal move";
  const piece = state.board[from.row][from.col];
  const wasMan = piece.type === "P";
  state.board[from.row][from.col] = null;
  if (match.capture) {
    state.board[match.capture.row][match.capture.col] = null;
  }
  let promoted = false;
  if (
    piece.type === "P" &&
    ((piece.side === 0 && to.row === 0) ||
      (piece.side === 1 && to.row === SIZE - 1))
  ) {
    piece.type = "K";
    promoted = true;
  }
  state.board[to.row][to.col] = piece;
  state.lastMove = {
    from: { row: from.row, col: from.col },
    to: { row: to.row, col: to.col },
  };
  state.noProgressMoves =
    match.capture || wasMan ? 0 : (state.noProgressMoves || 0) + 1;
  if (match.capture && !promoted) {
    const more = capturesForPiece(state.board, to.row, to.col);
    if (more.length) {
      state.chainFrom = { row: to.row, col: to.col };
      return null;
    }
  }
  state.chainFrom = null;
  const next = 1 - player;
  if (legalMovesFor(state, next).length === 0) {
    state.winner = player;
  } else if (state.noProgressMoves >= 80) {
    state.winner = -1;
  } else {
    state.currentPlayer = next;
  }
  return null;
}

function playerView(state, seat) {
  const counts = [0, 0];
  for (const row of state.board) {
    for (const cell of row) {
      if (cell) counts[cell.side]++;
    }
  }
  const activeMoves =
    state.winner === null && seat === state.currentPlayer
      ? legalMovesFor(state, seat)
      : [];
  return {
    currentPlayer: state.currentPlayer,
    winner: state.winner,
    board: state.board,
    scores: counts,
    lastMove: state.lastMove || null,
    chainFrom: state.chainFrom || null,
    mustCapture: activeMoves.some((m) => Boolean(m.capture)),
    legalMoves: activeMoves.map(({ from, to }) => ({ from, to })),
  };
}

module.exports = {
  maxPlayers: 2,
  createState,
  handleMove,
  playerView,
};
