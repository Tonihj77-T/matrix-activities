const {
  createCrazyEightsGame,
  applyCrazyEightsAction,
  createCrazyEightsPlayerView,
} = require("./rules.cjs");

function isSeatLeft(s, seat) {
  return Array.isArray(s.leftSeats) && s.leftSeats.includes(seat);
}

function activeSeats(s) {
  const n = s.game.playerOrder.length;
  const list = [];
  for (let i = 0; i < n; i++) {
    if (!isSeatLeft(s, i)) list.push(i);
  }
  return list;
}

function nextActiveSeat(s, from) {
  const n = s.game.playerOrder.length;
  for (let step = 1; step <= n; step++) {
    const idx = (from + step) % n;
    if (!isSeatLeft(s, idx)) return idx;
  }
  return from;
}

function cardPenalty(card) {
  if (card.rank === 8) return 50;
  if (card.rank >= 11) return 10;
  return card.rank;
}

function hasStockOrRecycle(game) {
  const zones = game.deck.zones;
  return (zones.draw?.length || 0) > 0 || (zones.discard?.length || 0) > 1;
}

function update(s, game) {
  Object.assign(s, {
    game,
    currentPlayer: Number(game.activePlayerId),
    winner: game.winnerId === null ? null : Number(game.winnerId),
  });
}

function skipLeftTurns(s) {
  if (s.winner !== null) return;
  if (isSeatLeft(s, s.currentPlayer)) {
    const next = nextActiveSeat(s, s.currentPlayer);
    s.game = { ...s.game, activePlayerId: String(next) };
    s.currentPlayer = next;
  }
}

function resolveEmptyStock(s) {
  const zones = s.game.deck.zones;
  const active = activeSeats(s);
  const scores = {};
  for (let i = 0; i < s.game.playerOrder.length; i++) {
    const hand = zones["hand:" + i] || [];
    scores[String(i)] = hand.reduce((sum, c) => sum + cardPenalty(c), 0);
  }
  const activeScores = active.map((i) => ({ i, pts: scores[String(i)] }));
  const minPts = Math.min(...activeScores.map((x) => x.pts));
  const leaders = activeScores.filter((x) => x.pts === minPts).map((x) => x.i);
  const winnerId = leaders.length === 1 ? String(leaders[0]) : "-1";
  s.game = {
    ...s.game,
    phase: "finished",
    winnerId,
    penaltyScores: scores,
  };
  s.winner = Number(winnerId);
  s.consecutiveEmptyPasses = 0;
}

module.exports = {
  maxPlayers: 8,
  createState: () => ({ leftSeats: [], consecutiveEmptyPasses: 0 }),
  initGame(s, n) {
    s.leftSeats = [];
    s.consecutiveEmptyPasses = 0;
    update(
      s,
      createCrazyEightsGame({
        playerIds: Array.from({ length: n }, (_, i) => String(i)),
      }),
    );
  },
  handleMove({ cardId, suit, draw }, s, i) {
    if (isSeatLeft(s, i)) return "left";
    const playerId = String(i);
    if (
      draw === true &&
      s.game.phase === "playing" &&
      !hasStockOrRecycle(s.game)
    ) {
      if (s.currentPlayer !== i) return "illegal";
      const { legalActions } = createCrazyEightsPlayerView(s.game, playerId);
      if (legalActions.playOptions.length > 0) return "illegal";
      s.consecutiveEmptyPasses = (s.consecutiveEmptyPasses || 0) + 1;
      if (s.consecutiveEmptyPasses >= activeSeats(s).length) {
        resolveEmptyStock(s);
        return null;
      }
      const next = nextActiveSeat(s, i);
      s.game = { ...s.game, activePlayerId: String(next) };
      s.currentPlayer = next;
      return null;
    }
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
    s.consecutiveEmptyPasses = 0;
    update(s, result.state);
    skipLeftTurns(s);
    return null;
  },
  onLeave(s, seat) {
    if (!Array.isArray(s.leftSeats)) s.leftSeats = [];
    if (!s.leftSeats.includes(seat)) s.leftSeats.push(seat);
    if (s.winner !== null) return;
    if (s.currentPlayer === seat) {
      if (s.game.phase === "choose-initial-suit") {
        const top = s.game.deck.zones.discard?.at(-1);
        const suit = top?.suit || "spades";
        const res = applyCrazyEightsAction(s.game, {
          type: "choose-initial-suit",
          suit,
          playerId: String(seat),
        });
        if (res.ok) update(s, res.state);
        else s.game = { ...s.game, phase: "playing", currentSuit: suit };
      }
      skipLeftTurns(s);
    }
    if (
      s.winner === null &&
      s.game.phase === "playing" &&
      !hasStockOrRecycle(s.game) &&
      (s.consecutiveEmptyPasses || 0) > 0 &&
      s.consecutiveEmptyPasses >= activeSeats(s).length
    ) {
      resolveEmptyStock(s);
    }
  },
  passAbandoned(s, seat) {
    if (s.winner !== null || s.currentPlayer !== seat) return false;
    module.exports.onLeave(s, seat);
    return s.currentPlayer !== seat || s.winner !== null;
  },
  playerView(s, i) {
    const { game, currentPlayer, winner } = s;
    const {
      ownHand,
      handCounts,
      legalActions,
      discardTop,
      currentSuit,
      stockCount,
    } = createCrazyEightsPlayerView(game, String(i));
    const recyclableCount = Math.max(
      0,
      (game.deck.zones.discard?.length || 0) - 1,
    );
    const left = isSeatLeft(s, i);
    const safeLegal = left
      ? {
          initialSuitChoices: [],
          playOptions: [],
          canDraw: false,
          canPassEmpty: false,
        }
      : {
          ...legalActions,
          canPassEmpty:
            game.phase === "playing" &&
            !hasStockOrRecycle(game) &&
            legalActions.playOptions.length === 0,
        };
    const scores =
      winner !== null && game.penaltyScores
        ? game.playerOrder.map((id) => game.penaltyScores[id] ?? 0)
        : null;
    return {
      currentPlayer,
      winner,
      forfeit: Boolean(s.forfeit),
      phase: game.phase,
      hand: ownHand,
      handSizes: Object.values(handCounts),
      legalActions: safeLegal,
      discardTop,
      currentSuit,
      stockCount,
      recyclableCount,
      scores,
    };
  },
};
