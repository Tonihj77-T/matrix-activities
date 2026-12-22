import {
  buildCardBack,
  buildPlayingCardContent,
  checkerPieceSvg,
  chessPieceSvg,
  formatRank,
  gomokuBoardSvg,
  isRedSuit,
  normalizeSuit,
  suitSvg,
  tttMarkSvg,
  xiangqiBoardSvg,
  xiangqiPieceEl,
} from "./ui-art";

const PIECE_NAMES = {
  de: {
    K: "König",
    Q: "Dame",
    R: "Turm",
    B: "Läufer",
    N: "Springer",
    P: "Bauer",
  },
  en: {
    K: "King",
    Q: "Queen",
    R: "Rook",
    B: "Bishop",
    N: "Knight",
    P: "Pawn",
  },
};

const SUIT_NAMES = {
  de: { clubs: "Kreuz", spades: "Pik", hearts: "Herz", diamonds: "Karo" },
  en: {
    clubs: "Clubs",
    spades: "Spades",
    hearts: "Hearts",
    diamonds: "Diamonds",
  },
};

const SUIT_SYMBOLS = {
  clubs: "♣",
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  c: "♣",
  s: "♠",
  h: "♥",
  d: "♦",
};

const RULES_COPY = {
  chess: [
    "Schach nach FIDE-Regeln. Figur wählen, Ziel markieren. Bei Bauernumwandlung erscheint die Figurenauswahl.",
    "Standard FIDE chess. Select a piece, then click a highlighted target square.",
  ],
  connect4: [
    "Wirf abwechselnd einen Stein in eine der 7 Spalten. Wer zuerst vier Steine in einer Reihe bildet, gewinnt.",
    "Drop discs into any of the 7 columns. First player to connect four in a line wins.",
  ],
  reversi: [
    "Setze einen Stein so, dass gegnerische Steine eingeschlossen und umgedreht werden. Am Ende zählen die eigenen Steine.",
    "Flank opponent discs to flip them to your color. Most discs at the end wins.",
  ],
  checkers: [
    "Ziehe diagonal vorwärts auf dunkle Felder. Schlagen ist Pflicht; Mehrfachsprünge werden direkt fortgesetzt.",
    "Move diagonally on dark squares. Captures are mandatory and multi-jumps continue immediately.",
  ],
  chinesechess: [
    "Ziehe auf den Schnittpunkten des Bretts. Generale bleiben im Palast; Ziel ist das Mattsetzen des gegnerischen Generals.",
    "Pieces move on intersections. Generals stay in the palace; checkmate the opponent's General to win.",
  ],
  gomoku: [
    "Setze abwechselnd Steine auf die Schnittpunkte. Wer zuerst fünf Steine waagerecht, senkrecht oder diagonal verbindet, gewinnt.",
    "Place stones on intersections. First player to get five in a row wins.",
  ],
  tictactoe: [
    "Setze abwechselnd X oder O. Drei eigene Zeichen in einer Reihe gewinnen.",
    "Take turns placing X or O. Get three in a row to win.",
  ],
  eights: [
    "Lege dieselbe Farbe oder denselben Wert. Eine Acht gilt als Joker und lässt dich die nächste Farbe bestimmen.",
    "Match the top card's suit or rank. Play an Eight to change the active suit.",
  ],
  oldmaid: [
    "Gleiche Kartenwerte bilden automatisch Paare und werden abgelegt. Wer am Ende allein den Joker hält, verliert.",
    "Matching ranks pair off automatically. Avoid being the last player holding the Joker.",
  ],
};

function make(tag, text, parent, cls = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null && text !== "") e.textContent = text;
  if (parent) parent.append(e);
  return e;
}

function samePos(a, b) {
  return Boolean(a && b && a.row === b.row && a.col === b.col);
}

function posInList(list, row, col) {
  return (
    Array.isArray(list) && list.some((p) => p && p.row === row && p.col === col)
  );
}

export function shortName(mxid) {
  if (!mxid || typeof mxid !== "string") return "";
  if (mxid.startsWith("@") && mxid.includes(":")) {
    return mxid.slice(1, mxid.indexOf(":"));
  }
  return mxid;
}

function renderRulesHint(gameId, parent, T) {
  const copy = RULES_COPY[gameId];
  if (!copy) return;
  const details = make("details", "", parent, "rules-hint");
  make("summary", T("Spielregeln", "How to play"), details);
  make("p", T(copy[0], copy[1]), details);
}

function renderScoreBar(scores, labels, classes, parent) {
  if (!scores) return;
  const s0 = Number(scores[0] || 0);
  const s1 = Number(scores[1] || 0);
  const total = Math.max(1, s0 + s1);
  const bar = make("div", "", parent, "score-strip");
  const top = make("div", "", bar, "score-strip-head");
  const left = make("span", "", top, "score-side");
  make("span", "", left, "token-dot " + classes[0]);
  make("span", labels[0] + ": " + s0, left);
  const right = make("span", "", top, "score-side");
  make("span", labels[1] + ": " + s1, right);
  make("span", "", right, "token-dot " + classes[1]);
  const track = make("div", "", bar, "score-track");
  const fill = make("div", "", track, "score-track-fill");
  fill.style.setProperty("--pct", Math.round((s0 / total) * 100) + "%");
}

function renderShedding(ctx) {
  const { container, s, t, seat, turn, T, de, onMove } = ctx;
  const suitNames = de ? SUIT_NAMES.de : SUIT_NAMES.en;
  const table = make("div", "", container, "card-table");

  // Opponents overview strip
  const others = t.players
    .map((p, idx) => ({ p, idx }))
    .filter(({ idx }) => idx !== seat);
  if (others.length) {
    const oppRow = make("div", "", table, "card-opponents");
    for (const { p, idx } of others) {
      const count = s.handSizes?.[idx] ?? 0;
      const chip = make(
        "div",
        "",
        oppRow,
        "opp-seat" +
          (s.currentPlayer === idx && s.winner === null ? " is-turn" : ""),
      );
      const name = make("span", shortName(p), chip, "opp-name");
      name.title = p;
      const fan = make("span", "", chip, "opp-cards");
      const fanCount = Math.min(5, Math.max(0, count));
      for (let k = 0; k < fanCount; k++) make("span", "", fan, "mini-back");
      make("span", String(count), chip, "opp-count");
    }
  }

  // Center table: Draw pile + Discard pile + Active suit badge
  const center = make("div", "", table, "card-center-area");

  // Draw pile
  const drawWrap = make("div", "", center, "pile-slot");
  const canDraw = Boolean(turn && s.legalActions?.canDraw);
  const drawBtn = make(
    "button",
    "",
    drawWrap,
    "pile-draw-btn" + (canDraw ? " is-actionable" : ""),
  );
  drawBtn.type = "button";
  drawBtn.disabled = !canDraw;
  buildCardBack(drawBtn, String(s.stockCount));
  drawBtn.setAttribute(
    "aria-label",
    T("Karte ziehen", "Draw card") + " (" + s.stockCount + ")",
  );
  if (canDraw) drawBtn.onclick = () => onMove({ draw: true });
  make(
    "span",
    T("Stapel", "Stock") + " (" + s.stockCount + ")",
    drawWrap,
    "pile-caption",
  );

  // Discard pile
  const discardWrap = make("div", "", center, "pile-slot");
  const discardCard = make("div", "", discardWrap, "discard-card");
  if (s.discardTop) {
    buildPlayingCardContent(discardCard, s.discardTop.rank, s.discardTop.suit);
    discardCard.setAttribute(
      "aria-label",
      T("Ablage", "Discard") +
        " " +
        formatRank(s.discardTop.rank) +
        (SUIT_SYMBOLS[s.discardTop.suit] || ""),
    );
  }
  make("span", T("Ablage", "Discard"), discardWrap, "pile-caption");

  // Active suit indicator
  const suitWrap = make("div", "", center, "active-suit-box");
  const activeSuit = normalizeSuit(s.currentSuit);
  const suitBadge = make(
    "div",
    "",
    suitWrap,
    "active-suit-pill " + (isRedSuit(activeSuit) ? "suit-red" : "suit-black"),
  );
  if (activeSuit) suitBadge.append(suitSvg(activeSuit, "active-suit-svg"));
  make("span", suitNames[activeSuit] || "?", suitBadge);
  make("span", T("Aktive Farbe", "Active suit"), suitWrap, "pile-caption");

  // Suit picker (for 8s or initial suit)
  const pickArea = make("div", "", table, "suit-picker-slot");
  function openSuitPicker(list, cardId) {
    pickArea.replaceChildren();
    const box = make("div", "", pickArea, "suit-picker");
    make("strong", T("Wähle die nächste Farbe", "Choose the next suit"), box);
    const row = make("div", "", box, "suit-picker-grid");
    for (const suit of list) {
      const sb = make(
        "button",
        "",
        row,
        "suit-choice-btn " + (isRedSuit(suit) ? "suit-red" : "suit-black"),
      );
      sb.type = "button";
      sb.append(suitSvg(suit, "suit-choice-svg"));
      make("span", suitNames[suit] || suit, sb);
      sb.onclick = () => onMove({ cardId, suit });
    }
  }

  if (turn && s.legalActions?.initialSuitChoices?.length) {
    openSuitPicker(s.legalActions.initialSuitChoices, undefined);
  }

  // Player hand
  const handSection = make("div", "", table, "hand-section");
  const handHeader = make("div", "", handSection, "hand-header");
  make(
    "span",
    T("Deine Hand", "Your hand") + " (" + s.hand.length + ")",
    handHeader,
  );
  if (canDraw) {
    const drawTextBtn = make(
      "button",
      T("Karte ziehen", "Draw card"),
      handHeader,
      "compact primary",
    );
    drawTextBtn.type = "button";
    drawTextBtn.onclick = () => onMove({ draw: true });
  }

  const handGrid = make("div", "", handSection, "card-hand");
  for (const c of s.hand) {
    const opt = s.legalActions?.playOptions?.find((m) => m.cardId === c.id);
    const playable = Boolean(turn && opt);
    const cb = make(
      "button",
      "",
      handGrid,
      "hand-card-btn" + (playable ? " is-playable" : " is-dimmed"),
    );
    cb.type = "button";
    cb.disabled = !playable;
    buildPlayingCardContent(cb, c.rank, c.suit);
    cb.setAttribute(
      "aria-label",
      formatRank(c.rank) + " " + (suitNames[c.suit] || c.suit),
    );
    if (playable) {
      cb.onclick = () => {
        if (opt.calledSuits?.length) openSuitPicker(opt.calledSuits, c.id);
        else onMove({ cardId: c.id });
      };
    }
  }
  renderRulesHint("eights", container, T);
}

function renderPairs(ctx) {
  const { container, s, t, seat, turn, T, de, onMove } = ctx;
  const suitNames = de ? SUIT_NAMES.de : SUIT_NAMES.en;
  const table = make("div", "", container, "card-table");

  // Draw from opponent fan when it's your turn
  if (turn && s.target >= 0 && s.handSizes?.[s.target] > 0) {
    const targetName = shortName(t.players[s.target]);
    const drawZone = make("div", "", table, "oldmaid-draw-zone");
    make(
      "strong",
      T("Ziehe eine verdeckte Karte von ", "Draw a hidden card from ") +
        targetName,
      drawZone,
    );
    const fan = make("div", "", drawZone, "hidden-card-fan");
    const count = s.handSizes[s.target];
    for (let cardIndex = 0; cardIndex < count; cardIndex++) {
      const b = make("button", "", fan, "hidden-pick-btn");
      b.type = "button";
      buildCardBack(b, String(cardIndex + 1));
      b.setAttribute(
        "aria-label",
        T("Karte ", "Card ") + (cardIndex + 1) + T(" ziehen", " draw"),
      );
      b.onclick = () => onMove({ cardIndex });
    }
  }

  // Own hand
  const handSection = make("div", "", table, "hand-section");
  make(
    "div",
    T("Deine Hand", "Your hand") + " (" + s.hand.length + ")",
    handSection,
    "hand-header",
  );
  const handGrid = make("div", "", handSection, "card-hand");
  for (const c of s.hand) {
    const card = make("div", "", handGrid, "hand-card-static");
    buildPlayingCardContent(card, c.rank, c.suit);
    const sKey = normalizeSuit(c.suit);
    card.setAttribute(
      "aria-label",
      sKey ? formatRank(c.rank) + " " + suitNames[sKey] : "Joker",
    );
  }
  renderRulesHint("oldmaid", container, T);
}

function renderConnect4(ctx) {
  const { container, s, t, turn, T, onMove } = ctx;
  const rows = s.board.length;
  const cols = s.board[0].length;
  const legalCols = new Set(s.legalMoves || []);

  const wrap = make("div", "", container, "c4-stage");

  // Top drop indicator bar
  const previewRow = make("div", "", wrap, "c4-preview-row");
  previewRow.style.setProperty("--cols", String(cols));
  const previewDots = [];
  for (let col = 0; col < cols; col++) {
    const slot = make("button", "", previewRow, "c4-drop-col");
    slot.type = "button";
    slot.disabled = !turn || !legalCols.has(col);
    slot.setAttribute("aria-label", T("Spalte ", "Column ") + (col + 1));
    const disc = make(
      "span",
      "",
      slot,
      "c4-preview-disc side-" + s.currentPlayer,
    );
    previewDots.push(slot);
    if (!slot.disabled) {
      slot.onclick = () => onMove({ col });
    }
    void disc;
  }

  const frame = make("div", "", wrap, "c4-frame");
  const grid = make("div", "", frame, "c4-grid");
  grid.style.setProperty("--cols", String(cols));

  const setHoverCol = (col, on) => {
    grid.querySelectorAll(`[data-col="${col}"]`).forEach((el) => {
      el.classList.toggle("col-hover", on);
    });
    if (previewDots[col]) previewDots[col].classList.toggle("col-hover", on);
  };

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const v = s.board[row][col];
      const canDrop = turn && legalCols.has(col);
      const isLast = samePos(s.lastMove, { row, col });
      const isWin = posInList(s.winningLine, row, col);
      const cell = make(
        "button",
        "",
        grid,
        "c4-cell" +
          (canDrop ? " legal" : "") +
          (isLast ? " is-last" : "") +
          (isWin ? " is-win" : ""),
      );
      cell.type = "button";
      cell.dataset.col = String(col);
      cell.disabled = !canDrop;
      cell.setAttribute(
        "aria-label",
        String.fromCharCode(97 + col) +
          (rows - row) +
          (v === null ? "" : " " + shortName(t.players[v])),
      );
      const hole = make("span", "", cell, "c4-hole");
      if (v !== null) {
        make("span", "", hole, "c4-disc side-" + v);
      }
      if (canDrop) {
        cell.onmouseenter = () => setHoverCol(col, true);
        cell.onmouseleave = () => setHoverCol(col, false);
        cell.onfocus = () => setHoverCol(col, true);
        cell.onblur = () => setHoverCol(col, false);
        cell.onclick = () => onMove({ col });
      }
    }
  }
  make("div", "", wrap, "c4-base");
  renderRulesHint("connect4", container, T);
}

function renderChessLike(ctx) {
  const {
    container,
    gameId,
    renderer,
    s,
    t,
    seat,
    turn,
    selected,
    setSelected,
    flipped,
    toggleFlip,
    T,
    de,
    onMove,
  } = ctx;

  const rows = s.board.length;
  const cols = s.board[0].length;
  const isChess = gameId === "chess";
  const isXiangqi = gameId === "chinesechess";
  const isCheckers = gameId === "checkers";
  const pieceNames = de ? PIECE_NAMES.de : PIECE_NAMES.en;

  const stage = make("div", "", container, "board-stage stage-" + gameId);

  // Subtle status callouts (check, mandatory capture, flip control)
  const toolbar = make("div", "", stage, "board-toolbar");
  const hints = make("div", "", toolbar, "board-hints");
  if (s.inCheck && s.winner === null) {
    make("span", T("Schach!", "Check!"), hints, "status-pill danger");
  }
  if (isCheckers && s.mustCapture && turn) {
    make(
      "span",
      s.chainFrom
        ? T("Mehrfachsprung fortsetzen", "Continue multi-jump")
        : T("Schlagzwang aktiv", "Capture mandatory"),
      hints,
      "status-pill warn",
    );
  }
  if (s.lastMove?.san) {
    make(
      "span",
      T("Letzter Zug: ", "Last move: ") + s.lastMove.san,
      hints,
      "status-pill",
    );
  }
  const flipBtn = make(
    "button",
    T("Brett drehen", "Flip board"),
    toolbar,
    "compact ghost-btn",
  );
  flipBtn.type = "button";
  flipBtn.onclick = () => toggleFlip();

  // Captured pieces bar for chess
  if (isChess && Array.isArray(s.captured)) {
    const topSide = flipped ? 0 : 1;
    const capRow = make("div", "", stage, "captured-row");
    const list = s.captured[topSide] || [];
    for (const piece of list) {
      capRow.append(chessPieceSvg(piece, 1 - topSide, "cap-piece-svg"));
    }
  }

  // Board frame
  const boardWrap = make(
    "div",
    "",
    stage,
    "board-frame frame-" + gameId + (isXiangqi ? " is-intersection" : ""),
  );
  if (isXiangqi) {
    boardWrap.append(xiangqiBoardSvg());
  }

  const grid = make(
    "div",
    "",
    boardWrap,
    "board " + renderer + " game-" + gameId + " cols-" + cols,
  );
  grid.style.setProperty("--cols", String(cols));
  grid.style.setProperty("--rows", String(rows));

  const rowOrder = Array.from({ length: rows }, (_, k) =>
    flipped ? rows - 1 - k : k,
  );
  const colOrder = Array.from({ length: cols }, (_, k) =>
    flipped ? cols - 1 - k : k,
  );

  // Determine which pieces have any legal move when nothing is selected
  const movableFrom = new Set();
  if (turn && Array.isArray(s.legalMoves)) {
    for (const m of s.legalMoves) {
      if (m.from) movableFrom.add(m.from.row + "," + m.from.col);
    }
  }

  for (const [vr, row] of rowOrder.entries()) {
    for (const [vc, col] of colOrder.entries()) {
      const pos = { row, col };
      const v = s.board[row][col];
      const side = v?.side;
      const choices = (s.legalMoves || []).filter(
        (m) => samePos(m.from, selected) && samePos(m.to, pos),
      );
      const legal = choices.length > 0;
      const isSelected = samePos(pos, selected);
      const isLast =
        samePos(s.lastMove?.from, pos) || samePos(s.lastMove?.to, pos);
      const isKingInCheck =
        Boolean(s.inCheck && s.winner === null) &&
        v &&
        v.type === "K" &&
        v.side === s.currentPlayer;
      const canSelectOwn =
        turn && side === seat && movableFrom.has(row + "," + col);

      const cell = make(
        "button",
        "",
        grid,
        "sq" +
          ((row + col) % 2 ? " dark" : " light") +
          (legal ? (v ? " legal-capture" : " legal-move") : "") +
          (isSelected ? " selected" : "") +
          (isLast ? " is-last" : "") +
          (isKingInCheck ? " is-check" : "") +
          (canSelectOwn ? " can-pick" : ""),
      );
      cell.type = "button";
      cell.disabled = !turn || (!legal && !(side === seat));

      // Edge coordinates for chess & checkers
      if (isChess || isCheckers) {
        if (vc === 0) {
          make("span", String(rows - row), cell, "coord coord-rank");
        }
        if (vr === rows - 1) {
          make("span", String.fromCharCode(97 + col), cell, "coord coord-file");
        }
      }

      if (v) {
        if (isChess) {
          cell.append(chessPieceSvg(v.type, v.side));
        } else if (isCheckers) {
          cell.append(checkerPieceSvg(v.side, v.type === "K"));
        } else if (isXiangqi) {
          cell.append(xiangqiPieceEl(v.type, v.side));
        } else {
          make("span", v.type || "", cell, "generic-piece p" + v.side);
        }
      }

      const coordLabel = String.fromCharCode(97 + col) + (rows - row);
      cell.setAttribute(
        "aria-label",
        coordLabel + (v ? " " + (pieceNames[v.type] || v.type) : ""),
      );

      cell.onclick = () => {
        if (!legal) {
          setSelected(samePos(selected, pos) ? null : pos);
          return;
        }
        if (choices.length > 1) {
          stage.querySelectorAll(".promote-menu").forEach((n) => n.remove());
          const menu = make("div", "", stage, "promote-menu");
          make("strong", T("Umwandlung wählen", "Choose promotion"), menu);
          const opts = make("div", "", menu, "promote-options");
          for (const m of choices) {
            const pType = String(m.promotion || "q").toUpperCase();
            const pb = make("button", "", opts, "promote-btn");
            pb.type = "button";
            if (isChess) pb.append(chessPieceSvg(pType, seat, "promote-svg"));
            make("span", pieceNames[pType] || pType, pb);
            pb.onclick = () =>
              onMove({ ...pos, from: selected, promote: m.promotion });
          }
          return;
        }
        onMove({ ...pos, from: selected });
      };
    }
  }

  // Bottom captured pieces for chess
  if (isChess && Array.isArray(s.captured)) {
    const botSide = flipped ? 1 : 0;
    const capRow = make("div", "", stage, "captured-row");
    const list = s.captured[botSide] || [];
    for (const piece of list) {
      capRow.append(chessPieceSvg(piece, 1 - botSide, "cap-piece-svg"));
    }
  }

  if (isCheckers && s.scores) {
    renderScoreBar(
      s.scores,
      [shortName(t.players[0]), shortName(t.players[1])],
      ["dot-checker-0", "dot-checker-1"],
      stage,
    );
  }
  renderRulesHint(gameId, container, T);
}

function renderGridGame(ctx) {
  const { container, gameId, s, t, turn, T, onMove } = ctx;
  const rows = s.board.length;
  const cols = s.board[0].length;
  const isReversi = gameId === "reversi";
  const isGomoku = gameId === "gomoku";
  const isTtt = gameId === "tictactoe";

  const stage = make("div", "", container, "board-stage stage-" + gameId);

  if (isReversi && s.scores) {
    renderScoreBar(
      s.scores,
      [shortName(t.players[0]), shortName(t.players[1])],
      ["dot-reversi-0", "dot-reversi-1"],
      stage,
    );
  }

  const legalMap = new Map();
  for (const m of s.legalMoves || []) {
    if (m && Number.isInteger(m.row) && Number.isInteger(m.col)) {
      legalMap.set(m.row + "," + m.col, m);
    }
  }

  const boardWrap = make(
    "div",
    "",
    stage,
    "board-frame frame-" + gameId + (isGomoku ? " is-intersection" : ""),
  );
  if (isGomoku) {
    boardWrap.append(gomokuBoardSvg(cols));
  }

  const grid = make(
    "div",
    "",
    boardWrap,
    "board grid game-" + gameId + " cols-" + cols,
  );
  grid.style.setProperty("--cols", String(cols));
  grid.style.setProperty("--rows", String(rows));

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const v = s.board[row][col];
      const moveObj = legalMap.get(row + "," + col);
      const legal = Boolean(turn && moveObj);
      const isLast = samePos(s.lastMove, { row, col });
      const isWin = posInList(s.winningLine, row, col);

      const cell = make(
        "button",
        "",
        grid,
        "sq" +
          (legal ? " legal-move" : "") +
          (isLast ? " is-last" : "") +
          (isWin ? " is-win" : ""),
      );
      cell.type = "button";
      cell.disabled = !legal;
      cell.setAttribute(
        "aria-label",
        String.fromCharCode(97 + col) +
          (rows - row) +
          (v === null ? "" : " " + shortName(t.players[v])),
      );

      if (v !== null) {
        if (isTtt) {
          cell.append(tttMarkSvg(v));
        } else if (isReversi) {
          make("span", "", cell, "reversi-disc side-" + v);
        } else if (isGomoku) {
          make("span", "", cell, "gomoku-stone side-" + v);
        } else {
          make("span", "", cell, "generic-disc side-" + v);
        }
      } else if (legal && isReversi && moveObj.flips?.length) {
        make("span", "+" + moveObj.flips.length, cell, "flip-hint");
      }

      if (legal) {
        cell.onclick = () => onMove({ row, col });
      }
    }
  }

  renderRulesHint(gameId, container, T);
}

export function renderGameSurface(ctx) {
  const { renderer } = ctx;
  if (renderer === "shedding") return renderShedding(ctx);
  if (renderer === "pairs") return renderPairs(ctx);
  if (renderer === "drop") return renderConnect4(ctx);
  if (renderer === "chess" || renderer === "draughts")
    return renderChessLike(ctx);
  return renderGridGame(ctx);
}
