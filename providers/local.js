// Adapt local turn-based rule modules once per move family, never pass raw requests.
function adapt(id, version, manifest, load) {
  const modules = new Map(manifest.map((g) => [g.id, load(g.id)]));
  const entries = manifest.map((game) => {
    const engine = modules.get(game.id);
    if (
      !engine ||
      typeof engine.createState !== "function" ||
      typeof engine.handleMove !== "function" ||
      (!game.publicGrid && typeof engine.playerView !== "function")
    )
      throw Error("Incomplete rules for " + game.id);
    return { license: "Apache-2.0", min: 2, ...game, max: engine.maxPlayers };
  });
  const metadata = new Map(entries.map((g) => [g.id, g]));
  return {
    apiVersion: 1,
    id,
    version,
    kind: "local",
    capabilities: {
      privateSession: true,
      reconnect: true,
      leaveWithoutAbort: true,
      persistence: "gateway",
      spectators: true,
    },
    listGames: () => entries,
    health: () => ({ ready: true, version }),
    start(game, count) {
      const engine = modules.get(game),
        s = engine.createState();
      s._playerCount = count;
      engine.initGame?.(s, count);
      if (
        metadata.get(game).renderer === "pairs" &&
        s.hands.filter((h) => h.length).length === 1
      ) {
        s.loser = s.currentPlayer;
        s.winner = -1;
      }
      return s;
    },
    move(game, state, seat, input) {
      const { renderer, columns } = metadata.get(game);
      const {
        row,
        col,
        from,
        promote,
        cardIndex,
        cardId,
        suit,
        color,
        draw,
        pass,
        uno,
        catchUno,
        callUno,
        acceptWild4,
        challengeWild4,
      } = input;
      let move;
      switch (renderer) {
        case "pairs":
          if (!Number.isInteger(cardIndex)) return false;
          move = { cardIndex };
          break;
        case "shedding":
          move = { cardId, suit, draw };
          break;
        case "uno":
          move = {
            cardId,
            color,
            draw,
            pass,
            uno,
            catchUno,
            callUno,
            acceptWild4,
            challengeWild4,
          };
          break;
        case "chess":
        case "draughts":
          if (![from?.row, from?.col, row, col].every(Number.isInteger))
            return false;
          move = {
            from: { row: from.row, col: from.col },
            to: { row, col },
            promote,
          };
          break;
        case "grid":
          if (
            columns &&
            (!Number.isInteger(row) ||
              !Number.isInteger(col) ||
              col < 0 ||
              col >= columns ||
              row < 0)
          )
            return false;
          move = columns ? { cell: row * columns + col } : { row, col };
          break;
        case "drop":
          move = { col };
          break;
        default:
          return false;
      }
      if (modules.get(game).handleMove(move, state, seat) !== null)
        return false;
      if (renderer !== "pairs" && state.messages) state.messages = [];
      return true;
    },
    onLeave(game, state, seat) {
      const engine = modules.get(game);
      if (typeof engine.onLeave === "function") engine.onLeave(state, seat);
    },
    skipTurn(game, state, seat) {
      const engine = modules.get(game);
      const { renderer } = metadata.get(game);
      if (state.winner !== null || state.currentPlayer !== seat) return false;
      if (
        renderer === "uno" ||
        renderer === "shedding" ||
        renderer === "pairs"
      ) {
        return (
          typeof engine.passAbandoned === "function" &&
          engine.passAbandoned(state, seat)
        );
      }
      return false;
    },
    playerView(game, state, seat) {
      const engine = modules.get(game),
        { renderer, publicGrid, columns } = metadata.get(game);
      const { currentPlayer, winner } = state;
      if (renderer === "pairs") {
        const safePairs = engine.playerView(state, seat);
        const messages = Array.isArray(safePairs.messages)
          ? safePairs.messages.slice(-10).map((m) => ({
              kind: m.kind || "",
              from: Number.isInteger(m.from) ? m.from : null,
              to: Number.isInteger(m.to) ? m.to : null,
              player: Number.isInteger(m.player) ? m.player : null,
              rank: typeof m.rank === "string" ? m.rank : null,
              cardDrawn: typeof m.cardDrawn === "string" ? m.cardDrawn : null,
            }))
          : [];
        return {
          currentPlayer,
          winner,
          forfeit: Boolean(state.forfeit),
          handSizes: state.handSizes,
          loser: state.loser,
          hand: seat >= 0 ? state.hands[seat] || [] : [],
          target: seat >= 0 ? engine.drawTarget(state, seat) : -1,
          lastDraw: safePairs.lastDraw || null,
          lastDiscards: safePairs.lastDiscards || null,
          messages,
        };
      }
      if (publicGrid) {
        const board = columns
          ? Array.from({ length: state.board.length / columns }, (_, i) =>
              state.board.slice(i * columns, (i + 1) * columns),
            )
          : state.board;
        const legalMoves = [];
        if (seat === currentPlayer && winner === null)
          board.forEach((line, row) =>
            line.forEach((v, col) => {
              if (v === null) legalMoves.push({ row, col });
            }),
          );
        return {
          currentPlayer,
          winner,
          forfeit: Boolean(state.forfeit),
          board,
          legalMoves,
          lastMove: state.lastMove || null,
          winningLine: state.winningLine || null,
        };
      }
      const { moveHistory, ...safe } = engine.playerView(state, seat);
      if (renderer === "draughts")
        safe.legalMoves = safe.legalMoves.map((m) =>
          m.from
            ? m
            : {
                from: { row: m.fromRow, col: m.fromCol },
                to: { row: m.toRow, col: m.toCol },
              },
        );
      if (Array.isArray(moveHistory)) {
        safe.moveCount = moveHistory.length;
        const tail = moveHistory.at(-1);
        if (tail && !safe.lastMove) {
          if (tail.from && tail.to) {
            safe.lastMove = {
              from: tail.from,
              to: tail.to,
              ...(tail.san ? { san: tail.san } : {}),
            };
          } else if (
            Number.isInteger(tail.fromRow) &&
            Number.isInteger(tail.toRow)
          ) {
            safe.lastMove = {
              from: { row: tail.fromRow, col: tail.fromCol },
              to: { row: tail.toRow, col: tail.toCol },
            };
          }
        }
        if (game === "chess") {
          const order = { Q: 0, R: 1, B: 2, N: 3, P: 4 };
          const captured = [[], []];
          for (const [idx, mv] of moveHistory.entries()) {
            if (mv.captured) captured[idx % 2].push(mv.captured.toUpperCase());
          }
          for (const list of captured) {
            list.sort((a, b) => (order[a] ?? 9) - (order[b] ?? 9));
          }
          safe.captured = captured;
          if (state._inCheckFen !== state.fen) {
            try {
              const { Chess } = require("../vendor/vendor/chessjs");
              state._inCheckVal = Boolean(
                state.fen && new Chess(state.fen).in_check(),
              );
            } catch {
              state._inCheckVal = false;
            }
            state._inCheckFen = state.fen;
          }
          safe.inCheck = Boolean(state._inCheckVal);
        }
        if (game === "chinesechess") {
          safe.inCheck = Boolean(tail?.check);
        }
        if (game === "reversi" && winner === null && tail) {
          safe.passedTurn = tail.player === currentPlayer;
        }
      }
      if (
        game === "connect4" &&
        (winner === 0 || winner === 1) &&
        Array.isArray(safe.board)
      ) {
        safe.winningLine = findConnectLine(safe.board, winner, 4);
      }
      if (state.forfeit) safe.forfeit = true;
      return safe;
    },
    spectatorView(game, state) {
      const { renderer } = metadata.get(game);
      if (renderer === "uno") {
        const view = this.playerView(game, state, -1);
        return {
          currentPlayer: view.currentPlayer,
          winner: view.winner,
          forfeit: Boolean(view.forfeit),
          phase: view.phase,
          direction: view.direction,
          currentColor: view.currentColor,
          discardTop: view.discardTop,
          stockCount: view.stockCount,
          recyclableCount: view.recyclableCount,
          hand: [],
          handSizes: view.handSizes,
          unoCalled: view.unoCalled,
          unoVulnerable: view.unoVulnerable,
          drawnCardId: null,
          pendingWild4: view.pendingWild4,
          lastEvent: view.lastEvent,
          winPoints: view.winPoints,
          scores: view.scores,
          legalActions: {
            initialColorChoices: [],
            playOptions: [],
            canDraw: false,
            canPass: false,
            canAcceptWild4: false,
            canChallengeWild4: false,
            canCatchUno: false,
            canCallUno: false,
          },
          spectator: true,
        };
      }
      if (renderer === "shedding") {
        const view = this.playerView(game, state, 0);
        return {
          currentPlayer: view.currentPlayer,
          winner: view.winner,
          forfeit: Boolean(view.forfeit),
          phase: view.phase,
          hand: [],
          handSizes: view.handSizes,
          discardTop: view.discardTop,
          currentSuit: view.currentSuit,
          stockCount: view.stockCount,
          recyclableCount: view.recyclableCount,
          scores: view.scores,
          legalActions: {
            initialSuitChoices: [],
            playOptions: [],
            canDraw: false,
            canPassEmpty: false,
          },
          spectator: true,
        };
      }
      if (renderer === "pairs") {
        const view = this.playerView(game, state, -1);
        return {
          currentPlayer: view.currentPlayer,
          winner: view.winner,
          forfeit: Boolean(view.forfeit),
          handSizes: view.handSizes,
          loser: view.loser,
          hand: [],
          target: -1,
          lastDraw: view.lastDraw ? { ...view.lastDraw, card: null } : null,
          lastDiscards: view.lastDiscards,
          messages: (view.messages || []).map((m) => ({
            ...m,
            cardDrawn: null,
          })),
          spectator: true,
        };
      }
      const view = this.playerView(game, state, -1);
      return {
        ...view,
        legalMoves: [],
        chainFrom: null,
        mustCapture: false,
        spectator: true,
      };
    },
  };
}

function findConnectLine(board, side, need) {
  const rows = board.length,
    cols = board[0]?.length || 0;
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c] !== side) continue;
      for (const [dr, dc] of dirs) {
        const line = [{ row: r, col: c }];
        let nr = r + dr,
          nc = c + dc;
        while (
          nr >= 0 &&
          nr < rows &&
          nc >= 0 &&
          nc < cols &&
          board[nr][nc] === side
        ) {
          line.push({ row: nr, col: nc });
          nr += dr;
          nc += dc;
        }
        if (line.length >= need) return line;
      }
    }
  }
  return null;
}
module.exports = [
  adapt(
    "gamenest",
    require("./approved.json").revision,
    require("./gamenest.json"),
    (id) => require("../vendor/" + id),
  ),
  adapt(
    "crazy-eights",
    "0.3.2",
    [
      {
        id: "eights",
        title: { de: "Wilde Acht", en: "Crazy Eights" },
        category: "cards",
        license: "MIT",
        renderer: "shedding",
        duration: "10 min",
      },
    ],
    () => require("../eights"),
  ),
  adapt(
    "builtin",
    "1.0.0",
    [
      {
        id: "tictactoe",
        title: { de: "Tic-Tac-Toe", en: "Tic-Tac-Toe" },
        category: "board",
        license: "Apache-2.0",
        renderer: "grid",
        publicGrid: true,
        columns: 3,
        duration: "2 min",
      },
      {
        id: "gomoku",
        title: { de: "Fünf in einer Reihe", en: "Gomoku (Five in a Row)" },
        category: "board",
        license: "Apache-2.0",
        renderer: "grid",
        publicGrid: true,
        duration: "10 min",
      },
      {
        id: "checkers",
        title: { de: "Dame", en: "Checkers" },
        category: "board",
        license: "Apache-2.0",
        renderer: "draughts",
        duration: "15 min",
      },
      {
        id: "uno",
        title: { de: "UNO", en: "UNO" },
        category: "cards",
        license: "Apache-2.0",
        renderer: "uno",
        duration: "15 min",
      },
    ],
    (id) => require("./builtin/" + id),
  ),
];
