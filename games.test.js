const test = require("node:test"),
  a = require("node:assert/strict"),
  { act, view, catalog } = require("./games");

for (const { id: game } of catalog)
  test(game, () => {
    let t = act(null, "a", { action: "create", game });
    function doIt(u, action, b = {}) {
      t = act(t, u, { id: t.id, revision: t.revision, action, ...b });
    }
    doIt("b", "join");
    if (game === "oldmaid" || game === "eights") doIt("c", "join");
    a.throws(() => doIt("b", "start"));
    doIt("a", "start");
    a.equal(view(t, "x").state, undefined);
    a.throws(() => doIt("x", "move", { col: 2 }));
    const play = (m) => doIt(t.players[t.state.currentPlayer], "move", m);
    if (game === "eights") {
      for (let n = 0; n < 1000 && t.state.winner === null; n++) {
        const s = view(t, t.players[t.state.currentPlayer]).state;
        a.equal(s.deck, undefined);
        a.equal(s.game, undefined);
        const opt = s.legalActions.playOptions[0];
        const suit = s.legalActions.initialSuitChoices[0];
        play(
          suit
            ? { suit }
            : opt
              ? { cardId: opt.cardId, suit: opt.calledSuits[0] }
              : { draw: true },
        );
      }
      a.notEqual(t.state.winner, null);
    }
    if (game === "chinesechess") {
      for (const [seat, user] of ["a", "b"].entries()) {
        const { legalMoves } = view(t, user).state;
        a.ok(legalMoves.length > 0);
        const { from, to } = legalMoves[0];
        play({ from, ...to });
        a.equal(t.state.board[to.row][to.col].side, seat);
        a.equal(view(t, user).state.legalMoves.length, 0);
      }
    }
    if (game === "connect4") {
      for (const col of [0, 1, 0, 1, 0, 1, 0]) play({ col });
      a.equal(t.state.winner, 0);
    }
    if (game === "tictactoe") {
      for (const [row, col] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
      ])
        play({ row, col });
      a.equal(t.state.winner, 0);
    }
    if (game === "gomoku") {
      for (let i = 0; i < 4; i++) {
        play({ row: 5, col: 3 + i });
        play({ row: 6, col: 3 + i });
      }
      play({ row: 5, col: 7 });
      a.equal(t.state.winner, 0);
    }
    if (game === "checkers") {
      const s0 = view(t, "a").state;
      a.ok(s0.legalMoves.length > 0);
      const first = s0.legalMoves[0];
      play({ from: first.from, row: first.to.row, col: first.to.col });
      a.equal(t.state.currentPlayer, 1);
      const s1 = view(t, "b").state;
      const reply = s1.legalMoves[0];
      play({ from: reply.from, row: reply.to.row, col: reply.to.col });
      a.equal(t.state.currentPlayer, 0);
    }
    if (game === "chess") {
      play({ from: { row: 6, col: 4 }, row: 4, col: 4 });
      play({ from: { row: 1, col: 4 }, row: 3, col: 4 });
      a.equal(t.state.board[3][4].type, "P");
    }
    if (game === "reversi") {
      for (let i = 0; i < 60 && t.state.winner === null; i++)
        play(view(t, t.players[t.state.currentPlayer]).state.legalMoves[0]);
      a.notEqual(t.state.winner, null);
    }
    if (game === "oldmaid") {
      for (let n = 0; n < 2000 && t.state.winner === null; n++) {
        const s = view(t, "a").state;
        a.deepEqual(s.hand, t.state.hands[0]);
        a.equal(s.hands, undefined);
        a.equal(s.lastDraw, undefined);
        play({
          cardIndex: require("node:crypto").randomInt(
            t.state.hands[
              require("./vendor/oldmaid").drawTarget(
                t.state,
                t.state.currentPlayer,
              )
            ].length,
          ),
        });
      }
      a.notEqual(t.state.loser, null);
    }
  });

test("rematch rotates starting player and resets finished local games", () => {
  let t = act(null, "a", { action: "create", game: "tictactoe" });
  const doIt = (u, action, b = {}) => {
    t = act(t, u, { id: t.id, revision: t.revision, action, ...b });
  };
  doIt("b", "join");
  doIt("a", "start");
  a.throws(() => doIt("a", "rematch"));
  for (const [row, col] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [0, 2],
  ]) {
    doIt(t.players[t.state.currentPlayer], "move", { row, col });
  }
  const finishedView = view(t, "a").state;
  a.equal(finishedView.winner, 0);
  a.equal(finishedView.winningLine.length, 3);
  a.deepEqual(finishedView.lastMove, { row: 0, col: 2 });

  doIt("b", "rematch");
  a.deepEqual(t.players, ["b", "a"]);
  a.equal(t.host, "a");
  a.equal(t.state.winner, null);
  a.equal(t.state.currentPlayer, 0);
  a.equal(view(t, "b").state.lastMove, null);
});
