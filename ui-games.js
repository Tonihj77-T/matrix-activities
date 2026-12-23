import {
  buildCardBack,
  buildPlayingCardContent,
  buildUnoCardBack,
  buildUnoCardContent,
  checkerPieceSvg,
  chessPieceSvg,
  formatRank,
  gomokuBoardSvg,
  isRedSuit,
  normalizeSuit,
  suitSvg,
  tttMarkSvg,
  unoColorGlyphSvg,
  unoDirectionSvg,
  xiangqiBoardSvg,
  xiangqiPieceEl,
} from "./ui-art";

const CHESS_NAMES = {
  de: {
    K: "König",
    Q: "Dame",
    R: "Turm",
    B: "Läufer",
    N: "Springer",
    P: "Bauer",
  },
  en: { K: "King", Q: "Queen", R: "Rook", B: "Bishop", N: "Knight", P: "Pawn" },
};

const CHECKERS_NAMES = {
  de: { P: "Stein", K: "Dame" },
  en: { P: "Man", K: "King" },
};

const XIANGQI_NAMES = {
  de: {
    K: "General",
    A: "Berater",
    E: "Elefant",
    R: "Turm",
    H: "Pferd",
    C: "Kanone",
    P: "Soldat",
  },
  en: {
    K: "General",
    A: "Advisor",
    E: "Elephant",
    R: "Chariot",
    H: "Horse",
    C: "Cannon",
    P: "Soldier",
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

const UNO_COLORS = {
  de: { red: "Rot", yellow: "Gelb", green: "Grün", blue: "Blau", wild: "Bunt" },
  en: {
    red: "Red",
    yellow: "Yellow",
    green: "Green",
    blue: "Blue",
    wild: "Wild",
  },
};

const UNO_VALUES = {
  de: {
    skip: "Aussetzen",
    reverse: "Richtungswechsel",
    draw2: "+2",
    wild: "Farbwahl",
    wild4: "+4 Farbwahl",
  },
  en: {
    skip: "Skip",
    reverse: "Reverse",
    draw2: "+2",
    wild: "Wild",
    wild4: "Wild +4",
  },
};

const UNO_COLOR_ORDER = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
const UNO_VALUE_ORDER = {
  0: 0,
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  skip: 10,
  reverse: 11,
  draw2: 12,
  wild: 13,
  wild4: 14,
};

const RULES_COPY = {
  chess: [
    "Schach nach FIDE-Regeln. Figur wählen, Ziel markieren. Bei Bauernumwandlung erscheint die Figurenauswahl.",
    "Standard FIDE chess. Select a piece, then click a highlighted target square. A promotion picker appears when a pawn reaches the last rank.",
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
    "Lege dieselbe Farbe oder denselben Wert. Eine Acht gilt als Joker und lässt dich die nächste Farbe bestimmen. Ist der Stapel leer, wird gepasst und die niedrigste Strafpunktzahl gewinnt (Acht = 50, Bild = 10).",
    "Match the top card's suit or rank. Play an Eight to change the active suit. When the stock is empty, players pass and the lowest penalty score wins (Eight = 50, face card = 10).",
  ],
  oldmaid: [
    "Gleiche Kartenwerte bilden automatisch Paare und werden abgelegt. Wer am Ende allein den Joker hält, verliert.",
    "Matching ranks pair off automatically. Avoid being the last player holding the Joker.",
  ],
  uno: [
    "Lege dieselbe Farbe oder denselben Wert. Bei 2 Personen wirkt Richtungswechsel wie Aussetzen. Gezogene spielbare Karten darfst du sofort legen. Vor der vorletzten Karte UNO ansagen, sonst drohen 2 Strafkarten. Bei +4 darfst du einen Bluff anzweifeln: stimmt der Vorwurf, zieht die Gegenseite 4, sonst ziehst du 6.",
    "Match the active color or value. With 2 players, Reverse acts as Skip. A drawn playable card may be played immediately. Call UNO before playing down to one card or risk a 2-card penalty. On Wild +4 you may challenge a bluff: if caught, they draw 4; otherwise you draw 6.",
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

export function makeNameFormatter(mxids = []) {
  const counts = new Map();
  for (const id of new Set(mxids.filter((x) => typeof x === "string" && x))) {
    const local = shortName(id);
    counts.set(local, (counts.get(local) || 0) + 1);
  }
  return (mxid) => {
    if (!mxid || typeof mxid !== "string") return "";
    const local = shortName(mxid);
    if (
      (counts.get(local) || 0) > 1 &&
      mxid.startsWith("@") &&
      mxid.includes(":")
    ) {
      return local + " (" + mxid.slice(mxid.indexOf(":") + 1) + ")";
    }
    return local;
  };
}

function renderRulesHint(gameId, parent, ctx) {
  const copy = RULES_COPY[gameId];
  if (!copy) return;
  const details = make("details", "", parent, "rules-hint");
  if (ctx.rulesOpen) details.open = true;
  details.ontoggle = () => ctx.setRulesOpen?.(details.open);
  make("summary", ctx.T("Spielregeln", "How to play"), details);
  make("p", ctx.T(copy[0], copy[1]), details);
}

function renderScoreBar(scores, labels, classes, themeCls, parent) {
  if (!scores) return;
  const s0 = Number(scores[0] || 0);
  const s1 = Number(scores[1] || 0);
  const total = Math.max(1, s0 + s1);
  const bar = make("div", "", parent, "score-strip " + themeCls);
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

function renderOpponentsStrip(table, t, s, seat, ctx = {}) {
  const formatName = ctx.nameOf || makeNameFormatter(t.players || []);
  const leftSet = new Set(t.left || []);
  const others = t.players
    .map((p, idx) => ({ p, idx }))
    .filter(({ idx }) => idx !== seat);
  if (!others.length) return;
  const oppRow = make("div", "", table, "card-opponents");
  for (const { p, idx } of others) {
    const count = s.handSizes?.[idx] ?? 0;
    const hasLeft = leftSet.has(p);
    const hasUno = Boolean(s.unoCalled?.[idx] && count === 1 && !hasLeft);
    const isVuln = Boolean(
      s.unoVulnerable === idx && count === 1 && !hasLeft && s.winner === null,
    );
    const chip = make(
      "div",
      "",
      oppRow,
      "opp-seat" +
        (s.currentPlayer === idx && s.winner === null ? " is-turn" : "") +
        (hasLeft ? " is-left" : "") +
        (hasUno ? " is-uno" : ""),
    );
    const name = make("span", formatName(p), chip, "opp-name");
    name.title = p;
    const fan = make("span", "", chip, "opp-cards");
    const fanCount = Math.min(5, Math.max(0, count));
    for (let k = 0; k < fanCount; k++) make("span", "", fan, "mini-back");
    make("span", String(count), chip, "opp-count");
    if (hasLeft) {
      make(
        "span",
        ctx.T ? ctx.T("verlassen", "left") : "left",
        chip,
        "badge left",
      );
    } else if (hasUno) {
      make("span", "UNO", chip, "badge uno-badge");
    } else if (isVuln) {
      const warn = make("span", "1!", chip, "badge uno-warn-badge");
      const tip = ctx.T
        ? ctx.T("UNO nicht angesagt", "UNO not called")
        : "UNO not called";
      warn.title = tip;
      warn.setAttribute("aria-label", tip);
    }
  }
}

function renderShedding(ctx) {
  const {
    container,
    s,
    t,
    seat,
    turn,
    T,
    de,
    onMove,
    pendingSuitCard,
    setPendingSuitCard,
  } = ctx;
  const formatName = ctx.nameOf || makeNameFormatter(t.players || []);
  const leftSet = new Set(t.left || []);
  const suitNames = de ? SUIT_NAMES.de : SUIT_NAMES.en;
  const table = make("div", "", container, "card-table");

  renderOpponentsStrip(table, t, s, seat, ctx);

  if (s.winner !== null && !s.forfeit && Array.isArray(s.scores)) {
    const labelOf = (p, idx) =>
      formatName(p) +
      (leftSet.has(p) ? T(" (verlassen)", " (left)") : "") +
      ": " +
      (s.scores[idx] ?? 0);
    const breakdown = t.players.map((p, idx) => labelOf(p, idx)).join(", ");
    const scoreBar = make(
      "div",
      (s.winner === -1
        ? T("Strafpunkte (Unentschieden): ", "Penalty points (draw): ")
        : T("Strafpunkte: ", "Penalty points: ")) + breakdown,
      table,
      "uno-score-banner",
    );
    scoreBar.setAttribute("role", "status");
  }

  // Center table: Draw pile + Discard pile + Active suit badge
  const center = make("div", "", table, "card-center-area");

  // Draw pile
  const drawWrap = make("div", "", center, "pile-slot");
  const canDraw = Boolean(turn && s.legalActions?.canDraw);
  const canPassEmpty = Boolean(turn && s.legalActions?.canPassEmpty);
  const stockCount = s.stockCount ?? 0;
  const recyclableCount = s.recyclableCount ?? 0;
  const isReshuffle = stockCount === 0 && recyclableCount > 0;
  const shownStock = isReshuffle ? recyclableCount : stockCount;
  const stockLabel = isReshuffle
    ? T("Mischen", "Reshuffle") + " (" + recyclableCount + ")"
    : stockCount === 0
      ? T("Leer", "Empty")
      : T("Stapel", "Stock") + " (" + stockCount + ")";
  const drawBtn = make(
    "button",
    "",
    drawWrap,
    "pile-draw-btn" + (canDraw ? " is-actionable" : ""),
  );
  drawBtn.type = "button";
  drawBtn.dataset.focusKey = "eights-draw";
  drawBtn.disabled = !canDraw;
  buildCardBack(drawBtn, String(shownStock));
  drawBtn.setAttribute(
    "aria-label",
    isReshuffle
      ? T(
          "Ablage mischen und ziehen (" + recyclableCount + ")",
          "Reshuffle discard and draw (" + recyclableCount + ")",
        )
      : stockCount === 0
        ? T("Stapel leer", "Deck empty")
        : T("Karte ziehen", "Draw card") + " (" + shownStock + ")",
  );
  if (canDraw) drawBtn.onclick = () => onMove({ draw: true });
  make("span", stockLabel, drawWrap, "pile-caption");

  // Discard pile
  const discardWrap = make("div", "", center, "pile-slot");
  const discardCard = make("div", "", discardWrap, "discard-card");
  discardCard.setAttribute("role", "img");
  if (s.discardTop) {
    buildPlayingCardContent(discardCard, s.discardTop.rank, s.discardTop.suit, {
      wildRank: "8",
    });
    const dSuit = normalizeSuit(s.discardTop.suit);
    discardCard.setAttribute(
      "aria-label",
      T("Ablage", "Discard") +
        " " +
        formatRank(s.discardTop.rank) +
        " " +
        (suitNames[dSuit] || ""),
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
    "active-suit-pill " +
      (activeSuit
        ? isRedSuit(activeSuit)
          ? "suit-red"
          : "suit-black"
        : "suit-neutral"),
  );
  if (activeSuit) suitBadge.append(suitSvg(activeSuit, "active-suit-svg"));
  make(
    "span",
    activeSuit ? suitNames[activeSuit] : T("Farbe offen", "Choose suit"),
    suitBadge,
  );
  make("span", T("Aktive Farbe", "Active suit"), suitWrap, "pile-caption");

  // Suit picker (controlled state so background polling does not wipe it)
  const initialChoices = turn ? s.legalActions?.initialSuitChoices || [] : [];
  const activeOption =
    turn && pendingSuitCard
      ? s.legalActions?.playOptions?.find((m) => m.cardId === pendingSuitCard)
      : null;
  const suitList = initialChoices.length
    ? initialChoices
    : activeOption?.calledSuits || [];

  if (suitList.length) {
    const box = make("div", "", table, "suit-picker");
    const head = make("div", "", box, "suit-picker-head");
    make("strong", T("Wähle die nächste Farbe", "Choose the next suit"), head);
    if (!initialChoices.length) {
      const cancel = make(
        "button",
        T("Abbrechen", "Cancel"),
        head,
        "compact ghost-btn",
      );
      cancel.type = "button";
      cancel.dataset.focusKey = "suit-cancel";
      cancel.onclick = () => setPendingSuitCard(null);
    }
    const row = make("div", "", box, "suit-picker-grid");
    for (const suit of suitList) {
      const sb = make(
        "button",
        "",
        row,
        "suit-choice-btn " + (isRedSuit(suit) ? "suit-red" : "suit-black"),
      );
      sb.type = "button";
      sb.dataset.focusKey = "suit-" + suit;
      sb.append(suitSvg(suit, "suit-choice-svg"));
      make("span", suitNames[suit] || suit, sb);
      sb.onclick = () => {
        const cardId = initialChoices.length ? undefined : pendingSuitCard;
        onMove({ cardId, suit });
      };
    }
  }

  // Player hand (hidden for spectators)
  if (!s.spectator) {
    const SUIT_ORDER = { clubs: 0, diamonds: 1, hearts: 2, spades: 3 };
    const RANK_ORDER = {
      A: 1,
      2: 2,
      3: 3,
      4: 4,
      5: 5,
      6: 6,
      7: 7,
      8: 14,
      9: 9,
      10: 10,
      J: 11,
      Q: 12,
      K: 13,
    };
    const sortedHand = [...(s.hand || [])].sort((a, b) => {
      const sa = SUIT_ORDER[normalizeSuit(a.suit)] ?? 9;
      const sb = SUIT_ORDER[normalizeSuit(b.suit)] ?? 9;
      if (sa !== sb) return sa - sb;
      return (
        (RANK_ORDER[formatRank(a.rank).toUpperCase()] ?? 99) -
        (RANK_ORDER[formatRank(b.rank).toUpperCase()] ?? 99)
      );
    });
    const handSection = make("div", "", table, "hand-section");
    const handHeader = make("div", "", handSection, "hand-header");
    make(
      "span",
      T("Deine Hand", "Your hand") + " (" + sortedHand.length + ")",
      handHeader,
    );
    if (canPassEmpty) {
      const passBtn = make(
        "button",
        T("Passen (Stapel leer)", "Pass (deck empty)"),
        handHeader,
        "compact primary",
      );
      passBtn.type = "button";
      passBtn.dataset.focusKey = "eights-pass";
      passBtn.onclick = () => onMove({ draw: true });
    } else if (canDraw) {
      const drawTextBtn = make(
        "button",
        T("Karte ziehen", "Draw card"),
        handHeader,
        "compact primary",
      );
      drawTextBtn.type = "button";
      drawTextBtn.dataset.focusKey = "eights-draw-btn";
      drawTextBtn.onclick = () => onMove({ draw: true });
    }

    const handGrid = make("div", "", handSection, "card-hand");
    for (const c of sortedHand) {
      const opt = s.legalActions?.playOptions?.find((m) => m.cardId === c.id);
      const playable = Boolean(turn && opt);
      const isChosen = Boolean(pendingSuitCard && pendingSuitCard === c.id);
      const cb = make(
        "button",
        "",
        handGrid,
        "hand-card-btn" +
          (playable ? " is-playable" : turn ? " is-dimmed" : "") +
          (isChosen ? " is-chosen" : ""),
      );
      cb.type = "button";
      cb.dataset.focusKey = "card-" + c.id;
      cb.disabled = !playable;
      buildPlayingCardContent(cb, c.rank, c.suit, { wildRank: "8" });
      cb.setAttribute(
        "aria-label",
        formatRank(c.rank) + " " + (suitNames[normalizeSuit(c.suit)] || c.suit),
      );
      if (playable) {
        cb.onclick = () => {
          if (opt.calledSuits?.length)
            setPendingSuitCard(isChosen ? null : c.id);
          else onMove({ cardId: c.id });
        };
      }
    }
  }
  renderRulesHint("eights", container, ctx);
}

function formatPairsMessage(m, t, T, formatName) {
  if (!m || !m.kind) return "";
  if (m.kind === "draw" && Number.isInteger(m.to) && Number.isInteger(m.from)) {
    const drawer = formatName(t.players[m.to] || "");
    const target = formatName(t.players[m.from] || "");
    if (m.cardDrawn) {
      return (
        drawer +
        T(" zog ", " drew ") +
        m.cardDrawn +
        T(" von ", " from ") +
        target
      );
    }
    return drawer + T(" zog eine Karte von ", " drew a card from ") + target;
  }
  if (
    (m.kind === "pair" || m.kind === "open_pair") &&
    Number.isInteger(m.player) &&
    m.rank
  ) {
    return (
      formatName(t.players[m.player] || "") +
      T(" legte Paar ", " discarded pair ") +
      formatRank(m.rank)
    );
  }
  if (m.kind === "empty" && Number.isInteger(m.player)) {
    return (
      formatName(t.players[m.player] || "") +
      T(" ist kartenfrei!", " cleared their hand!")
    );
  }
  return "";
}

function renderPairs(ctx) {
  const { container, s, t, seat, turn, T, de, onMove } = ctx;
  const formatName = ctx.nameOf || makeNameFormatter(t.players || []);
  const suitNames = de ? SUIT_NAMES.de : SUIT_NAMES.en;
  const table = make("div", "", container, "card-table");

  renderOpponentsStrip(table, t, s, seat, ctx);

  const pairsEvents = [];
  if (Array.isArray(s.messages) && s.messages.length) {
    for (const m of s.messages.slice(-4)) {
      const txt = formatPairsMessage(m, t, T, formatName);
      if (txt) pairsEvents.push(txt);
    }
  } else {
    if (
      s.lastDraw &&
      Number.isInteger(s.lastDraw.to) &&
      Number.isInteger(s.lastDraw.from)
    ) {
      const drawer = formatName(t.players[s.lastDraw.to] || "");
      const target = formatName(t.players[s.lastDraw.from] || "");
      if (s.lastDraw.card) {
        const c = s.lastDraw.card;
        const sKey = normalizeSuit(c.suit);
        const cardLabel = sKey
          ? formatRank(c.rank) + " " + (suitNames[sKey] || sKey)
          : "Joker";
        pairsEvents.push(
          drawer +
            T(" zog ", " drew ") +
            cardLabel +
            T(" von ", " from ") +
            target,
        );
      } else {
        pairsEvents.push(
          drawer + T(" zog eine Karte von ", " drew a card from ") + target,
        );
      }
    }
    if (
      s.lastDiscards?.pairs?.length &&
      Number.isInteger(s.lastDiscards.player)
    ) {
      const who = formatName(t.players[s.lastDiscards.player] || "");
      const ranks = s.lastDiscards.pairs
        .map((p) => formatRank(p.rank))
        .join(", ");
      pairsEvents.push(
        T("Letztes Paar: ", "Last pair: ") + who + " (" + ranks + ")",
      );
    }
  }
  if (pairsEvents.length) {
    const evBar = make(
      "div",
      pairsEvents.join(" · "),
      table,
      "uno-event-bar pairs-event-bar",
    );
    evBar.setAttribute("role", "status");
  }

  // Draw from opponent fan when it's your turn
  if (turn && s.target >= 0 && s.handSizes?.[s.target] > 0) {
    const targetName = formatName(t.players[s.target]);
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
      b.dataset.focusKey = "pick-" + cardIndex;
      buildCardBack(b, String(cardIndex + 1));
      b.setAttribute(
        "aria-label",
        de
          ? "Karte " + (cardIndex + 1) + " ziehen"
          : "Draw card " + (cardIndex + 1),
      );
      b.onclick = () => onMove({ cardIndex });
    }
  }

  // Own hand (hidden for spectators)
  if (!s.spectator) {
    const handSection = make("div", "", table, "hand-section");
    make(
      "div",
      T("Deine Hand", "Your hand") + " (" + s.hand.length + ")",
      handSection,
      "hand-header",
    );
    if (s.hand.length === 0 && s.winner === null) {
      make(
        "p",
        T(
          "Alle Paare abgelegt – du bist sicher!",
          "All pairs cleared — you are safe!",
        ),
        handSection,
        "safe-hand-note",
      );
    } else {
      const handGrid = make("div", "", handSection, "card-hand");
      for (const c of s.hand) {
        const card = make("div", "", handGrid, "hand-card-static");
        card.setAttribute("role", "img");
        buildPlayingCardContent(card, c.rank, c.suit);
        const sKey = normalizeSuit(c.suit);
        card.setAttribute(
          "aria-label",
          sKey ? formatRank(c.rank) + " " + suitNames[sKey] : "Joker",
        );
      }
    }
  }
  renderRulesHint("oldmaid", container, ctx);
}

function renderConnect4(ctx) {
  const { container, s, t, turn, T, onMove } = ctx;
  const formatName = ctx.nameOf || makeNameFormatter(t.players || []);
  const rows = s.board.length;
  const cols = s.board[0].length;
  const legalCols = new Set(s.legalMoves || []);

  const wrap = make("div", "", container, "c4-stage");

  // Top drop indicator bar (only shown when player can drop)
  const previewDots = [];
  if (turn) {
    const previewRow = make("div", "", wrap, "c4-preview-row");
    previewRow.style.setProperty("--cols", String(cols));
    for (let col = 0; col < cols; col++) {
      const slot = make("button", "", previewRow, "c4-drop-col");
      slot.type = "button";
      slot.dataset.focusKey = "c4-drop-" + col;
      slot.disabled = !legalCols.has(col);
      slot.setAttribute("aria-label", T("Spalte ", "Column ") + (col + 1));
      make("span", "", slot, "c4-preview-disc side-" + s.currentPlayer);
      previewDots.push(slot);
      if (!slot.disabled) {
        slot.onclick = () => onMove({ col });
      }
    }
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
      cell.dataset.focusKey = "c4-" + row + "-" + col;
      cell.dataset.col = String(col);
      cell.disabled = !canDrop;
      cell.setAttribute(
        "aria-label",
        String.fromCharCode(97 + col) +
          (rows - row) +
          (v === null ? "" : " " + formatName(t.players[v])),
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
  renderRulesHint("connect4", container, ctx);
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
    pendingPromotion,
    setPendingPromotion,
    flipped,
    toggleFlip,
    T,
    de,
    onMove,
  } = ctx;
  const formatName = ctx.nameOf || makeNameFormatter(t.players || []);

  const rows = s.board.length;
  const cols = s.board[0].length;
  const isChess = gameId === "chess";
  const isXiangqi = gameId === "chinesechess";
  const isCheckers = gameId === "checkers";
  const pieceNames = isCheckers
    ? de
      ? CHECKERS_NAMES.de
      : CHECKERS_NAMES.en
    : isXiangqi
      ? de
        ? XIANGQI_NAMES.de
        : XIANGQI_NAMES.en
      : de
        ? CHESS_NAMES.de
        : CHESS_NAMES.en;

  // Auto-select chainFrom piece during Checkers multi-jump
  const activeSelected =
    isCheckers && turn && s.chainFrom ? s.chainFrom : selected;

  const stage = make("div", "", container, "board-stage stage-" + gameId);

  if (isCheckers && s.scores) {
    renderScoreBar(
      s.scores,
      [formatName(t.players[0]), formatName(t.players[1])],
      ["dot-checker-0", "dot-checker-1"],
      "score-checkers",
      stage,
    );
  }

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
  if (Number.isInteger(s.moveCount) && s.moveCount > 0) {
    make("span", T("Züge: ", "Moves: ") + s.moveCount, hints, "status-pill");
  }
  const flipBtn = make(
    "button",
    T("Brett drehen", "Flip board"),
    toolbar,
    "compact ghost-btn",
  );
  flipBtn.type = "button";
  flipBtn.dataset.focusKey = "flip-board";
  flipBtn.setAttribute("aria-pressed", String(Boolean(flipped)));
  flipBtn.onclick = () => toggleFlip();

  // Promotion picker ABOVE the board so it is immediately visible on mobile/widgets
  if (isChess && turn && pendingPromotion?.choices?.length) {
    const menu = make("div", "", stage, "promote-menu");
    const pHead = make("div", "", menu, "promote-head");
    make("strong", T("Umwandlung wählen", "Choose promotion"), pHead);
    const cancel = make(
      "button",
      T("Abbrechen", "Cancel"),
      pHead,
      "compact ghost-btn",
    );
    cancel.type = "button";
    cancel.dataset.focusKey = "promote-cancel";
    cancel.onclick = () => setPendingPromotion(null);
    const opts = make("div", "", menu, "promote-options");
    for (const m of pendingPromotion.choices) {
      const pType = String(m.promotion || "q").toUpperCase();
      const pb = make("button", "", opts, "promote-btn");
      pb.type = "button";
      pb.dataset.focusKey = "promote-" + pType;
      pb.append(chessPieceSvg(pType, seat, "promote-svg"));
      make("span", pieceNames[pType] || pType, pb);
      pb.onclick = () => {
        const movePayload = {
          ...pendingPromotion.to,
          from: pendingPromotion.from,
          promote: m.promotion,
        };
        onMove(movePayload);
      };
    }
  }

  let chessMatDiff = 0;
  if (isChess && Array.isArray(s.board)) {
    const vals = { Q: 9, R: 5, B: 3, N: 3, P: 1 };
    for (const row of s.board) {
      for (const cell of row) {
        if (cell && vals[cell.type]) {
          chessMatDiff += cell.side === 0 ? vals[cell.type] : -vals[cell.type];
        }
      }
    }
  }
  const renderCapturedRow = (capturerSide) => {
    const capRow = make("div", "", stage, "captured-row");
    const list = s.captured[capturerSide] || [];
    for (const piece of list) {
      capRow.append(chessPieceSvg(piece, 1 - capturerSide, "cap-piece-svg"));
    }
    const adv = capturerSide === 0 ? chessMatDiff : -chessMatDiff;
    if (adv > 0) make("span", "+" + adv, capRow, "mat-adv");
  };

  // Captured pieces bar for chess
  if (isChess && Array.isArray(s.captured)) {
    renderCapturedRow(flipped ? 0 : 1);
  }

  // Board frame
  const boardWrap = make(
    "div",
    "",
    stage,
    "board-frame frame-" + gameId + (isXiangqi ? " is-intersection" : ""),
  );
  if (isXiangqi) {
    boardWrap.append(xiangqiBoardSvg(flipped));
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

  // Only own pieces that actually have legal moves are selectable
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
        (m) => samePos(m.from, activeSelected) && samePos(m.to, pos),
      );
      const legal = choices.length > 0;
      const isSelected = samePos(pos, activeSelected);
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
      cell.dataset.focusKey = "sq-" + row + "-" + col;
      cell.disabled = !turn || (!legal && !canSelectOwn);
      if (canSelectOwn || isSelected) {
        cell.setAttribute("aria-pressed", String(isSelected));
      }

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
      const ownerName = v ? formatName(t.players[v.side]) : "";
      const states = [];
      if (isSelected) states.push(T("ausgewählt", "selected"));
      if (legal) states.push(v ? T("schlagen", "capture") : T("Zug", "move"));
      if (isKingInCheck) states.push(T("Schach", "check"));
      cell.setAttribute(
        "aria-label",
        coordLabel +
          (v ? " " + (pieceNames[v.type] || v.type) + " " + ownerName : "") +
          (states.length ? " (" + states.join(", ") + ")" : ""),
      );

      cell.onclick = () => {
        if (!legal) {
          if (isCheckers && s.chainFrom) return;
          setPendingPromotion(null);
          setSelected(samePos(activeSelected, pos) ? null : pos);
          return;
        }
        if (choices.length > 1) {
          setPendingPromotion({ from: activeSelected, to: pos, choices });
          return;
        }
        onMove({ ...pos, from: activeSelected });
      };
    }
  }

  // Bottom captured pieces for chess
  if (isChess && Array.isArray(s.captured)) {
    renderCapturedRow(flipped ? 1 : 0);
  }

  renderRulesHint(gameId, container, ctx);
}

function renderGridGame(ctx) {
  const { container, gameId, s, t, turn, T, onMove } = ctx;
  const formatName = ctx.nameOf || makeNameFormatter(t.players || []);
  const rows = s.board.length;
  const cols = s.board[0].length;
  const isReversi = gameId === "reversi";
  const isGomoku = gameId === "gomoku";
  const isTtt = gameId === "tictactoe";

  const stage = make("div", "", container, "board-stage stage-" + gameId);

  if (isReversi && s.passedTurn && s.winner === null) {
    make(
      "div",
      turn
        ? T(
            "Gegenseite hatte keinen Zug – du bist erneut dran.",
            "Opponent had no legal move — your turn again.",
          )
        : T(
            "Kein Zug möglich – Gegenseite ist erneut dran.",
            "No legal move — opponent goes again.",
          ),
      stage,
      "status-pill warn",
    );
  }

  if (isReversi && s.scores) {
    renderScoreBar(
      s.scores,
      [formatName(t.players[0]), formatName(t.players[1])],
      ["dot-reversi-0", "dot-reversi-1"],
      "score-reversi",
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
      cell.dataset.focusKey = "grid-" + row + "-" + col;
      cell.disabled = !legal;
      const coordLabel = String.fromCharCode(97 + col) + (rows - row);
      let stateLabel = "";
      if (v === null) {
        stateLabel = T("leer", "empty");
        if (legal) {
          stateLabel +=
            isReversi && moveObj.flips?.length
              ? " (" + T("dreht ", "flips ") + moveObj.flips.length + ")"
              : " (" + T("Zug", "move") + ")";
        }
      } else if (isTtt) {
        stateLabel = (v === 0 ? "X " : "O ") + formatName(t.players[v]);
      } else if (isReversi || isGomoku) {
        stateLabel =
          (v === 0 ? T("Schwarz ", "Black ") : T("Weiß ", "White ")) +
          formatName(t.players[v]);
      } else {
        stateLabel = formatName(t.players[v]);
      }
      cell.setAttribute("aria-label", coordLabel + " " + stateLabel);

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

  renderRulesHint(gameId, container, ctx);
}

function formatUnoCardName(card, colorNames, valNames) {
  if (!card) return "";
  if (card.color === "wild") return valNames[card.value] || card.value;
  return (
    (colorNames[card.color] || card.color) +
    " " +
    (valNames[card.value] || card.value)
  );
}

function unoEventText(ev, t, T, de, formatName = shortName) {
  if (!ev || !ev.type) return "";
  const colorNames = de ? UNO_COLORS.de : UNO_COLORS.en;
  const valNames = de ? UNO_VALUES.de : UNO_VALUES.en;
  const nameOf = (idx) => formatName(t.players[idx] || "");
  const card = formatUnoCardName(ev.card, colorNames, valNames);
  const col = ev.color ? colorNames[ev.color] || ev.color : "";
  const unoTag = ev.uno ? " · UNO!" : "";
  switch (ev.type) {
    case "start-card":
      return T("Startkarte: ", "Opening card: ") + card;
    case "start-wild":
      return T(
        "Startkarte Farbwahl: " + nameOf(ev.actor) + " wählt eine Farbe.",
        "Opening Wild: " + nameOf(ev.actor) + " chooses a color.",
      );
    case "start-skip":
      return T(
        "Startkarte Aussetzen: " + nameOf(ev.target) + " setzt aus.",
        "Opening Skip: " + nameOf(ev.target) + " is skipped.",
      );
    case "start-reverse":
      return t.players.length === 2
        ? T(
            "Startkarte Richtungswechsel: Startspieler setzt aus.",
            "Opening Reverse: opening player is skipped.",
          )
        : T(
            "Startkarte Richtungswechsel: Spielrichtung umgekehrt.",
            "Opening Reverse: play direction reversed.",
          );
    case "start-draw2":
      return T(
        "Startkarte +2: " +
          nameOf(ev.target) +
          " zieht " +
          ev.count +
          " Karten.",
        "Opening +2: " + nameOf(ev.target) + " draws " + ev.count + " cards.",
      );
    case "initial-color":
      return nameOf(ev.actor) + T(" wählte ", " chose ") + col + ".";
    case "play":
      return nameOf(ev.actor) + T(" legte ", " played ") + card + unoTag;
    case "skip":
      return (
        nameOf(ev.actor) +
        T(" legte ", " played ") +
        card +
        " · " +
        nameOf(ev.target) +
        T(" setzt aus", " skipped") +
        unoTag
      );
    case "reverse":
      return (
        nameOf(ev.actor) +
        T(" änderte die Richtung (", " reversed direction (") +
        card +
        ")" +
        unoTag
      );
    case "reverse-skip":
      return (
        nameOf(ev.actor) +
        T(" legte ", " played ") +
        card +
        " · " +
        nameOf(ev.target) +
        T(" setzt aus", " skipped") +
        unoTag
      );
    case "draw2":
      return (
        nameOf(ev.actor) +
        T(" legte ", " played ") +
        card +
        " · " +
        nameOf(ev.target) +
        T(" zog ", " drew ") +
        ev.count +
        T(" Karten", " cards") +
        unoTag
      );
    case "wild":
      return (
        nameOf(ev.actor) +
        T(" legte Farbwahl -> ", " played Wild -> ") +
        col +
        unoTag
      );
    case "wild4":
      return (
        nameOf(ev.actor) +
        T(" legte +4 -> ", " played Wild +4 -> ") +
        col +
        " · " +
        nameOf(ev.target) +
        T(" muss reagieren", " must respond") +
        unoTag
      );
    case "wild4-accept":
      return (
        nameOf(ev.actor) +
        T(" nahm +4 an und zog ", " accepted +4 and drew ") +
        ev.count +
        T(" Karten.", " cards.")
      );
    case "wild4-caught":
      return (
        nameOf(ev.actor) +
        T(" entlarvte den Bluff! ", " caught the bluff! ") +
        nameOf(ev.target) +
        T(" zog ", " drew ") +
        ev.count +
        T(" Strafkarten.", " penalty cards.") +
        (col ? T(" Farbe: ", " Color: ") + col + "." : "")
      );
    case "wild4-failed":
      return (
        nameOf(ev.actor) +
        T(
          " zweifelte zu Unrecht an und zog ",
          " challenged unsuccessfully and drew ",
        ) +
        ev.count +
        T(" Karten.", " cards.")
      );
    case "uno-catch":
      return (
        nameOf(ev.actor) +
        T(" rief zuerst UNO! ", " caught missed UNO! ") +
        nameOf(ev.target) +
        T(" zog ", " drew ") +
        ev.count +
        T(" Strafkarten.", " penalty cards.")
      );
    case "uno-call":
      return nameOf(ev.actor) + T(" sagte UNO an.", " called UNO.");
    case "draw":
      return (
        nameOf(ev.actor) +
        T(" zog eine spielbare Karte.", " drew a playable card.")
      );
    case "draw-pass":
      return nameOf(ev.actor) + T(" zog eine Karte.", " drew a card.");
    case "pass":
      return (
        nameOf(ev.actor) +
        T(" behielt die gezogene Karte.", " kept the drawn card.")
      );
    case "pass-empty":
      return (
        nameOf(ev.actor) + T(" passte (Stapel leer).", " passed (deck empty).")
      );
    case "win-play": {
      const penaltyNote = ev.count
        ? Number.isInteger(ev.target)
          ? " (" +
            nameOf(ev.target) +
            " +" +
            ev.count +
            T(" Strafkarten)", " penalty cards)")
          : " (+" + ev.count + T(" Strafkarten)", " penalty cards)")
        : "!";
      return (
        nameOf(ev.actor) + T(" gewann mit ", " won with ") + card + penaltyNote
      );
    }
    case "win-empty":
      return ev.draw
        ? T(
            "Stapel leer – Runde endet unentschieden nach Punkten.",
            "Deck empty — round ends in a draw on points.",
          )
        : T(
            "Stapel leer – " + nameOf(ev.actor) + " gewinnt nach Punkten!",
            "Deck empty — " + nameOf(ev.actor) + " wins on lowest points!",
          );
    case "wild4-cancelled":
      return (
        nameOf(ev.actor) +
        T(
          " hat den Tisch verlassen – +4 entfällt.",
          " left the table — Wild +4 cancelled.",
        ) +
        (col ? T(" Farbe: ", " Color: ") + col + "." : "")
      );
    case "abandoned-skip":
      return (
        nameOf(ev.actor) +
        T(
          " hat den Tisch verlassen – Zug übersprungen.",
          " left the table — turn skipped.",
        )
      );
    default:
      return "";
  }
}

function renderUno(ctx) {
  const {
    container,
    s,
    t,
    seat,
    turn,
    T,
    de,
    onMove,
    pendingSuitCard,
    setPendingSuitCard,
    pendingUno,
    setPendingUno,
  } = ctx;
  const formatName = ctx.nameOf || makeNameFormatter(t.players || []);
  const colorNames = de ? UNO_COLORS.de : UNO_COLORS.en;
  const valNames = de ? UNO_VALUES.de : UNO_VALUES.en;
  const legal = s.legalActions || {};
  const leftSet = new Set(t.left || []);
  const table = make("div", "", container, "card-table uno-table");

  renderOpponentsStrip(table, t, s, seat, ctx);

  // Live public action feed
  const evText = unoEventText(s.lastEvent, t, T, de, formatName);
  if (evText) {
    const evBar = make("div", evText, table, "uno-event-bar");
    evBar.setAttribute("role", "status");
  }

  // Round score summary when finished (win or empty-deck tie)
  if (s.winner !== null && !s.forfeit && Array.isArray(s.scores)) {
    const labelOf = (p, idx) =>
      formatName(p) +
      (leftSet.has(p) ? T(" (verlassen)", " (left)") : "") +
      ": " +
      (s.scores[idx] ?? 0);
    if (s.winner >= 0 && typeof s.winPoints === "number") {
      const breakdown = t.players
        .map((p, idx) => (idx === s.winner ? null : labelOf(p, idx)))
        .filter(Boolean)
        .join(", ");
      const scoreBar = make(
        "div",
        T("Rundenwertung: ", "Round score: ") +
          formatName(t.players[s.winner]) +
          " +" +
          s.winPoints +
          T(" Punkte", " points") +
          (breakdown ? " (" + breakdown + ")" : ""),
        table,
        "uno-score-banner",
      );
      scoreBar.setAttribute("role", "status");
    } else if (s.winner === -1) {
      const breakdown = t.players.map((p, idx) => labelOf(p, idx)).join(", ");
      const scoreBar = make(
        "div",
        T("Rundenwertung (Unentschieden): ", "Round score (draw): ") +
          breakdown,
        table,
        "uno-score-banner",
      );
      scoreBar.setAttribute("role", "status");
    }
  }

  // Center table: Draw pile + Discard pile + Active color & direction
  const center = make("div", "", table, "card-center-area uno-center-area");

  const drawWrap = make("div", "", center, "pile-slot");
  const canDraw = Boolean(turn && legal.canDraw);
  const stockCount = s.stockCount ?? 0;
  const recyclableCount = s.recyclableCount ?? 0;
  const isReshuffle = stockCount === 0 && recyclableCount > 0;
  const shownStock = isReshuffle ? recyclableCount : stockCount;
  const drawLabel = isReshuffle
    ? T("Mischen", "Reshuffle") + " (" + recyclableCount + ")"
    : stockCount === 0
      ? T("Leer", "Empty")
      : T("Stapel", "Stock") + " (" + stockCount + ")";
  const drawBtn = make(
    "button",
    "",
    drawWrap,
    "pile-draw-btn" + (canDraw ? " is-actionable" : ""),
  );
  drawBtn.type = "button";
  drawBtn.dataset.focusKey = "uno-draw";
  drawBtn.disabled = !canDraw;
  buildUnoCardBack(drawBtn, String(shownStock));
  drawBtn.setAttribute(
    "aria-label",
    isReshuffle
      ? T(
          "Ablage mischen und ziehen (" + recyclableCount + ")",
          "Reshuffle discard and draw (" + recyclableCount + ")",
        )
      : stockCount === 0
        ? T("Stapel leer", "Deck empty")
        : T("Karte ziehen", "Draw card") + " (" + shownStock + ")",
  );
  if (canDraw) {
    drawBtn.onclick = () => onMove({ draw: true });
  }
  make("span", drawLabel, drawWrap, "pile-caption");

  const discardWrap = make("div", "", center, "pile-slot");
  const discardEl = make("div", "", discardWrap, "discard-card uno-discard");
  discardEl.setAttribute("role", "img");
  if (s.discardTop) {
    buildUnoCardContent(discardEl, s.discardTop.color, s.discardTop.value);
    discardEl.setAttribute(
      "aria-label",
      T("Ablage: ", "Discard: ") +
        formatUnoCardName(s.discardTop, colorNames, valNames),
    );
  }
  make("span", T("Ablage", "Discard"), discardWrap, "pile-caption");

  const statusWrap = make("div", "", center, "active-suit-box uno-status-box");
  const activeColor = s.currentColor || null;
  const colorBadge = make(
    "div",
    "",
    statusWrap,
    "uno-color-pill " +
      (activeColor ? "uno-pill-" + activeColor : "uno-pill-neutral"),
  );
  colorBadge.append(unoColorGlyphSvg(activeColor || "wild", "uno-pill-glyph"));
  make(
    "span",
    activeColor ? colorNames[activeColor] : T("Farbe offen", "Choose color"),
    colorBadge,
  );
  const dirBadge = make("div", "", statusWrap, "uno-direction-pill");
  dirBadge.append(unoDirectionSvg(s.direction || 1));
  make(
    "span",
    s.direction === -1
      ? T("Gegen Uhrzeigersinn", "Counter-clockwise")
      : T("Uhrzeigersinn", "Clockwise"),
    dirBadge,
  );

  // Catch missed UNO (allowed out of turn!) or late self-call
  const vulnPlayer =
    Number.isInteger(s.unoVulnerable) &&
    s.unoVulnerable >= 0 &&
    s.unoVulnerable < t.players.length
      ? t.players[s.unoVulnerable]
      : null;
  const canCatchAnytime = Boolean(
    s.winner === null &&
    seat >= 0 &&
    !leftSet.has(t.players[seat]) &&
    vulnPlayer &&
    !leftSet.has(vulnPlayer) &&
    legal.canCatchUno,
  );
  if (canCatchAnytime || (turn && legal.canCallUno)) {
    const unoActionBar = make("div", "", table, "uno-alert-actions");
    if (canCatchAnytime) {
      const targetName = formatName(vulnPlayer);
      const catchBtn = make(
        "button",
        T("UNO vergessen! ", "Catch missed UNO! ") + targetName + " (+2)",
        unoActionBar,
        "uno-catch-btn",
      );
      catchBtn.type = "button";
      catchBtn.dataset.focusKey = "uno-catch";
      catchBtn.onclick = () => onMove({ catchUno: true });
    }
    if (turn && legal.canCallUno) {
      const callBtn = make(
        "button",
        T("Jetzt UNO ansagen", "Call UNO now"),
        unoActionBar,
        "uno-toggle-btn is-armed",
      );
      callBtn.type = "button";
      callBtn.dataset.focusKey = "uno-call-now";
      callBtn.onclick = () => onMove({ callUno: true });
    }
  }

  // Wild +4 challenge prompt
  if (turn && s.phase === "challenge-wild4" && s.pendingWild4) {
    const challenger = make("div", "", table, "uno-challenge-box");
    const offender = formatName(t.players[s.pendingWild4.by]);
    const prevCol = s.pendingWild4.prevColor
      ? colorNames[s.pendingWild4.prevColor]
      : "-";
    make(
      "strong",
      T(
        offender + " hat +4 gespielt (vorherige Farbe: " + prevCol + ").",
        offender + " played Wild +4 (previous color: " + prevCol + ").",
      ),
      challenger,
    );
    make(
      "p",
      T(
        "Bei berechtigtem Zweifel (hatte noch " +
          prevCol +
          ") zieht " +
          offender +
          " 4 Karten und die Farbe bleibt " +
          prevCol +
          ". Sonst ziehst du 6.",
        "If " +
          offender +
          " actually held " +
          prevCol +
          ", they draw 4 and the color reverts to " +
          prevCol +
          ". Otherwise you draw 6.",
      ),
      challenger,
    );
    const row = make("div", "", challenger, "btn-group");
    const acceptBtn = make(
      "button",
      T("+4 ziehen", "Draw 4"),
      row,
      "primary compact",
    );
    acceptBtn.type = "button";
    acceptBtn.dataset.focusKey = "uno-accept-w4";
    acceptBtn.onclick = () => onMove({ acceptWild4: true });
    const chalBtn = make(
      "button",
      T("Bluff anzweifeln", "Challenge bluff"),
      row,
      "danger-btn compact",
    );
    chalBtn.type = "button";
    chalBtn.dataset.focusKey = "uno-challenge-w4";
    chalBtn.onclick = () => onMove({ challengeWild4: true });
  }

  // Drawn playable card action banner
  if (turn && s.phase === "drawn") {
    const drawnBar = make("div", "", table, "uno-drawn-bar");
    make(
      "strong",
      T(
        "Du hast eine spielbare Karte gezogen. Spiele sie jetzt oder beende den Zug.",
        "You drew a playable card. Play it now or pass your turn.",
      ),
      drawnBar,
    );
    const passBtn = make(
      "button",
      T("Behalten & Zug beenden", "Keep & pass"),
      drawnBar,
      "compact",
    );
    passBtn.type = "button";
    passBtn.dataset.focusKey = "uno-keep-pass";
    passBtn.onclick = () => onMove({ pass: true });
  }

  // Color picker (controlled state so background polling does not wipe it)
  const initialChoices = turn ? legal.initialColorChoices || [] : [];
  const activeOption =
    turn && pendingSuitCard
      ? legal.playOptions?.find((m) => m.cardId === pendingSuitCard)
      : null;
  const colorList = initialChoices.length
    ? initialChoices
    : activeOption?.calledColors || [];

  if (colorList.length) {
    const box = make("div", "", table, "suit-picker uno-color-picker");
    const head = make("div", "", box, "suit-picker-head");
    make("strong", T("Wähle die nächste Farbe", "Choose the next color"), head);
    if (!initialChoices.length) {
      const cancel = make(
        "button",
        T("Abbrechen", "Cancel"),
        head,
        "compact ghost-btn",
      );
      cancel.type = "button";
      cancel.dataset.focusKey = "color-cancel";
      cancel.onclick = () => setPendingSuitCard(null);
    }
    const row = make("div", "", box, "suit-picker-grid");
    for (const color of colorList) {
      const cb = make(
        "button",
        "",
        row,
        "uno-color-choice-btn uno-choice-" + color,
      );
      cb.type = "button";
      cb.dataset.focusKey = "color-" + color;
      cb.append(unoColorGlyphSvg(color, "uno-pill-glyph"));
      make("span", colorNames[color] || color, cb);
      cb.onclick = () => {
        const cardId = initialChoices.length ? undefined : pendingSuitCard;
        const callUnoNow = Boolean(
          !initialChoices.length && s.hand.length === 2 && pendingUno,
        );
        onMove({ cardId, color, ...(callUnoNow ? { uno: true } : {}) });
      };
    }
  }

  // Player hand (hidden for spectators)
  if (!s.spectator) {
    const handSection = make("div", "", table, "hand-section");
    const handHeader = make("div", "", handSection, "hand-header");
    const handTitle = make("span", "", handHeader, "uno-hand-title");
    make(
      "span",
      T("Deine Hand", "Your hand") + " (" + s.hand.length + ")",
      handTitle,
    );
    if (s.hand.length === 1 && s.unoCalled?.[seat]) {
      make("span", "UNO", handTitle, "badge uno-badge");
    }
    const handTools = make("div", "", handHeader, "btn-group");
    const showUnoToggle = Boolean(
      turn &&
      s.hand.length === 2 &&
      (s.phase === "play" || s.phase === "drawn") &&
      legal.playOptions?.length,
    );
    if (showUnoToggle) {
      const unoBtn = make(
        "button",
        pendingUno
          ? T("UNO wird angesagt", "UNO armed")
          : T("UNO ansagen", "Call UNO"),
        handTools,
        "compact uno-toggle-btn" + (pendingUno ? " is-armed" : ""),
      );
      unoBtn.type = "button";
      unoBtn.dataset.focusKey = "uno-arm";
      unoBtn.setAttribute("aria-pressed", String(Boolean(pendingUno)));
      unoBtn.onclick = () => setPendingUno(!pendingUno);
    }
    if (canDraw) {
      const drawTextBtn = make(
        "button",
        T("Karte ziehen", "Draw card"),
        handTools,
        "compact primary",
      );
      drawTextBtn.type = "button";
      drawTextBtn.dataset.focusKey = "uno-draw-btn";
      drawTextBtn.onclick = () => onMove({ draw: true });
    }
    if (turn && legal.canPass && s.phase === "play") {
      const passEmptyBtn = make(
        "button",
        T("Passen (Stapel leer)", "Pass (deck empty)"),
        handTools,
        "compact",
      );
      passEmptyBtn.type = "button";
      passEmptyBtn.dataset.focusKey = "uno-pass";
      passEmptyBtn.onclick = () => onMove({ pass: true });
    }

    // Pin newly drawn playable card at the end so it stands out immediately
    const sortedHand = [...s.hand].sort((a, b) => {
      const aDrawn = s.drawnCardId && a.id === s.drawnCardId ? 1 : 0;
      const bDrawn = s.drawnCardId && b.id === s.drawnCardId ? 1 : 0;
      if (aDrawn !== bDrawn) return aDrawn - bDrawn;
      const cd =
        (UNO_COLOR_ORDER[a.color] ?? 9) - (UNO_COLOR_ORDER[b.color] ?? 9);
      if (cd !== 0) return cd;
      return (
        (UNO_VALUE_ORDER[a.value] ?? 99) - (UNO_VALUE_ORDER[b.value] ?? 99)
      );
    });

    const handGrid = make("div", "", handSection, "card-hand uno-hand");
    for (const c of sortedHand) {
      const opt = legal.playOptions?.find((m) => m.cardId === c.id);
      const playable = Boolean(turn && opt);
      const isChosen = Boolean(pendingSuitCard && pendingSuitCard === c.id);
      const isDrawnCard = Boolean(s.drawnCardId && s.drawnCardId === c.id);
      const cb = make(
        "button",
        "",
        handGrid,
        "hand-card-btn" +
          (playable ? " is-playable" : turn ? " is-dimmed" : "") +
          (isChosen ? " is-chosen" : "") +
          (isDrawnCard ? " is-drawn-card" : ""),
      );
      cb.type = "button";
      cb.dataset.focusKey = "uno-card-" + c.id;
      cb.disabled = !playable;
      buildUnoCardContent(cb, c.color, c.value);
      cb.setAttribute(
        "aria-label",
        formatUnoCardName(c, colorNames, valNames) +
          (isDrawnCard ? T(" (neu gezogen)", " (just drawn)") : ""),
      );
      if (playable) {
        cb.onclick = () => {
          if (opt.calledColors?.length) {
            setPendingSuitCard(isChosen ? null : c.id);
          } else {
            const callUnoNow = Boolean(s.hand.length === 2 && pendingUno);
            onMove({ cardId: c.id, ...(callUnoNow ? { uno: true } : {}) });
          }
        };
      }
    }
  }
  renderRulesHint("uno", container, ctx);
}

export function renderGameSurface(ctx) {
  const { renderer } = ctx;
  if (renderer === "uno") return renderUno(ctx);
  if (renderer === "shedding") return renderShedding(ctx);
  if (renderer === "pairs") return renderPairs(ctx);
  if (renderer === "drop") return renderConnect4(ctx);
  if (renderer === "chess" || renderer === "draughts")
    return renderChessLike(ctx);
  return renderGridGame(ctx);
}
