// Gomoku (Five in a Row on 11x11 board) rule module.
const SIZE = 11;
const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

function createState() {
  return {
    board: Array.from({ length: SIZE }, () => Array(SIZE).fill(null)),
    currentPlayer: 0,
    winner: null,
    moves: 0,
    lastMove: null,
    winningLine: null,
  };
}

function collectDir(board, r, c, dr, dc, player) {
  const cells = [];
  let nr = r + dr;
  let nc = c + dc;
  while (
    nr >= 0 &&
    nr < SIZE &&
    nc >= 0 &&
    nc < SIZE &&
    board[nr][nc] === player
  ) {
    cells.push({ row: nr, col: nc });
    nr += dr;
    nc += dc;
  }
  return cells;
}

function handleMove(move, state, player) {
  if (state.winner !== null) return "Game over";
  if (player !== state.currentPlayer) return "Not your turn";
  const { row, col } = move || {};
  if (
    !Number.isInteger(row) ||
    !Number.isInteger(col) ||
    row < 0 ||
    row >= SIZE ||
    col < 0 ||
    col >= SIZE
  )
    return "Invalid cell";
  if (state.board[row][col] !== null) return "Cell occupied";
  state.board[row][col] = player;
  state.moves++;
  state.lastMove = { row, col };
  for (const [dr, dc] of DIRS) {
    const pos = collectDir(state.board, row, col, dr, dc, player);
    const neg = collectDir(state.board, row, col, -dr, -dc, player);
    if (1 + pos.length + neg.length >= 5) {
      state.winner = player;
      state.winningLine = [...neg.reverse(), { row, col }, ...pos];
      return null;
    }
  }
  if (state.moves >= SIZE * SIZE) {
    state.winner = -1;
    return null;
  }
  state.currentPlayer = 1 - player;
  return null;
}

module.exports = {
  maxPlayers: 2,
  createState,
  handleMove,
};
