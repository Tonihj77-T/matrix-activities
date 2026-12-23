// UNO (108-card shedding game) rule module with cryptographic shuffle,
// official Wild Draw 4 challenge, 2-player Reverse-as-Skip, draw-then-play,
// and turn-based UNO declaration / catch penalty.
const { randomInt } = require("node:crypto");

const COLORS = ["red", "yellow", "green", "blue"];
const NUMBER_VALUES = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
const ACTION_VALUES = ["skip", "reverse", "draw2"];

function createDeck() {
  const deck = [];
  let seq = 0;
  for (const color of COLORS) {
    deck.push({ id: "u" + seq++, color, value: "0" });
    for (const value of NUMBER_VALUES.slice(1)) {
      deck.push({ id: "u" + seq++, color, value });
      deck.push({ id: "u" + seq++, color, value });
    }
    for (const value of ACTION_VALUES) {
      deck.push({ id: "u" + seq++, color, value });
      deck.push({ id: "u" + seq++, color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: "u" + seq++, color: "wild", value: "wild" });
    deck.push({ id: "u" + seq++, color: "wild", value: "wild4" });
  }
  return deck;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function cardPoints(card) {
  if (card.color === "wild") return 50;
  if (ACTION_VALUES.includes(card.value)) return 20;
  return Number(card.value) || 0;
}

function totalHandPoints(hand) {
  let sum = 0;
  for (const c of hand) sum += cardPoints(c);
  return sum;
}

function topCard(state) {
  return state.discardPile[state.discardPile.length - 1] || null;
}

function isAbandoned(state, seat) {
  return Array.isArray(state.abandoned) && state.abandoned.includes(seat);
}

function activeSeatCount(state) {
  let count = 0;
  for (let i = 0; i < state.hands.length; i++) {
    if (!isAbandoned(state, i)) count++;
  }
  return count;
}

function nextSeat(state, from, steps = 1) {
  const n = state.hands.length;
  if (!n) return 0;
  let pos = from;
  const remaining = Math.max(0, steps);
  for (let s = 0; s < remaining; s++) {
    let found = false;
    for (let k = 1; k <= n; k++) {
      const candidate = (((pos + state.direction * k) % n) + n) % n;
      if (!isAbandoned(state, candidate)) {
        pos = candidate;
        found = true;
        break;
      }
    }
    if (!found) return (((from + state.direction * steps) % n) + n) % n;
  }
  return pos;
}

function refillDrawPile(state) {
  if (state.drawPile.length > 0) return;
  if (state.discardPile.length <= 1) return;
  const top = state.discardPile.pop();
  const recycled = state.discardPile.splice(0, state.discardPile.length);
  shuffle(recycled);
  state.drawPile.push(...recycled);
  state.discardPile.push(top);
}

function drawCards(state, seat, count) {
  const drawn = [];
  for (let k = 0; k < count; k++) {
    refillDrawPile(state);
    if (!state.drawPile.length) break;
    const card = state.drawPile.pop();
    state.hands[seat].push(card);
    drawn.push(card);
  }
  if (drawn.length > 0 && state.hands[seat].length > 1) {
    state.unoCalled[seat] = false;
    if (state.unoVulnerable === seat) state.unoVulnerable = null;
  }
  state.handSizes = state.hands.map((h) => h.length);
  return drawn;
}

function isCardPlayable(card, top, currentColor) {
  if (!card) return false;
  if (card.color === "wild") return true;
  if (!top) return true;
  return card.color === currentColor || card.value === top.value;
}

function computeLegalActions(state, seat) {
  const empty = {
    initialColorChoices: [],
    playOptions: [],
    canDraw: false,
    canPass: false,
    canAcceptWild4: false,
    canChallengeWild4: false,
    canCatchUno: false,
    canCallUno: false,
  };
  if (state.winner !== null) return empty;
  const canCatchUno =
    state.unoVulnerable !== null &&
    state.unoVulnerable !== seat &&
    !isAbandoned(state, state.unoVulnerable) &&
    state.hands[state.unoVulnerable]?.length === 1;
  if (state.currentPlayer !== seat) return { ...empty, canCatchUno };

  const canCallUno =
    state.unoVulnerable === seat &&
    !isAbandoned(state, seat) &&
    state.hands[seat]?.length === 1;

  if (state.phase === "choose-initial-color") {
    return { ...empty, initialColorChoices: [...COLORS], canCatchUno };
  }

  if (state.phase === "challenge-wild4") {
    return {
      ...empty,
      canAcceptWild4: true,
      canChallengeWild4: true,
      canCatchUno,
      canCallUno,
    };
  }

  const top = topCard(state);
  const hand = state.hands[seat] || [];

  if (state.phase === "drawn") {
    const drawnCard = hand.find((c) => c.id === state.drawnCardId);
    const playOptions =
      drawnCard && isCardPlayable(drawnCard, top, state.currentColor)
        ? [
            {
              cardId: drawnCard.id,
              calledColors: drawnCard.color === "wild" ? [...COLORS] : [],
            },
          ]
        : [];
    return { ...empty, playOptions, canPass: true, canCatchUno, canCallUno };
  }

  const playOptions = [];
  for (const c of hand) {
    if (isCardPlayable(c, top, state.currentColor)) {
      playOptions.push({
        cardId: c.id,
        calledColors: c.color === "wild" ? [...COLORS] : [],
      });
    }
  }
  const hasStock = state.drawPile.length > 0 || state.discardPile.length > 1;
  return {
    ...empty,
    playOptions,
    canDraw: hasStock,
    canPass: !hasStock && playOptions.length === 0,
    canCatchUno,
    canCallUno,
  };
}

function createState() {
  return {
    drawPile: [],
    discardPile: [],
    hands: [],
    handSizes: [],
    currentPlayer: 0,
    direction: 1,
    currentColor: null,
    phase: "play",
    drawnCardId: null,
    pendingWild4: null,
    unoCalled: [],
    unoVulnerable: null,
    lastEvent: null,
    winner: null,
    winPoints: 0,
    scores: null,
    emptyPassSeats: [],
    consecutiveEmptyPasses: 0,
    abandoned: [],
  };
}

function initGame(state, playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 10) {
    throw new RangeError("UNO requires 2 to 10 players");
  }
  const deck = createDeck();
  shuffle(deck);
  state.drawPile = deck;
  state.discardPile = [];
  state.hands = Array.from({ length: playerCount }, () => []);
  state.unoCalled = Array(playerCount).fill(false);
  state.unoVulnerable = null;
  state.direction = 1;
  state.currentColor = null;
  state.phase = "play";
  state.drawnCardId = null;
  state.pendingWild4 = null;
  state.winner = null;
  state.winPoints = 0;
  state.scores = null;
  state.emptyPassSeats = [];
  state.consecutiveEmptyPasses = 0;
  state.abandoned = [];

  for (let round = 0; round < 7; round++) {
    for (let seat = 0; seat < playerCount; seat++) {
      state.hands[seat].push(state.drawPile.pop());
    }
  }
  state.handSizes = state.hands.map((h) => h.length);

  // Flip starting discard; Wild Draw 4 must be returned and reshuffled.
  let start = state.drawPile.pop();
  while (start.value === "wild4") {
    state.drawPile.push(start);
    shuffle(state.drawPile);
    start = state.drawPile.pop();
  }
  state.discardPile.push(start);

  if (start.value === "wild") {
    state.phase = "choose-initial-color";
    state.currentColor = null;
    state.currentPlayer = 0;
    state.lastEvent = { type: "start-wild", actor: 0 };
  } else if (start.value === "skip") {
    state.currentColor = start.color;
    state.currentPlayer = nextSeat(state, 0, 1);
    state.lastEvent = { type: "start-skip", target: 0 };
  } else if (start.value === "reverse") {
    state.currentColor = start.color;
    state.direction = -1;
    state.currentPlayer = playerCount === 2 ? 1 : playerCount - 1;
    state.lastEvent = { type: "start-reverse", actor: 0 };
  } else if (start.value === "draw2") {
    state.currentColor = start.color;
    const drawn = drawCards(state, 0, 2);
    state.currentPlayer = nextSeat(state, 0, 1);
    state.lastEvent = { type: "start-draw2", target: 0, count: drawn.length };
  } else {
    state.currentColor = start.color;
    state.currentPlayer = 0;
    state.lastEvent = {
      type: "start-card",
      card: { color: start.color, value: start.value },
    };
  }
}

function clearExpiredUnoVulnerability(state, actingSeat) {
  if (state.unoVulnerable !== null && state.unoVulnerable !== actingSeat) {
    state.unoVulnerable = null;
  }
}

function finishGame(state, winner) {
  state.winner = winner;
  state.phase = "play";
  state.drawnCardId = null;
  state.pendingWild4 = null;
  state.unoVulnerable = null;
  state.scores = state.hands.map(totalHandPoints);
  state.winPoints = state.scores.reduce(
    (sum, pts, idx) =>
      idx === winner || isAbandoned(state, idx) ? sum : sum + pts,
    0,
  );
  state.handSizes = state.hands.map((h) => h.length);
}

function resolveEmptyDeck(state) {
  const scores = state.hands.map(totalHandPoints);
  const eligible = scores
    .map((pts, idx) => (isAbandoned(state, idx) ? null : { pts, idx }))
    .filter(Boolean);
  if (eligible.length === 0) {
    state.winner = -1;
    state.phase = "play";
    state.drawnCardId = null;
    state.pendingWild4 = null;
    state.unoVulnerable = null;
    state.scores = scores;
    state.winPoints = 0;
    state.handSizes = state.hands.map((h) => h.length);
    state.lastEvent = { type: "win-empty", draw: true };
    return;
  }
  const minScore = Math.min(...eligible.map((p) => p.pts));
  const leaders = eligible.filter((p) => p.pts === minScore).map((p) => p.idx);
  if (leaders.length === 1) {
    finishGame(state, leaders[0]);
    state.lastEvent = { type: "win-empty", actor: leaders[0] };
  } else {
    state.winner = -1;
    state.phase = "play";
    state.drawnCardId = null;
    state.pendingWild4 = null;
    state.unoVulnerable = null;
    state.scores = scores;
    state.winPoints = 0;
    state.handSizes = state.hands.map((h) => h.length);
    state.lastEvent = { type: "win-empty", draw: true };
  }
}

function handleMove(move, state, seat, opts = {}) {
  if (state.winner !== null) return "Game over";
  if (!move || typeof move !== "object") return "Invalid move";
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.hands.length) {
    return "Invalid seat";
  }

  // Reject ambiguous mixed payloads (e.g. { draw: true, cardId: "u1" } or { catchUno: true, cardId: "u1" }).
  const flagCount = [
    move.catchUno === true,
    move.callUno === true,
    move.acceptWild4 === true,
    move.challengeWild4 === true,
    move.draw === true,
    move.pass === true,
    move.cardId !== undefined,
  ].filter(Boolean).length;
  if (flagCount > 1) return "Ambiguous move";

  // Catch another player who dropped to 1 card without declaring UNO
  // (allowed out of turn so 2-player Skip/Reverse/Draw 2 remain catchable).
  if (move.catchUno === true) {
    const target = state.unoVulnerable;
    if (
      target === null ||
      target === seat ||
      isAbandoned(state, target) ||
      state.hands[target]?.length !== 1
    )
      return "No player to catch";
    const drawn = drawCards(state, target, 2);
    state.unoVulnerable = null;
    state.unoCalled[target] = false;
    state.lastEvent = {
      type: "uno-catch",
      actor: seat,
      target,
      count: drawn.length,
    };
    return null;
  }

  if (seat !== state.currentPlayer) return "Not your turn";

  // Late self-call if turn returned to the vulnerable player before being caught.
  if (move.callUno === true) {
    if (state.unoVulnerable !== seat || state.hands[seat]?.length !== 1)
      return "Cannot call UNO now";
    state.unoVulnerable = null;
    state.unoCalled[seat] = true;
    state.lastEvent = { type: "uno-call", actor: seat };
    return null;
  }

  const maybeClearVuln = () => {
    if (!opts.preserveVulnerability) clearExpiredUnoVulnerability(state, seat);
  };

  if (state.phase === "choose-initial-color") {
    if (!COLORS.includes(move.color)) return "Invalid color";
    maybeClearVuln();
    state.currentColor = move.color;
    state.phase = "play";
    state.lastEvent = {
      type: "initial-color",
      actor: seat,
      color: move.color,
    };
    return null;
  }

  if (state.phase === "challenge-wild4") {
    const pending = state.pendingWild4;
    if (!pending || pending.target !== seat) return "Invalid challenge state";
    maybeClearVuln();
    if (move.acceptWild4 === true) {
      const drawn = drawCards(state, seat, 4);
      state.pendingWild4 = null;
      state.phase = "play";
      state.currentPlayer = nextSeat(state, seat, 1);
      state.lastEvent = {
        type: "wild4-accept",
        actor: seat,
        count: drawn.length,
      };
      return null;
    }
    if (move.challengeWild4 === true) {
      state.pendingWild4 = null;
      state.phase = "play";
      if (pending.offenderHadColor) {
        const drawn = drawCards(state, pending.by, 4);
        if (pending.prevColor) state.currentColor = pending.prevColor;
        state.currentPlayer = seat;
        state.lastEvent = {
          type: "wild4-caught",
          actor: seat,
          target: pending.by,
          color: state.currentColor,
          count: drawn.length,
        };
      } else {
        const drawn = drawCards(state, seat, 6);
        state.currentPlayer = nextSeat(state, seat, 1);
        state.lastEvent = {
          type: "wild4-failed",
          actor: seat,
          target: pending.by,
          count: drawn.length,
        };
      }
      return null;
    }
    return "Must accept or challenge Wild Draw 4";
  }

  if (move.draw === true) {
    if (state.phase !== "play") return "Cannot draw now";
    refillDrawPile(state);
    if (!state.drawPile.length) return "Deck empty";
    maybeClearVuln();
    state.emptyPassSeats = [];
    state.consecutiveEmptyPasses = 0;
    const [card] = drawCards(state, seat, 1);
    const top = topCard(state);
    if (isCardPlayable(card, top, state.currentColor)) {
      state.phase = "drawn";
      state.drawnCardId = card.id;
      state.lastEvent = { type: "draw", actor: seat, count: 1 };
    } else {
      state.phase = "play";
      state.drawnCardId = null;
      state.currentPlayer = nextSeat(state, seat, 1);
      state.lastEvent = { type: "draw-pass", actor: seat, count: 1 };
    }
    return null;
  }

  if (move.pass === true) {
    if (state.phase === "drawn") {
      maybeClearVuln();
      state.emptyPassSeats = [];
      state.consecutiveEmptyPasses = 0;
      state.phase = "play";
      state.drawnCardId = null;
      state.currentPlayer = nextSeat(state, seat, 1);
      state.lastEvent = { type: "pass", actor: seat };
      return null;
    }
    const actions = computeLegalActions(state, seat);
    if (state.phase === "play" && actions.canPass) {
      maybeClearVuln();
      if (!Array.isArray(state.emptyPassSeats)) state.emptyPassSeats = [];
      if (!state.emptyPassSeats.includes(seat)) state.emptyPassSeats.push(seat);
      state.consecutiveEmptyPasses = state.emptyPassSeats.length;
      if (maybeResolveEmptyDeck(state)) return null;
      state.currentPlayer = nextSeat(state, seat, 1);
      state.lastEvent = { type: "pass-empty", actor: seat };
      return null;
    }
    return "Cannot pass now";
  }

  if (typeof move.cardId !== "string" || !move.cardId) return "Invalid card";
  const hand = state.hands[seat];
  const cardIdx = hand.findIndex((c) => c.id === move.cardId);
  if (cardIdx < 0) return "Card not in hand";
  if (state.phase === "drawn" && move.cardId !== state.drawnCardId) {
    return "Must play drawn card or pass";
  }
  const card = hand[cardIdx];
  const top = topCard(state);
  if (!isCardPlayable(card, top, state.currentColor)) return "Illegal card";
  if (card.color === "wild" && !COLORS.includes(move.color)) {
    return "Must choose color";
  }

  maybeClearVuln();
  state.emptyPassSeats = [];
  state.consecutiveEmptyPasses = 0;

  const prevColor = state.currentColor;
  const offenderHadColor =
    card.value === "wild4"
      ? hand.some((c) => c.id !== card.id && c.color === prevColor)
      : false;

  hand.splice(cardIdx, 1);
  state.discardPile.push(card);
  state.phase = "play";
  state.drawnCardId = null;
  state.handSizes = state.hands.map((h) => h.length);

  if (hand.length === 0) {
    state.currentColor = card.color === "wild" ? move.color : card.color;
    let penaltyDrawn = 0;
    let penaltyTarget = null;
    if (card.value === "draw2" || card.value === "wild4") {
      // A last-card Wild+4 is never a bluff because no other card remains in hand.
      penaltyTarget = nextSeat(state, seat, 1);
      const count = card.value === "draw2" ? 2 : 4;
      penaltyDrawn = drawCards(state, penaltyTarget, count).length;
    }
    state.lastEvent = {
      type: "win-play",
      actor: seat,
      card: { color: card.color, value: card.value },
      color: state.currentColor,
      ...(penaltyTarget !== null ? { target: penaltyTarget } : {}),
      ...(penaltyDrawn ? { count: penaltyDrawn } : {}),
    };
    finishGame(state, seat);
    return null;
  }

  let declaredUno = false;
  if (hand.length === 1) {
    if (move.uno === true) {
      state.unoCalled[seat] = true;
      state.unoVulnerable = null;
      declaredUno = true;
    } else {
      state.unoCalled[seat] = false;
      if (!opts.preserveVulnerability) state.unoVulnerable = seat;
    }
  } else {
    state.unoCalled[seat] = false;
    if (state.unoVulnerable === seat) state.unoVulnerable = null;
  }

  if (card.value === "skip") {
    const skipped = nextSeat(state, seat, 1);
    state.currentColor = card.color;
    state.currentPlayer = nextSeat(state, seat, 2);
    state.lastEvent = {
      type: "skip",
      actor: seat,
      target: skipped,
      card: { color: card.color, value: card.value },
      uno: declaredUno,
    };
  } else if (card.value === "reverse") {
    state.currentColor = card.color;
    state.direction = -state.direction;
    if (activeSeatCount(state) === 2) {
      const skipped = nextSeat(state, seat, 1);
      state.currentPlayer = seat;
      state.lastEvent = {
        type: "reverse-skip",
        actor: seat,
        target: skipped,
        card: { color: card.color, value: card.value },
        uno: declaredUno,
      };
    } else {
      state.currentPlayer = nextSeat(state, seat, 1);
      state.lastEvent = {
        type: "reverse",
        actor: seat,
        card: { color: card.color, value: card.value },
        uno: declaredUno,
      };
    }
  } else if (card.value === "draw2") {
    const target = nextSeat(state, seat, 1);
    state.currentColor = card.color;
    const drawn = drawCards(state, target, 2);
    state.currentPlayer = nextSeat(state, seat, 2);
    state.lastEvent = {
      type: "draw2",
      actor: seat,
      target,
      count: drawn.length,
      card: { color: card.color, value: card.value },
      uno: declaredUno,
    };
  } else if (card.value === "wild") {
    state.currentColor = move.color;
    state.currentPlayer = nextSeat(state, seat, 1);
    state.lastEvent = {
      type: "wild",
      actor: seat,
      color: move.color,
      card: { color: card.color, value: card.value },
      uno: declaredUno,
    };
  } else if (card.value === "wild4") {
    const target = nextSeat(state, seat, 1);
    state.currentColor = move.color;
    state.phase = "challenge-wild4";
    state.pendingWild4 = {
      by: seat,
      target,
      prevColor,
      offenderHadColor,
    };
    state.currentPlayer = target;
    state.lastEvent = {
      type: "wild4",
      actor: seat,
      target,
      color: move.color,
      card: { color: card.color, value: card.value },
      uno: declaredUno,
    };
  } else {
    state.currentColor = card.color;
    state.currentPlayer = nextSeat(state, seat, 1);
    state.lastEvent = {
      type: "play",
      actor: seat,
      card: { color: card.color, value: card.value },
      uno: declaredUno,
    };
  }

  return null;
}

function playerView(state, seat) {
  const top = topCard(state);
  const safePending = state.pendingWild4
    ? {
        by: state.pendingWild4.by,
        target: state.pendingWild4.target,
        prevColor: state.pendingWild4.prevColor,
      }
    : null;
  return {
    currentPlayer: state.currentPlayer,
    winner: state.winner,
    forfeit: Boolean(state.forfeit),
    phase: state.phase,
    direction: state.direction,
    currentColor: state.currentColor,
    discardTop: top ? { color: top.color, value: top.value } : null,
    stockCount: state.drawPile.length,
    recyclableCount: Math.max(0, state.discardPile.length - 1),
    hand: (state.hands[seat] || []).map((c) => ({
      id: c.id,
      color: c.color,
      value: c.value,
    })),
    handSizes: [...state.handSizes],
    unoCalled: [...state.unoCalled],
    unoVulnerable: state.unoVulnerable,
    drawnCardId:
      state.phase === "drawn" && state.currentPlayer === seat
        ? state.drawnCardId
        : null,
    pendingWild4: safePending,
    lastEvent: state.lastEvent ? { ...state.lastEvent } : null,
    winPoints: state.winner !== null ? state.winPoints || 0 : null,
    scores:
      state.winner !== null && Array.isArray(state.scores)
        ? [...state.scores]
        : null,
    legalActions: computeLegalActions(state, seat),
  };
}

function maybeResolveEmptyDeck(state) {
  if (
    state.winner !== null ||
    state.phase !== "play" ||
    state.drawPile.length > 0 ||
    state.discardPile.length > 1
  )
    return false;
  const passed = Array.isArray(state.emptyPassSeats)
    ? state.emptyPassSeats
    : [];
  const active = [];
  for (let i = 0; i < state.hands.length; i++) {
    if (!isAbandoned(state, i)) active.push(i);
  }
  if (active.length > 0 && active.every((idx) => passed.includes(idx))) {
    resolveEmptyDeck(state);
    return true;
  }
  return false;
}

function onLeave(state, seat) {
  if (!Array.isArray(state.abandoned)) state.abandoned = [];
  if (!state.abandoned.includes(seat)) state.abandoned.push(seat);
  if (Array.isArray(state.emptyPassSeats)) {
    state.emptyPassSeats = state.emptyPassSeats.filter((idx) => idx !== seat);
    state.consecutiveEmptyPasses = state.emptyPassSeats.length;
  }
  if (state.unoVulnerable === seat) state.unoVulnerable = null;
  if (Array.isArray(state.unoCalled)) state.unoCalled[seat] = false;
  if (state.phase === "challenge-wild4" && state.pendingWild4) {
    const pending = state.pendingWild4;
    if (pending.by === seat) {
      state.pendingWild4 = null;
      state.phase = "play";
      if (pending.prevColor) state.currentColor = pending.prevColor;
      if (isAbandoned(state, pending.target)) {
        state.currentPlayer = nextSeat(state, pending.target, 1);
      } else {
        state.currentPlayer = pending.target;
      }
      state.lastEvent = {
        type: "wild4-cancelled",
        actor: seat,
        ...(pending.prevColor ? { color: pending.prevColor } : {}),
      };
    } else if (pending.target === seat) {
      const nextTarget = nextSeat(state, seat, 1);
      if (nextTarget === pending.by || isAbandoned(state, nextTarget)) {
        state.pendingWild4 = null;
        state.phase = "play";
        state.currentPlayer = nextTarget;
        state.lastEvent = { type: "abandoned-skip", actor: seat };
      } else {
        state.pendingWild4 = { ...pending, target: nextTarget };
        state.currentPlayer = nextTarget;
        state.lastEvent = {
          type: "wild4",
          actor: pending.by,
          target: nextTarget,
          color: state.currentColor,
          card: { color: "wild", value: "wild4" },
          uno: Boolean(state.unoCalled?.[pending.by]),
        };
      }
    }
  }
  maybeResolveEmptyDeck(state);
}

function passAbandoned(state, seat) {
  if (state.winner !== null || state.currentPlayer !== seat) return false;
  const keepInitialColor = state.phase === "choose-initial-color";
  state.phase = keepInitialColor ? "choose-initial-color" : "play";
  state.drawnCardId = null;
  state.pendingWild4 = null;
  state.currentPlayer = nextSeat(state, seat, 1);
  state.lastEvent = keepInitialColor
    ? { type: "start-wild", actor: state.currentPlayer }
    : { type: "abandoned-skip", actor: seat };
  return true;
}

module.exports = {
  maxPlayers: 10,
  COLORS,
  createDeck,
  createState,
  initGame,
  handleMove,
  playerView,
  onLeave,
  passAbandoned,
};
