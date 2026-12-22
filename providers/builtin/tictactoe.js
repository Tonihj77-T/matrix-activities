// Tic-Tac-Toe (3x3) rule module compatible with the local provider adapter.
const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function createState() {
  return {
    board: Array(9).fill(null),
    currentPlayer: 0,
    winner: null,
    lastMove: null,
    winningLine: null,
  };
}

function handleMove(move, state, player) {
  if (state.winner !== null) return "Game over";
  if (player !== state.currentPlayer) return "Not your turn";
  const cell = move?.cell;
  if (!Number.isInteger(cell) || cell < 0 || cell >= 9) return "Invalid cell";
  if (state.board[cell] !== null) return "Cell occupied";
  state.board[cell] = player;
  state.lastMove = { row: Math.floor(cell / 3), col: cell % 3 };
  for (const [a, b, c] of LINES) {
    if (
      state.board[a] !== null &&
      state.board[a] === state.board[b] &&
      state.board[a] === state.board[c]
    ) {
      state.winner = player;
      state.winningLine = [a, b, c].map((idx) => ({
        row: Math.floor(idx / 3),
        col: idx % 3,
      }));
      return null;
    }
  }
  if (state.board.every((v) => v !== null)) {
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
