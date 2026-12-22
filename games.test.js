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
    if (game === "uno") {
      for (let n = 0; n < 1500 && t.state.winner === null; n++) {
        const s = view(t, t.players[t.state.currentPlayer]).state;
        a.equal(s.drawPile, undefined);
        a.equal(s.discardPile, undefined);
        a.equal(s.hands, undefined);
        if (s.pendingWild4) a.equal(s.pendingWild4.offenderHadColor, undefined);
        const la = s.legalActions;
        if (la.initialColorChoices.length) {
          play({ color: la.initialColorChoices[0] });
        } else if (la.canChallengeWild4 || la.canAcceptWild4) {
          play({ acceptWild4: true });
        } else if (la.playOptions.length) {
          const opt = la.playOptions[0];
          play({
            cardId: opt.cardId,
            color: opt.calledColors[0],
            uno: s.hand.length === 2,
          });
        } else if (la.canDraw) {
          play({ draw: true });
        } else {
          play({ pass: true });
        }
      }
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

test("UNO enforces 108-card deck, 2p reverse-as-skip, draw-then-play, UNO catch, Wild+4 challenge privacy, and 3p leave skip", () => {
  const uno = require("./providers/builtin/uno");
  a.equal(uno.createDeck().length, 108);

  // 2-player Reverse acts as Skip
  const s = uno.createState();
  s.drawPile = [
    { id: "d1", color: "red", value: "5" },
    { id: "d2", color: "green", value: "2" },
    { id: "d3", color: "yellow", value: "9" },
    { id: "d4", color: "blue", value: "1" },
    { id: "d5", color: "red", value: "6" },
    { id: "d6", color: "green", value: "7" },
    { id: "d7", color: "blue", value: "8" },
  ];
  s.discardPile = [{ id: "top", color: "red", value: "1" }];
  s.currentColor = "red";
  s.hands = [
    [
      { id: "a1", color: "red", value: "reverse" },
      { id: "a2", color: "blue", value: "3" },
    ],
    [
      { id: "b1", color: "yellow", value: "4" },
      { id: "b2", color: "green", value: "5" },
    ],
  ];
  s.handSizes = [2, 2];
  s.unoCalled = [false, false];
  a.equal(uno.handleMove({ cardId: "a1" }, s, 0), null); // forgot UNO -> vulnerable!
  a.equal(s.currentPlayer, 0); // reverse acts as skip in 2p
  a.equal(s.unoVulnerable, 0);
  a.equal(uno.handleMove({ callUno: true }, s, 0), null); // self-calls before caught
  a.equal(s.unoCalled[0], true);
  a.equal(s.unoVulnerable, null);

  // 3-player Wild+4 challenge (bluff caught -> offender draws 4, target keeps turn)
  const w = uno.createState();
  w.drawPile = [
    { id: "d1", color: "red", value: "1" },
    { id: "d2", color: "blue", value: "2" },
    { id: "d3", color: "green", value: "3" },
    { id: "d4", color: "yellow", value: "4" },
    { id: "d5", color: "red", value: "5" },
    { id: "d6", color: "blue", value: "6" },
    { id: "d7", color: "green", value: "7" },
  ];
  w.discardPile = [{ id: "top", color: "red", value: "2" }];
  w.currentColor = "red";
  w.hands = [
    [
      { id: "a1", color: "wild", value: "wild4" },
      { id: "a2", color: "red", value: "9" }, // bluff! holds red
    ],
    [
      { id: "b1", color: "blue", value: "4" },
      { id: "b2", color: "green", value: "5" },
    ],
    [
      { id: "c1", color: "yellow", value: "6" },
      { id: "c2", color: "green", value: "7" },
    ],
  ];
  w.handSizes = [2, 2, 2];
  w.unoCalled = [false, false, false];
  a.equal(uno.handleMove({ cardId: "a1", color: "blue" }, w, 0), null);
  a.equal(w.phase, "challenge-wild4");
  a.equal(w.currentPlayer, 1);
  // Privacy: offenderHadColor must never leak to any player view.
  a.equal(uno.playerView(w, 1).pendingWild4.offenderHadColor, undefined);
  a.equal(uno.playerView(w, 2).pendingWild4.offenderHadColor, undefined);
  // Catch missed UNO before resolving challenge (doesn't consume turn!)
  a.equal(uno.handleMove({ catchUno: true }, w, 1), null);
  a.equal(w.hands[0].length, 3);
  a.equal(w.currentPlayer, 1);
  a.equal(w.phase, "challenge-wild4");
  // Challenge the Wild+4 bluff: seat 0 draws 4, seat 1 keeps turn!
  a.equal(uno.handleMove({ challengeWild4: true }, w, 1), null);
  a.equal(w.hands[0].length, 7);
  a.equal(w.currentPlayer, 1);
  a.equal(w.phase, "play");

  // 3-player leave resilience via games.js skips departed player cleanly
  let t = act(null, "a", { action: "create", game: "uno" });
  const doIt = (u, action, b = {}) => {
    t = act(t, u, { id: t.id, revision: t.revision, action, ...b });
  };
  doIt("b", "join");
  doIt("c", "join");
  doIt("a", "start");
  doIt("a", "leave");
  a.equal(t.state.winner, null);
  a.notEqual(t.state.currentPlayer, 0);
  a.equal(t.host, "b");
  a.deepEqual(t.left, ["a"]);
});
