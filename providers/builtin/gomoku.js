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
  };
}

function countDir(board, r, c, dr, dc, player) {
  let n = 0;
  let nr = r + dr;
  let nc = c + dc;
  while (
    nr >= 0 &&
    nr < SIZE &&
    nc >= 0 &&
    nc < SIZE &&
    board[nr][nc] === player
  ) {
    n++;
    nr += dr;
    nc += dc;
  }
  return n;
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
  for (const [dr, dc] of DIRS) {
    const total =
      1 +
      countDir(state.board, row, col, dr, dc, player) +
      countDir(state.board, row, col, -dr, -dc, player);
    if (total >= 5) {
      state.winner = player;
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
