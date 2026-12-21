const test = require("node:test"),
  assert = require("node:assert/strict");
const registry = require("./providers/registry");
const local = require("./providers/local");
const { runtime } = require("./games");
test("registry rejects duplicate games, missing operations and unsafe renderer declarations", () => {
  const provider = local[0],
    entry = provider.listGames()[0];
  for (const invalid of [
    { ...provider, apiVersion: 2 },
    { ...provider, move: null },
    { ...provider, capabilities: {} },
    ...["unknown", "external"].map((renderer) => ({
      ...provider,
      listGames: () => [{ ...entry, renderer }],
    })),
  ])
    assert.throws(() => registry([invalid]));
  assert.throws(
    () => registry([provider, { ...provider, id: "duplicate" }]),
    /duplicate game/,
  );
});
test("another board provider works without game-specific gateway code", () => {
  const adapter = {
    ...local[0],
    id: "fixture",
    listGames: () => [
      { ...local[0].listGames()[0], id: "fixture", min: 3, max: 3 },
    ],
    start: (game, n) => ({ currentPlayer: 0, winner: null, n }),
    move: (game, state) => {
      state.winner = 0;
      return true;
    },
    playerView: (game, s, i) => ({ winner: s.winner, seat: i }),
  };
  const { act, view } = runtime([adapter]);
  const t = act(null, "a", { action: "create", game: "fixture" });
  const apply = (action, id) =>
    act(t, id, { action, id: t.id, revision: t.revision });
  apply("join", "b");
  assert.throws(() => apply("start", "a"));
  apply("join", "c");
  apply("start", "a");
  apply("move", "a");
  assert.deepEqual(view(t, "b").state, { winner: 0, seat: 1 });
  assert.equal(view(t, "other").state, undefined);
});
