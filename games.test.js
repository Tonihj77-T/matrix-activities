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
        if (s.lastDraw) {
          const sees = s.lastDraw.from === 0 || s.lastDraw.to === 0;
          if (sees) a.ok(s.lastDraw.card);
          else a.equal(s.lastDraw.card, null);
        }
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
  // Challenge the Wild+4 bluff: seat 0 draws 4, seat 1 keeps turn, color reverts!
  a.equal(uno.handleMove({ challengeWild4: true }, w, 1), null);
  a.equal(w.hands[0].length, 7);
  a.equal(w.currentPlayer, 1);
  a.equal(w.currentColor, "red");
  a.equal(w.lastEvent.color, "red");
  a.equal(w.phase, "play");

  // 2-player out-of-turn catchUno on Skip / Reverse / Draw 2
  let t2 = act(null, "a", { action: "create", game: "uno" });
  const do2 = (u, action, b = {}) => {
    t2 = act(t2, u, { id: t2.id, revision: t2.revision, action, ...b });
  };
  do2("b", "join");
  do2("a", "start");
  t2.state.drawPile = [
    { id: "d1", color: "red", value: "5" },
    { id: "d2", color: "green", value: "2" },
    { id: "d3", color: "yellow", value: "9" },
    { id: "d4", color: "blue", value: "1" },
  ];
  t2.state.discardPile = [{ id: "top", color: "red", value: "1" }];
  t2.state.currentColor = "red";
  t2.state.phase = "play";
  t2.state.currentPlayer = 0;
  t2.state.hands = [
    [
      { id: "a1", color: "red", value: "skip" },
      { id: "a2", color: "blue", value: "3" },
    ],
    [
      { id: "b1", color: "yellow", value: "4" },
      { id: "b2", color: "green", value: "5" },
    ],
  ];
  t2.state.handSizes = [2, 2];
  t2.state.unoCalled = [false, false];
  t2.state.unoVulnerable = null;
  do2("a", "move", { cardId: "a1" }); // skips b -> still a's turn, vulnerable!
  a.equal(t2.state.currentPlayer, 0);
  a.equal(view(t2, "b").state.legalActions.canCatchUno, true);
  do2("b", "move", { catchUno: true }); // b catches a out of turn!
  a.equal(t2.state.hands[0].length, 3);
  a.equal(t2.state.unoVulnerable, null);
  a.equal(t2.state.currentPlayer, 0);

  // Finishing on Wild+4 draws 4 for next player before computing winPoints/scores
  const fin = uno.createState();
  fin.drawPile = [
    { id: "d1", color: "green", value: "9" },
    { id: "d2", color: "yellow", value: "8" },
    { id: "d3", color: "blue", value: "7" },
    { id: "d4", color: "red", value: "6" },
  ];
  fin.discardPile = [{ id: "top", color: "red", value: "2" }];
  fin.currentColor = "red";
  fin.hands = [
    [{ id: "a1", color: "wild", value: "wild4" }],
    [{ id: "b1", color: "blue", value: "5" }],
  ];
  fin.handSizes = [1, 1];
  fin.unoCalled = [true, true];
  a.equal(uno.handleMove({ cardId: "a1", color: "blue" }, fin, 0), null);
  a.equal(fin.winner, 0);
  a.equal(fin.hands[1].length, 5);
  a.equal(fin.scores[0], 0);
  a.equal(fin.scores[1], 5 + 6 + 7 + 8 + 9);
  a.equal(uno.playerView(fin, 0).winPoints, 35);
  a.deepEqual(uno.playerView(fin, 0).scores, [0, 35]);

  // Draw-then-play pass + recyclableCount when draw pile is empty
  const dp = uno.createState();
  dp.drawPile = [{ id: "d1", color: "red", value: "7" }];
  dp.discardPile = [
    { id: "old1", color: "green", value: "2" },
    { id: "old2", color: "blue", value: "3" },
    { id: "top", color: "red", value: "4" },
  ];
  dp.currentColor = "red";
  dp.hands = [
    [{ id: "a1", color: "yellow", value: "9" }],
    [{ id: "b1", color: "blue", value: "1" }],
  ];
  dp.handSizes = [1, 1];
  dp.unoCalled = [true, true];
  a.equal(uno.handleMove({ draw: true }, dp, 0), null);
  a.equal(dp.phase, "drawn");
  a.equal(dp.drawnCardId, "d1");
  a.equal(uno.playerView(dp, 0).stockCount, 0);
  a.equal(uno.playerView(dp, 0).recyclableCount, 2);
  a.equal(uno.playerView(dp, 0).legalActions.canDraw, false);
  a.equal(uno.playerView(dp, 0).legalActions.canPass, true);
  a.equal(uno.handleMove({ pass: true }, dp, 0), null);
  a.equal(dp.currentPlayer, 1);
  a.equal(dp.phase, "play");
  a.equal(uno.playerView(dp, 1).legalActions.canDraw, true);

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

  // 10-player UNO game completes cleanly with full card conservation
  let big = act(null, "p0", { action: "create", game: "uno" });
  for (let i = 1; i < 10; i++) {
    big = act(big, "p" + i, {
      id: big.id,
      revision: big.revision,
      action: "join",
    });
  }
  big = act(big, "p0", { id: big.id, revision: big.revision, action: "start" });
  a.equal(big.players.length, 10);
  for (let n = 0; n < 3000 && big.state.winner === null; n++) {
    const u = big.players[big.state.currentPlayer];
    const s = view(big, u).state;
    const la = s.legalActions;
    const move = la.initialColorChoices.length
      ? { color: la.initialColorChoices[0] }
      : la.canAcceptWild4
        ? { acceptWild4: true }
        : la.playOptions.length
          ? {
              cardId: la.playOptions[0].cardId,
              color: la.playOptions[0].calledColors[0],
              uno: s.hand.length === 2,
            }
          : la.canDraw
            ? { draw: true }
            : { pass: true };
    big = act(big, u, {
      id: big.id,
      revision: big.revision,
      action: "move",
      ...move,
    });
  }
  a.notEqual(big.state.winner, null);
  big = act(big, "p0", {
    id: big.id,
    revision: big.revision,
    action: "rematch",
  });
  a.equal(big.state.winner, null);
  a.equal(big.players[0], "p1");

  // Empty-deck deadlock resolves by lowest hand points (and draws on tie)
  const deadWin = uno.createState();
  deadWin.drawPile = [];
  deadWin.discardPile = [{ id: "top", color: "red", value: "5" }];
  deadWin.currentColor = "red";
  deadWin.hands = [
    [{ id: "a1", color: "blue", value: "9" }],
    [{ id: "b1", color: "green", value: "2" }],
  ];
  deadWin.handSizes = [1, 1];
  deadWin.unoCalled = [true, true];
  a.equal(uno.handleMove({ pass: true }, deadWin, 0), null);
  a.equal(deadWin.winner, null);
  a.equal(uno.handleMove({ pass: true }, deadWin, 1), null);
  a.equal(deadWin.winner, 1);
  a.equal(deadWin.winPoints, 9);
  a.equal(deadWin.lastEvent.type, "win-empty");

  const deadDraw = uno.createState();
  deadDraw.drawPile = [];
  deadDraw.discardPile = [{ id: "top", color: "red", value: "5" }];
  deadDraw.currentColor = "red";
  deadDraw.hands = [
    [{ id: "a1", color: "blue", value: "4" }],
    [{ id: "b1", color: "green", value: "4" }],
  ];
  deadDraw.handSizes = [1, 1];
  deadDraw.unoCalled = [true, true];
  a.equal(uno.handleMove({ pass: true }, deadDraw, 0), null);
  a.equal(uno.handleMove({ pass: true }, deadDraw, 1), null);
  a.equal(deadDraw.winner, -1);
  a.equal(deadDraw.winPoints, 0);
  a.deepEqual(deadDraw.scores, [4, 4]);

  // Vulnerable player leaving clears unoVulnerable so remaining players are not prompted for a ghost
  let tv = act(null, "a", { action: "create", game: "uno" });
  const dov = (u, action, b = {}) => {
    tv = act(tv, u, { id: tv.id, revision: tv.revision, action, ...b });
  };
  dov("b", "join");
  dov("c", "join");
  dov("a", "start");
  tv.state.drawPile = [{ id: "d1", color: "yellow", value: "3" }];
  tv.state.discardPile = [{ id: "top", color: "red", value: "1" }];
  tv.state.currentColor = "red";
  tv.state.phase = "play";
  tv.state.currentPlayer = 0;
  tv.state.hands = [
    [
      { id: "a1", color: "red", value: "2" },
      { id: "a2", color: "blue", value: "9" },
    ],
    [
      { id: "b1", color: "green", value: "4" },
      { id: "b2", color: "blue", value: "5" },
    ],
    [
      { id: "c1", color: "yellow", value: "6" },
      { id: "c2", color: "green", value: "7" },
    ],
  ];
  tv.state.handSizes = [2, 2, 2];
  tv.state.unoCalled = [false, false, false];
  tv.state.unoVulnerable = null;
  dov("a", "move", { cardId: "a1" }); // a forgot UNO
  a.equal(tv.state.unoVulnerable, 0);
  dov("a", "leave");
  a.equal(tv.state.unoVulnerable, null);
  a.equal(view(tv, "b").state.legalActions.canCatchUno, false);
});

test("UNO rejects invalid catchUno requests and preserves fairness when players leave", () => {
  // catchUno before start returns 409 (not 503), extraneous fields return 400
  let pre = act(null, "a", { action: "create", game: "uno" });
  pre = act(pre, "b", { id: pre.id, revision: pre.revision, action: "join" });
  a.throws(
    () =>
      act(pre, "b", {
        id: pre.id,
        revision: pre.revision,
        action: "move",
        catchUno: true,
      }),
    (err) => err.status === 409,
  );
  pre = act(pre, "a", { id: pre.id, revision: pre.revision, action: "start" });
  a.throws(
    () =>
      act(pre, "b", {
        id: pre.id,
        revision: pre.revision,
        action: "move",
        catchUno: true,
        cardId: "fake",
      }),
    (err) => err.status === 400,
  );

  // Departed player who was unoVulnerable has vulnerability cleared
  let vuln = act(null, "a", { action: "create", game: "uno" });
  vuln = act(vuln, "b", {
    id: vuln.id,
    revision: vuln.revision,
    action: "join",
  });
  vuln = act(vuln, "c", {
    id: vuln.id,
    revision: vuln.revision,
    action: "join",
  });
  vuln = act(vuln, "a", {
    id: vuln.id,
    revision: vuln.revision,
    action: "start",
  });
  vuln.state.direction = 1;
  vuln.state.unoVulnerable = 0;
  vuln.state.hands[0] = [{ id: "a1", color: "red", value: "5" }];
  vuln.state.handSizes = vuln.state.hands.map((h) => h.length);
  vuln.state.currentPlayer = 1;
  vuln = act(vuln, "a", {
    id: vuln.id,
    revision: vuln.revision,
    action: "leave",
  });
  a.equal(vuln.state.unoVulnerable, null);
  a.equal(view(vuln, "b").state.legalActions.canCatchUno, false);

  // Intermediate leave runs skipTurn without clearing another active player's vulnerability
  // or making the departed player UNO-vulnerable when playing down to 1 card
  let mid = act(null, "a", { action: "create", game: "uno" });
  mid = act(mid, "b", { id: mid.id, revision: mid.revision, action: "join" });
  mid = act(mid, "c", { id: mid.id, revision: mid.revision, action: "join" });
  mid = act(mid, "a", { id: mid.id, revision: mid.revision, action: "start" });
  mid.state.phase = "play";
  mid.state.drawPile = [];
  mid.state.discardPile = [{ id: "top", color: "red", value: "1" }];
  mid.state.currentColor = "red";
  mid.state.direction = 1;
  mid.state.hands = [
    [{ id: "a1", color: "blue", value: "9" }],
    [
      { id: "b1", color: "red", value: "2" },
      { id: "b2", color: "green", value: "3" },
    ],
    [{ id: "c1", color: "yellow", value: "4" }],
  ];
  mid.state.handSizes = [1, 2, 1];
  mid.state.unoCalled = [false, false, true];
  mid.state.unoVulnerable = 0;
  mid.state.currentPlayer = 1;
  mid = act(mid, "b", { id: mid.id, revision: mid.revision, action: "leave" });
  a.equal(mid.state.currentPlayer, 2);
  a.equal(mid.state.unoVulnerable, 0);

  // Departed player with 1 card and empty deck passes via passAbandoned without winning
  let ab = act(null, "a", { action: "create", game: "uno" });
  ab = act(ab, "b", { id: ab.id, revision: ab.revision, action: "join" });
  ab = act(ab, "c", { id: ab.id, revision: ab.revision, action: "join" });
  ab = act(ab, "a", { id: ab.id, revision: ab.revision, action: "start" });
  ab.state.phase = "play";
  ab.state.drawPile = [];
  ab.state.discardPile = [{ id: "top", color: "red", value: "1" }];
  ab.state.currentColor = "red";
  ab.state.direction = 1;
  ab.state.hands = [
    [{ id: "a1", color: "red", value: "5" }],
    [{ id: "b1", color: "blue", value: "2" }],
    [{ id: "c1", color: "green", value: "3" }],
  ];
  ab.state.handSizes = [1, 1, 1];
  ab.state.unoCalled = [true, true, true];
  ab.state.currentPlayer = 0;
  ab = act(ab, "a", { id: ab.id, revision: ab.revision, action: "leave" });
  a.equal(ab.state.winner, null);
  a.equal(ab.state.currentPlayer, 1);
  a.equal(ab.state.hands[0].length, 1);
  // Remaining active players pass once each -> active player with lowest score wins (not departed seat 0)
  ab.state.hands[1] = [{ id: "b1", color: "blue", value: "9" }];
  ab.state.hands[2] = [{ id: "c1", color: "green", value: "6" }];
  ab.state.hands[0] = [{ id: "a1", color: "red", value: "1" }]; // lowest overall, but abandoned!
  ab = act(ab, "b", {
    id: ab.id,
    revision: ab.revision,
    action: "move",
    pass: true,
  });
  a.equal(ab.state.winner, null);
  ab = act(ab, "c", {
    id: ab.id,
    revision: ab.revision,
    action: "move",
    pass: true,
  });
  a.equal(ab.state.winner, 2);

  // Reverse acts as Skip when 3-player UNO drops to 2 active seats
  let rev2 = act(null, "a", { action: "create", game: "uno" });
  rev2 = act(rev2, "b", {
    id: rev2.id,
    revision: rev2.revision,
    action: "join",
  });
  rev2 = act(rev2, "c", {
    id: rev2.id,
    revision: rev2.revision,
    action: "join",
  });
  rev2 = act(rev2, "a", {
    id: rev2.id,
    revision: rev2.revision,
    action: "start",
  });
  rev2.state.phase = "play";
  rev2.state.direction = 1;
  rev2.state.discardPile = [{ id: "top", color: "red", value: "1" }];
  rev2.state.currentColor = "red";
  rev2.state.hands = [
    [
      { id: "a1", color: "red", value: "reverse" },
      { id: "a2", color: "blue", value: "3" },
    ],
    [{ id: "b1", color: "yellow", value: "4" }],
    [{ id: "c1", color: "green", value: "5" }],
  ];
  rev2.state.handSizes = [2, 1, 1];
  rev2.state.currentPlayer = 0;
  rev2 = act(rev2, "c", {
    id: rev2.id,
    revision: rev2.revision,
    action: "leave",
  });
  rev2 = act(rev2, "a", {
    id: rev2.id,
    revision: rev2.revision,
    action: "move",
    cardId: "a1",
    uno: true,
  });
  a.equal(rev2.state.currentPlayer, 0);
  a.equal(rev2.state.lastEvent.type, "reverse-skip");

  // Wild+4 offender leaving mid-challenge cancels the challenge and restores prevColor
  let w4 = act(null, "a", { action: "create", game: "uno" });
  w4 = act(w4, "b", { id: w4.id, revision: w4.revision, action: "join" });
  w4 = act(w4, "c", { id: w4.id, revision: w4.revision, action: "join" });
  w4 = act(w4, "a", { id: w4.id, revision: w4.revision, action: "start" });
  w4.state.phase = "play";
  w4.state.discardPile = [{ id: "top", color: "green", value: "3" }];
  w4.state.currentColor = "green";
  w4.state.direction = 1;
  w4.state.hands = [
    [
      { id: "a1", color: "wild", value: "wild4" },
      { id: "a2", color: "yellow", value: "9" },
    ],
    [{ id: "b1", color: "blue", value: "4" }],
    [{ id: "c1", color: "red", value: "5" }],
  ];
  w4.state.handSizes = [2, 1, 1];
  w4.state.currentPlayer = 0;
  w4 = act(w4, "a", {
    id: w4.id,
    revision: w4.revision,
    action: "move",
    cardId: "a1",
    color: "blue",
  });
  a.equal(w4.state.phase, "challenge-wild4");
  w4 = act(w4, "a", { id: w4.id, revision: w4.revision, action: "leave" });
  a.equal(w4.state.phase, "play");
  a.equal(w4.state.pendingWild4, null);
  a.equal(w4.state.currentColor, "green");
  a.equal(w4.state.currentPlayer, 1);
  a.equal(w4.state.lastEvent.type, "wild4-cancelled");
});

test("UNO mixed payload, Wild+4 target leave re-route, empty-deck leave resolution, opening Wild leave, and win-play target", () => {
  const uno = require("./providers/builtin/uno");

  // Mixed payload rejected inside handleMove directly as well
  const mx = uno.createState();
  mx.discardPile = [{ id: "top", color: "red", value: "1" }];
  mx.currentColor = "red";
  mx.hands = [
    [{ id: "a1", color: "red", value: "2" }],
    [{ id: "b1", color: "blue", value: "3" }],
  ];
  mx.handSizes = [1, 1];
  mx.unoCalled = [false, false];
  mx.unoVulnerable = 0;
  a.equal(
    uno.handleMove({ catchUno: true, cardId: "b1" }, mx, 1),
    "Ambiguous move",
  );

  // Wild+4 target leaves in 3p game -> challenge re-routes to next active player
  let wt = act(null, "a", { action: "create", game: "uno" });
  wt = act(wt, "b", { id: wt.id, revision: wt.revision, action: "join" });
  wt = act(wt, "c", { id: wt.id, revision: wt.revision, action: "join" });
  wt = act(wt, "a", { id: wt.id, revision: wt.revision, action: "start" });
  wt.state.phase = "play";
  wt.state.direction = 1;
  wt.state.discardPile = [{ id: "top", color: "red", value: "1" }];
  wt.state.currentColor = "red";
  wt.state.hands = [
    [
      { id: "a1", color: "wild", value: "wild4" },
      { id: "a2", color: "blue", value: "9" },
    ],
    [{ id: "b1", color: "green", value: "4" }],
    [{ id: "c1", color: "yellow", value: "5" }],
  ];
  wt.state.handSizes = [2, 1, 1];
  wt.state.currentPlayer = 0;
  wt = act(wt, "a", {
    id: wt.id,
    revision: wt.revision,
    action: "move",
    cardId: "a1",
    color: "yellow",
  });
  a.equal(wt.state.phase, "challenge-wild4");
  a.equal(wt.state.pendingWild4.target, 1);
  wt = act(wt, "b", { id: wt.id, revision: wt.revision, action: "leave" });
  a.equal(wt.state.phase, "challenge-wild4");
  a.equal(wt.state.pendingWild4.target, 2);
  a.equal(wt.state.currentPlayer, 2);

  // Empty-deck passes re-checked when remaining player leaves
  let ep = act(null, "a", { action: "create", game: "uno" });
  ep = act(ep, "b", { id: ep.id, revision: ep.revision, action: "join" });
  ep = act(ep, "c", { id: ep.id, revision: ep.revision, action: "join" });
  ep = act(ep, "a", { id: ep.id, revision: ep.revision, action: "start" });
  ep.state.phase = "play";
  ep.state.drawPile = [];
  ep.state.discardPile = [{ id: "top", color: "red", value: "5" }];
  ep.state.currentColor = "red";
  ep.state.hands = [
    [{ id: "a1", color: "blue", value: "9" }],
    [{ id: "b1", color: "green", value: "2" }],
    [{ id: "c1", color: "yellow", value: "8" }],
  ];
  ep.state.handSizes = [1, 1, 1];
  ep.state.direction = 1;
  ep.state.emptyPassSeats = [];
  ep.state.consecutiveEmptyPasses = 0;
  ep.state.currentPlayer = 0;
  ep = act(ep, "a", {
    id: ep.id,
    revision: ep.revision,
    action: "move",
    pass: true,
  });
  ep = act(ep, "b", {
    id: ep.id,
    revision: ep.revision,
    action: "move",
    pass: true,
  });
  a.equal(ep.state.winner, null);
  const epSnap = {
    ...ep,
    players: [...ep.players],
    left: [...(ep.left || [])],
    state: structuredClone(ep.state),
  };
  const epKeep = act(epSnap, "a", {
    id: ep.id,
    revision: ep.revision,
    action: "leave",
  });
  a.equal(epKeep.state.winner, null);
  ep = act(ep, "c", { id: ep.id, revision: ep.revision, action: "leave" });
  a.equal(ep.state.winner, 1);
  a.equal(ep.state.lastEvent.type, "win-empty");

  // Opening Wild seat-0 leave preserves choose-initial-color for seat 1
  let ow = act(null, "a", { action: "create", game: "uno" });
  ow = act(ow, "b", { id: ow.id, revision: ow.revision, action: "join" });
  ow = act(ow, "c", { id: ow.id, revision: ow.revision, action: "join" });
  ow = act(ow, "a", { id: ow.id, revision: ow.revision, action: "start" });
  ow.state.phase = "choose-initial-color";
  ow.state.direction = 1;
  ow.state.currentColor = null;
  ow.state.currentPlayer = 0;
  ow.state.discardPile = [{ id: "s0", color: "wild", value: "wild" }];
  ow = act(ow, "a", { id: ow.id, revision: ow.revision, action: "leave" });
  a.equal(ow.state.phase, "choose-initial-color");
  a.equal(ow.state.currentPlayer, 1);
  a.equal(view(ow, "b").state.legalActions.initialColorChoices.length, 4);

  // win-play includes target when winning with +2 or +4
  const wp = uno.createState();
  wp.drawPile = [
    { id: "d1", color: "blue", value: "4" },
    { id: "d2", color: "green", value: "5" },
  ];
  wp.discardPile = [{ id: "top", color: "red", value: "1" }];
  wp.currentColor = "red";
  wp.hands = [
    [{ id: "a1", color: "red", value: "draw2" }],
    [{ id: "b1", color: "yellow", value: "3" }],
  ];
  wp.handSizes = [1, 1];
  wp.unoCalled = [true, true];
  a.equal(uno.handleMove({ cardId: "a1" }, wp, 0), null);
  a.equal(wp.lastEvent.type, "win-play");
  a.equal(wp.lastEvent.target, 1);
  a.equal(wp.lastEvent.count, 2);
});

test("3-player Crazy Eights and Old Maid leave resilience and message masking", () => {
  // Crazy Eights 3-player leave skips abandoned seat cleanly
  let e8 = act(null, "a", { action: "create", game: "eights" });
  e8 = act(e8, "b", { id: e8.id, revision: e8.revision, action: "join" });
  e8 = act(e8, "c", { id: e8.id, revision: e8.revision, action: "join" });
  e8 = act(e8, "a", { id: e8.id, revision: e8.revision, action: "start" });
  const leaver = e8.players[e8.state.currentPlayer];
  const leaverIdx = e8.state.currentPlayer;
  e8 = act(e8, leaver, { id: e8.id, revision: e8.revision, action: "leave" });
  a.equal(e8.state.winner, null);
  a.notEqual(e8.state.currentPlayer, leaverIdx);
  a.throws(() =>
    act(e8, leaver, {
      id: e8.id,
      revision: e8.revision,
      action: "move",
      draw: true,
    }),
  );
  const nextUser = e8.players[e8.state.currentPlayer];
  const nextView = view(e8, nextUser).state;
  const opt = nextView.legalActions.playOptions[0];
  const suit = nextView.legalActions.initialSuitChoices[0];
  e8 = act(e8, nextUser, {
    id: e8.id,
    revision: e8.revision,
    action: "move",
    ...(suit
      ? { suit }
      : opt
        ? { cardId: opt.cardId, suit: opt.calledSuits[0] }
        : { draw: true }),
  });
  a.notEqual(e8.state.currentPlayer, leaverIdx);

  // Old Maid 3-player leave redistributes cards, masks 3rd-party messages, and removes emoji
  let om = act(null, "a", { action: "create", game: "oldmaid" });
  om = act(om, "b", { id: om.id, revision: om.revision, action: "join" });
  om = act(om, "c", { id: om.id, revision: om.revision, action: "join" });
  om = act(om, "a", { id: om.id, revision: om.revision, action: "start" });
  om.state.hands = [
    [
      { rank: "2", suit: "s", id: "2s" },
      { rank: "Joker", suit: "", id: "J1" },
    ],
    [
      { rank: "3", suit: "h", id: "3h" },
      { rank: "4", suit: "c", id: "4c" },
    ],
    [
      { rank: "2", suit: "d", id: "2d" },
      { rank: "3", suit: "s", id: "3s" },
    ],
  ];
  om.state.handSizes = [2, 2, 2];
  om.state.currentPlayer = 0;
  om.state.messages = [];
  om = act(om, "a", {
    id: om.id,
    revision: om.revision,
    action: "move",
    cardIndex: 0,
  });
  const cView = view(om, "c").state;
  const drawMsg = cView.messages.find((m) => m.kind === "draw");
  a.ok(drawMsg);
  a.equal(drawMsg.cardDrawn, null);
  a.equal(
    om.state.messages.some((m) => String(m.text || "").includes("\u2705")),
    false,
  );
  // Active seat c leaves -> Joker remains with active players, no ghost draw
  om = act(om, "c", { id: om.id, revision: om.revision, action: "leave" });
  const remainingCards = [...om.state.hands[0], ...om.state.hands[1]];
  if (om.state.winner === null) {
    a.ok(remainingCards.some((c) => c.rank === "Joker"));
    a.notEqual(om.state.currentPlayer, 2);
  }
  a.equal(om.state.hands[2].length, 0);
});

test("spectatorView exposes public state with zero private leaks while default view stays hidden", () => {
  for (const game of ["connect4", "chess", "uno", "eights", "oldmaid"]) {
    let t = act(null, "a", { action: "create", game });
    t = act(t, "b", { id: t.id, revision: t.revision, action: "join" });
    t = act(t, "a", { id: t.id, revision: t.revision, action: "start" });
    a.equal(view(t, "x").state, undefined);
    const spec = view(t, "x", { allowSpectator: true }).state;
    a.equal(spec.spectator, true);
    if (game === "uno") {
      a.deepEqual(spec.hand, []);
      a.equal(spec.drawnCardId, null);
      a.equal(spec.legalActions.canDraw, false);
      a.deepEqual(spec.legalActions.playOptions, []);
    } else if (game === "eights") {
      a.deepEqual(spec.hand, []);
      a.equal(spec.legalActions.canDraw, false);
      a.deepEqual(spec.legalActions.playOptions, []);
    } else if (game === "oldmaid") {
      a.deepEqual(spec.hand, []);
      a.equal(spec.target, -1);
      a.ok(spec.messages.every((m) => m.cardDrawn === null));
    } else {
      a.ok(Array.isArray(spec.board));
      a.deepEqual(spec.legalMoves, []);
    }
  }
});

test("table summaries expose yourTurn and unoAlert accurately and Crazy Eights resolves empty stock when a player leaves", () => {
  const { summary, registry } = require("./games");
  a.equal(registry.getProvider("builtin").capabilities.spectators, true);
  a.equal(registry.getProvider("crazy-eights").capabilities.spectators, true);

  let u = act(null, "a", { action: "create", game: "uno" });
  u = act(u, "b", { id: u.id, revision: u.revision, action: "join" });
  u = act(u, "a", { id: u.id, revision: u.revision, action: "start" });
  u.state.currentPlayer = 0;
  u.state.unoVulnerable = 1;
  a.equal(summary(u, "a").yourTurn, true);
  a.equal(summary(u, "b").yourTurn, false);
  a.equal(summary(u, "a").unoAlert, true);
  a.equal(summary(u, "b").unoAlert, false);
  a.equal(summary(u, "spectator").yourTurn, false);
  a.equal(summary(u, "spectator").unoAlert, false);

  const penaltyOf = (cards) =>
    cards.reduce(
      (sum, c) => sum + (c.rank === 8 ? 50 : c.rank >= 11 ? 10 : c.rank),
      0,
    );
  const setupEmptyStock = (
    playerCount,
    { unplayableForSeat0 = false } = {},
  ) => {
    let tbl = act(null, "a", { action: "create", game: "eights" });
    const ids = ["b", "c"].slice(0, playerCount - 1);
    for (const pid of ids) {
      tbl = act(tbl, pid, {
        id: tbl.id,
        revision: tbl.revision,
        action: "join",
      });
    }
    tbl = act(tbl, "a", {
      id: tbl.id,
      revision: tbl.revision,
      action: "start",
    });
    const zones = { ...tbl.state.game.deck.zones };
    const hands = Array.from({ length: playerCount }, (_, i) => [
      ...(zones["hand:" + i] || []),
    ]);
    const pool = [...(zones.draw || []), ...(zones.discard || [])];
    const nonEightIdx = pool.findIndex((c) => c.rank !== 8);
    const [topCard] = pool.splice(nonEightIdx >= 0 ? nonEightIdx : 0, 1);
    if (unplayableForSeat0) {
      const all = [...hands.flat(), ...pool];
      const canPlay = (c) =>
        c.rank === 8 || c.suit === topCard.suit || c.rank === topCard.rank;
      const blocked = all.filter((c) => !canPlay(c));
      const rest = all.filter(canPlay);
      hands.forEach((h) => (h.length = 0));
      // Give seats 0 and 1 unplayable cards; assign the rest to seat 2.
      hands[0].push(blocked.shift());
      hands[1].push(blocked.shift());
      hands[2].push(...blocked, ...rest);
    } else {
      pool.forEach((c, idx) => hands[idx % playerCount].push(c));
    }
    const nextZones = { ...zones, draw: [], discard: [topCard] };
    hands.forEach((h, i) => {
      nextZones["hand:" + i] = h;
    });
    tbl.state.game = {
      ...tbl.state.game,
      phase: "playing",
      activePlayerId: "0",
      currentSuit: topCard.suit,
      deck: { ...tbl.state.game.deck, zones: nextZones },
    };
    tbl.state.currentPlayer = 0;
    tbl.state.emptyPassSeats = [];
    tbl.state.consecutiveEmptyPasses = 0;
    return { tbl, hands, topCard };
  };

  // Passing seats 0 and 1 then departing seat 0 leaves seat 2's turn intact.
  let { tbl: e8Keep } = setupEmptyStock(3, { unplayableForSeat0: true });
  e8Keep = act(e8Keep, "a", {
    id: e8Keep.id,
    revision: e8Keep.revision,
    action: "move",
    draw: true,
  });
  e8Keep = act(e8Keep, "b", {
    id: e8Keep.id,
    revision: e8Keep.revision,
    action: "move",
    draw: true,
  });
  a.equal(e8Keep.state.winner, null);
  e8Keep = act(e8Keep, "a", {
    id: e8Keep.id,
    revision: e8Keep.revision,
    action: "leave",
  });
  a.equal(e8Keep.state.winner, null);
  a.equal(e8Keep.state.currentPlayer, 2);

  // Passing seats 0 and 1 then departing unpassed seat 2 resolves scores safely.
  let { tbl: e8, hands: e8Hands } = setupEmptyStock(3, {
    unplayableForSeat0: true,
  });
  const expectedScores = e8Hands.map((h) => penaltyOf(h));
  const expectedWinner =
    expectedScores[0] === expectedScores[1]
      ? -1
      : expectedScores[0] < expectedScores[1]
        ? 0
        : 1;
  e8 = act(e8, "a", {
    id: e8.id,
    revision: e8.revision,
    action: "move",
    draw: true,
  });
  e8 = act(e8, "b", {
    id: e8.id,
    revision: e8.revision,
    action: "move",
    draw: true,
  });
  a.equal(e8.state.winner, null);
  e8 = act(e8, "c", { id: e8.id, revision: e8.revision, action: "leave" });
  a.equal(e8.state.winner, expectedWinner);
  a.deepEqual(view(e8, "b").state.scores, expectedScores);
  a.equal(view(e8, "b").state.phase, "finished");
});

test("Crazy Eights blocks empty-stock pass when playable card exists and orphaned remote tables stay removable", () => {
  let e8 = act(null, "a", { action: "create", game: "eights" });
  e8 = act(e8, "b", { id: e8.id, revision: e8.revision, action: "join" });
  e8 = act(e8, "a", { id: e8.id, revision: e8.revision, action: "start" });
  const zones = e8.state.game.deck.zones;
  const all = [
    ...(zones.draw || []),
    ...(zones.discard || []),
    ...(zones["hand:0"] || []),
    ...(zones["hand:1"] || []),
  ];
  const nonEightIdx = all.findIndex((c) => c.rank !== 8);
  const [topCard] = all.splice(nonEightIdx >= 0 ? nonEightIdx : 0, 1);
  const playableIdx = all.findIndex(
    (c) => c.rank === 8 || c.suit === topCard.suit || c.rank === topCard.rank,
  );
  const [playable] = all.splice(playableIdx, 1);
  e8.state.game = {
    ...e8.state.game,
    phase: "playing",
    activePlayerId: "0",
    currentSuit: topCard.suit,
    deck: {
      ...e8.state.game.deck,
      zones: {
        ...zones,
        draw: [],
        discard: [topCard],
        "hand:0": [playable],
        "hand:1": all,
      },
    },
  };
  e8.state.currentPlayer = 0;
  e8.state.emptyPassSeats = [];
  e8.state.consecutiveEmptyPasses = 0;
  a.equal(view(e8, "a").state.legalActions.canDraw, false);
  a.equal(view(e8, "a").state.legalActions.canPassEmpty, false);
  a.throws(() =>
    act(e8, "a", {
      id: e8.id,
      revision: e8.revision,
      action: "move",
      draw: true,
    }),
  );

  const { removeDepartedMembers } = require("./games");
  const orphan = {
    id: "orphan-1",
    game: "missing-remote-game",
    kind: "remote",
    provider: "missing-provider",
    players: ["@a:local", "@b:local", "@c:local"],
    host: "@a:local",
    left: [],
    revision: 2,
    state: null,
    remote: { externalId: "ext-1", started: true },
  };
  const copy = (t) => ({ ...t, players: [...t.players] });
  const afterLeave = act(copy(orphan), "@a:local", {
    id: orphan.id,
    revision: orphan.revision,
    action: "leave",
  });
  a.deepEqual(afterLeave.players, ["@b:local", "@c:local"]);
  a.equal(afterLeave.host, "@b:local");
  const afterDepart = removeDepartedMembers(
    copy(afterLeave),
    new Set(["@c:local"]),
  );
  a.deepEqual(afterDepart.players, ["@c:local"]);
  const closed = act(copy(afterDepart), "@c:local", {
    id: afterDepart.id,
    revision: afterDepart.revision,
    action: "close",
  });
  a.equal(closed, null);

  const missingLocal = {
    id: "orphan-local",
    game: "removed-local-game",
    kind: "local",
    provider: "removed-provider",
    players: ["@a:local", "@b:local"],
    host: "@a:local",
    left: [],
    revision: 1,
    state: { currentPlayer: 0, winner: null, secret: "hidden" },
  };
  const missingView = view(missingLocal, "@a:local", { allowSpectator: true });
  a.equal(missingView.unavailable, true);
  a.equal(missingView.state, undefined);
});
