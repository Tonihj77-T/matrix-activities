const {
  createCrazyEightsGame,
  applyCrazyEightsAction,
  createCrazyEightsPlayerView,
} = require("./rules.cjs");
function update(s, game) {
  Object.assign(s, {
    game,
    currentPlayer: Number(game.activePlayerId),
    winner: game.winnerId === null ? null : Number(game.winnerId),
  });
}
module.exports = {
  maxPlayers: 8,
  createState: () => ({}),
  initGame(s, n) {
    update(
      s,
      createCrazyEightsGame({
        playerIds: Array.from({ length: n }, (_, i) => String(i)),
      }),
    );
  },
  handleMove({ cardId, suit, draw }, s, i) {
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
      hand: ownHand,
      handSizes: Object.values(handCounts),
      legalActions,
      discardTop,
      currentSuit,
      stockCount,
    };
  },
};
