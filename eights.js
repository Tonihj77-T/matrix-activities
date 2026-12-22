const {
  createCrazyEightsGame,
  applyCrazyEightsAction,
  createCrazyEightsPlayerView,
} = require("./rules.cjs");
function isAbandoned(s, seat) {
  return Array.isArray(s.abandoned) && s.abandoned.includes(seat);
}

function playerCount(s) {
  return (
    s.game?.playerIds?.length ||
    s.game?.playerOrder?.length ||
    (Array.isArray(s.game?.players) ? s.game.players.length : 0) ||
    s._playerCount ||
    0
  );
}

function directionStep(game) {
  if (
    game?.direction === -1 ||
    game?.direction === "counterclockwise" ||
    game?.direction === "ccw" ||
    game?.turnDirection === -1 ||
    game?.turnDirection === "counterclockwise"
  ) {
    return -1;
  }
  return 1;
}

function setActiveSeat(s, seat) {
  const nextGame = { ...s.game, activePlayerId: String(seat) };
  if ("activePlayerIndex" in nextGame) nextGame.activePlayerIndex = seat;
  if ("currentPlayerIndex" in nextGame) nextGame.currentPlayerIndex = seat;
  s.game = nextGame;
  s.currentPlayer = seat;
}

function advancePastAbandoned(s) {
  const n = playerCount(s);
  if (!n || s.winner !== null) return;
  const dir = directionStep(s.game);
  let cur = Number(s.game.activePlayerId);
  for (let k = 0; k < n && isAbandoned(s, cur); k++) {
    cur = (((cur + dir) % n) + n) % n;
  }
  if (cur !== s.currentPlayer) {
    setActiveSeat(s, cur);
  }
}

function update(s, game) {
  Object.assign(s, {
    game,
    currentPlayer: Number(game.activePlayerId),
    winner: game.winnerId === null ? null : Number(game.winnerId),
  });
}

module.exports = {
  maxPlayers: 8,
  createState: () => ({ abandoned: [] }),
  initGame(s, n) {
    s.abandoned = [];
    update(
      s,
      createCrazyEightsGame({
        playerIds: Array.from({ length: n }, (_, i) => String(i)),
      }),
    );
  },
  onLeave(s, seat) {
    if (!Array.isArray(s.abandoned)) s.abandoned = [];
    if (!s.abandoned.includes(seat)) s.abandoned.push(seat);
  },
  passAbandoned(s, seat) {
    if (s.winner !== null || s.currentPlayer !== seat) return false;
    const n = playerCount(s);
    if (!n) return false;
    const dir = directionStep(s.game);
    let next = seat;
    for (let k = 1; k <= n; k++) {
      const cand = (((seat + dir * k) % n) + n) % n;
      if (!isAbandoned(s, cand)) {
        next = cand;
        break;
      }
    }
    if (next === seat) return false;
    setActiveSeat(s, next);
    return true;
  },
  handleMove({ cardId, suit, draw }, s, i) {
    if (isAbandoned(s, i)) return "left";
    const playerId = String(i);
    const action =
      s.game.phase === "choose-initial-suit"
        ? { type: "choose-initial-suit", suit }
        : draw === true
          ? { type: "draw-card" }
          : {
              type: "play-card",
              cardId,
              declaredLastCard: true,
              ...(suit ? { calledSuit: suit } : {}),
            };
    const result = applyCrazyEightsAction(s.game, { ...action, playerId });
    if (!result.ok) return "illegal";
    update(s, result.state);
    advancePastAbandoned(s);
    return null;
  },
  playerView({ game, currentPlayer, winner }, i) {
    const {
      ownHand,
      handCounts,
      legalActions,
      discardTop,
      currentSuit,
      stockCount,
    } = createCrazyEightsPlayerView(game, String(i));
    return {
      currentPlayer,
      winner,
      hand: ownHand || [],
      handSizes: Object.values(handCounts),
      legalActions,
      discardTop,
      currentSuit,
      stockCount,
    };
  },
};
