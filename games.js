const games = new Map(
  ["connect4", "reversi", "chess", "oldmaid"].map((id) => [
    id,
    require("./vendor/" + id),
  ]),
);
games.set("eights", require("./eights"));
const catalog = Array.from(games, ([id, g]) => ({ id, max: g.maxPlayers }));
function check(ok, status = 400) {
  if (!ok) throw Object.assign(new Error("Rejected"), { status });
}
function act(t, u, b, moderator = false) {
  const i = t?.players.indexOf(u) ?? -1;
  if (b.action === "create") {
    check(!t && games.has(b.game), 409);
    return {
      id: crypto.randomUUID(),
      game: b.game,
      players: [u],
      revision: 0,
      state: null,
    };
  }
  check(t && t.id === b.id && t.revision === b.revision, 409);
  const g = games.get(t.game);
  switch (b.action) {
    case "close":
      check(i === 0 || moderator, 403);
      return null;
    case "leave":
      check(i >= 0, 403);
      if (t.state || i === 0) return null;
      t.players.splice(i, 1);
      break;
    case "join":
      check(!t.state && i < 0 && t.players.length < g.maxPlayers, 409);
      t.players.push(u);
      break;
    case "start":
      check(i === 0 && !t.state && t.players.length >= 2, 403);
      t.state = g.createState();
      t.state._playerCount = t.players.length;
      g.initGame(t.state, t.players.length);
      if (t.state.hands?.filter((h) => h.length).length === 1) {
        t.state.loser = t.state.currentPlayer;
        t.state.winner = -1;
      }
      break;
    case "move": {
      check(
        i >= 0 && t.state?.currentPlayer === i && t.state.winner === null,
        403,
      );
      const { row, col, from, promote, cardIndex } = b;
      if (t.game === "oldmaid") check(Number.isInteger(cardIndex));
      check(
        g.handleMove(
          {
            cardId: b.cardId,
            suit: b.suit,
            draw: b.draw,
            row,
            col,
            from,
            to: { row, col },
            promote,
            cardIndex,
          },
          t.state,
          i,
        ) === null,
      );
      if (t.state.messages) t.state.messages = [];
      break;
    }
    default:
      check(false);
  }
  t.revision++;
  return t;
}
function view(t, u) {
  if (!t) return null;
  const { state, ...result } = t,
    i = t.players.indexOf(u);
  if (i < 0 || !state) return { ...result, started: !!state };
  const g = games.get(t.game);
  if (t.game === "oldmaid") {
    const { currentPlayer, handSizes, winner, loser } = state;
    return {
      ...result,
      state: {
        currentPlayer,
        handSizes,
        winner,
        loser,
        hand: state.hands[i],
        target: g.drawTarget(state, i),
      },
    };
  }
  const { moveHistory, ...safe } = g.playerView(state, i);
  return { ...result, state: safe };
}
module.exports = { act, view, check, catalog };
