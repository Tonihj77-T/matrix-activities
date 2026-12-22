const {
  createCrazyEightsGame,
  applyCrazyEightsAction,
  createCrazyEightsPlayerView,
} = require("./rules.cjs");
function isAbandoned(s, seat) {
  return Array.isArray(s.abandoned) && s.abandoned.includes(seat);
}

function advancePastAbandoned(s) {
  const n = s.game?.playerIds?.length || 0;
  if (!n || s.winner !== null) return;
  const dir = s.game.direction === -1 ? -1 : 1;
  let cur = Number(s.game.activePlayerId);
  for (let k = 0; k < n && isAbandoned(s, cur); k++) {
    cur = (((cur + dir) % n) + n) % n;
  }
  if (cur !== s.currentPlayer) {
    s.game = { ...s.game, activePlayerId: String(cur) };
    s.currentPlayer = cur;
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
    const n = s.game?.playerIds?.length || 0;
    if (!n) return false;
    const dir = s.game.direction === -1 ? -1 : 1;
    let next = seat;
    for (let k = 1; k <= n; k++) {
      const cand = (((seat + dir * k) % n) + n) % n;
      if (!isAbandoned(s, cand)) {
        next = cand;
        break;
      }
    }
    if (next === seat) return false;
    s.game = { ...s.game, activePlayerId: String(next) };
    s.currentPlayer = next;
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
