const registry = require("./providers/registry");
const local = require("./providers/local");
function runtime(providers = local) {
  const games = registry(providers);
  const { catalog } = games;
  function check(ok, status = 400) {
    if (!ok) throw Object.assign(new Error("Rejected"), { status });
  }
  function act(t, u, b, moderator = false) {
    const i = t?.players.indexOf(u) ?? -1;
    if (b.action === "create") {
      check(!t && games.get(b.game), 409);
      return {
        id: crypto.randomUUID(),
        game: b.game,
        players: [u],
        revision: 0,
        state: null,
      };
    }
    check(t && t.id === b.id && t.revision === b.revision, 409);
    const adapter = games.get(t.game);
    check(adapter, 503);
    const { provider, entry } = adapter;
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
        check(!t.state && i < 0 && t.players.length < entry.max, 409);
        t.players.push(u);
        break;
      case "start":
        check(i === 0 && !t.state && t.players.length >= entry.min, 403);
        t.state = provider.start(t.game, t.players.length);
        break;
      case "move": {
        check(
          i >= 0 && t.state?.currentPlayer === i && t.state.winner === null,
          403,
        );
        check(provider.move(t.game, t.state, i, b));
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
    const adapter = games.get(t.game);
    check(adapter, 503);
    const { provider, entry } = adapter;
    return { ...result, state: provider.playerView(t.game, state, i) };
  }
  return { act, view, check, catalog, registry: games };
}
module.exports = { ...runtime(), runtime };
