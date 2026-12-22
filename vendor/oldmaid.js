// Modified by Matrix Activities: textual Joker and cryptographic shuffle.
// games/oldmaid.js
// 抽鬼牌 (Old Maid) — Draw a specific card from opponent, discard pairs, don't end with the joker!

exports.name = 'oldmaid';
exports.maxPlayers = 6;
const { pick } = require('./lib/i18n');

const SUITS = ['s', 'h', 'c', 'd'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function createDeck() {
  const deck = [];
  for (const r of RANKS) {
    for (const s of SUITS) {
      deck.push({ rank: r, suit: s, id: r + s });
    }
  }
  deck.push({ rank: 'Joker', suit: '', id: 'J1' });
  return deck;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = require("node:crypto").randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function findPair(hand) {
  const byRank = {};
  for (let i = 0; i < hand.length; i++) {
    const card = hand[i];
    if (card.rank === 'Joker') continue;
    if (byRank[card.rank] !== undefined) return [byRank[card.rank], i];
    byRank[card.rank] = i;
  }
  return null;
}

// Returns array of discarded pairs: [{rank, cardA, cardB}, ...]
function discardAllPairsWithLog(hand) {
  const discarded = [];
  let pair;
  while ((pair = findPair(hand)) !== null) {
    const a = Math.max(pair[0], pair[1]);
    const b = Math.min(pair[0], pair[1]);
    const cardA = Object.assign({}, hand[a]);
    const cardB = Object.assign({}, hand[b]);
    discarded.push({ rank: cardA.rank, cardA: cardA, cardB: cardB });
    hand.splice(a, 1);
    hand.splice(b, 1);
  }
  return discarded;
}

exports.createState = () => ({
  hands: [],
  handSizes: [],
  abandoned: [],
  currentPlayer: 0,
  winner: null,
  loser: null,
  lastDraw: null,       // { from, to, card }
  lastDiscards: null,   // { player, pairs: [{rank, cardA, cardB}, ...] }
  messages: [],         // log: [{text, time, highlight}]
});

function isAbandoned(state, seat) {
  return Array.isArray(state.abandoned) && state.abandoned.includes(seat);
}

exports.initGame = function (state, playerCount) {
  const deck = createDeck();
  shuffle(deck);

  state.hands = [];
  state.abandoned = [];
  for (let i = 0; i < playerCount; i++) state.hands.push([]);
  for (let i = 0; i < deck.length; i++) {
    state.hands[i % playerCount].push(deck[i]);
  }

  // Log initial discards per player
  state.messages = [];
  for (let i = 0; i < playerCount; i++) {
    const discards = discardAllPairsWithLog(state.hands[i]);
    for (const d of discards) {
      state.messages.push({ text: pick(state, 'P' + (i + 1) + ' 开局弃掉对子: ' + d.rank + ' ' + d.rank, 'P' + (i + 1) + ' discarded pair: ' + d.rank + ' ' + d.rank), time: Date.now(), kind: 'open_pair', player: i, rank: d.rank });
    }
  }

  state.winner = null;
  state.loser = null;
  // Seat 0 may have discarded its whole hand; start with the first seat that still holds cards.
  state.currentPlayer = Math.max(0, state.hands.findIndex(h => h.length > 0));
  state.lastDraw = null;
  state.lastDiscards = null;
  state.handSizes = state.hands.map(h => h.length);
};

// Seat the current player draws from: the next active one (clockwise) who still has cards, or -1.
exports.drawTarget = function (state, playerIndex) {
  const n = state.hands.length;
  for (let k = 1; k < n; k++) {
    const t = (playerIndex + k) % n;
    if (!isAbandoned(state, t) && state.hands[t].length > 0) return t;
  }
  return -1;
};

exports.onLeave = function (state, seat) {
  if (!Array.isArray(state.abandoned)) state.abandoned = [];
  if (!state.abandoned.includes(seat)) state.abandoned.push(seat);
  if (state.winner !== null || state.loser !== null) return;
  const active = [];
  for (let i = 0; i < state.hands.length; i++) {
    if (!isAbandoned(state, i)) active.push(i);
  }
  const leftover = state.hands[seat] ? state.hands[seat].splice(0) : [];
  const activeWithCards = active.filter(i => state.hands[i].length > 0);
  const recipients = activeWithCards.length ? activeWithCards : active;
  if (leftover.length && recipients.length) {
    shuffle(leftover);
    for (let k = 0; k < leftover.length; k++) {
      const target = recipients[k % recipients.length];
      state.hands[target].push(leftover[k]);
    }
    for (const target of recipients) {
      const discards = discardAllPairsWithLog(state.hands[target]);
      if (discards.length > 0) {
        for (const d of discards) {
          state.messages.push({
            text: pick(state, 'P' + (target + 1) + ' 弃掉对子: ' + d.rank + ' ' + d.rank, 'P' + (target + 1) + ' discarded pair: ' + d.rank + ' ' + d.rank),
            time: Date.now(),
            highlight: true,
            kind: 'pair',
            player: target,
            rank: d.rank,
          });
        }
        state.lastDiscards = { player: target, pairs: discards };
      }
    }
    while (state.messages.length > 30) state.messages.shift();
  }
  state.handSizes = state.hands.map(h => h.length);
  state.lastDraw = null;
  const withCards = active.filter(i => state.hands[i].length > 0);
  if (withCards.length <= 1) {
    state.loser = withCards.length ? withCards[0] : (active[0] ?? seat);
    state.winner = -1;
    return;
  }
  if (isAbandoned(state, state.currentPlayer) || state.hands[state.currentPlayer].length === 0) {
    const n = state.hands.length;
    for (let k = 1; k <= n; k++) {
      const cand = (state.currentPlayer + k) % n;
      if (!isAbandoned(state, cand) && state.hands[cand].length > 0) {
        state.currentPlayer = cand;
        break;
      }
    }
  }
};

exports.passAbandoned = function (state, seat) {
  if (state.winner !== null || state.loser !== null || state.currentPlayer !== seat) return false;
  const n = state.hands.length;
  for (let k = 1; k <= n; k++) {
    const cand = (seat + k) % n;
    if (!isAbandoned(state, cand) && state.hands[cand].length > 0) {
      state.currentPlayer = cand;
      return true;
    }
  }
  return false;
};

exports.handleMove = function (data, state, playerIndex) {
  if (state.winner !== null || state.loser !== null) return 'g_game_over';
  if (isAbandoned(state, playerIndex)) return 'g_not_your_turn';
  if (state.currentPlayer !== playerIndex) return 'g_not_your_turn';
  if (state.hands[playerIndex].length === 0) return 'om_no_hand';

  // Allow _ping — a no-op move to trigger UI re-render
  if (data && data._ping === true) return null;

  const { cardIndex } = data || {};

  // Official rule: draw from the player to your left, skipping anyone who is already out of cards.
  const drawFrom = exports.drawTarget(state, playerIndex);
  if (drawFrom < 0) return 'om_player_no_cards';

  // Validate cardIndex — player picks a specific face-down card
  if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= state.hands[drawFrom].length) {
    return 'om_invalid_draw_position';
  }

  // Draw the chosen card
  const drawnCard = state.hands[drawFrom].splice(cardIndex, 1)[0];
  state.hands[playerIndex].push(drawnCard);
  state.lastDraw = { from: drawFrom, to: playerIndex, card: drawnCard };

  // Log: who drew from whom
  var suitSymbols = { s: '♠\uFE0E', h: '♥\uFE0E', c: '♣\uFE0E', d: '♦\uFE0E' };
  var dispCard = drawnCard.rank + (drawnCard.suit ? suitSymbols[drawnCard.suit] : '');
  state.messages.push({
    text: pick(state, 'P' + (playerIndex + 1) + ' 从 P' + (drawFrom + 1) + ' 抽到了一张牌', 'P' + (playerIndex + 1) + ' drew a card from P' + (drawFrom + 1)),
    time: Date.now(),
    from: drawFrom,
    to: playerIndex,
    cardDrawn: dispCard,
    kind: 'draw',
    player: playerIndex,
  });

  // Discard any newly formed pairs + log them
  const discards = discardAllPairsWithLog(state.hands[playerIndex]);
  if (discards.length > 0) {
    for (const d of discards) {
      state.messages.push({
        text: pick(state, 'P' + (playerIndex + 1) + ' 弃掉对子: ' + d.rank + ' ' + d.rank, 'P' + (playerIndex + 1) + ' discarded pair: ' + d.rank + ' ' + d.rank),
        time: Date.now(),
        highlight: true,
        kind: 'pair',
        player: playerIndex,
        rank: d.rank,
      });
    }
    state.lastDiscards = { player: playerIndex, pairs: discards };
  }

  // Trim log
  while (state.messages.length > 30) state.messages.shift();

  // Check if current player cleared all cards
  if (state.hands[playerIndex].length === 0) {
    state.messages.push({ text: pick(state, 'P' + (playerIndex + 1) + ' 手牌清空！', 'P' + (playerIndex + 1) + ' hand is empty!'), time: Date.now(), highlight: true, kind: 'empty', player: playerIndex });
  }
  // The game is over as soon as at most one active player still holds cards: that player has the joker.
  const withCards = [];
  for (let i = 0; i < state.hands.length; i++) {
    if (!isAbandoned(state, i) && state.hands[i].length > 0) withCards.push(i);
  }
  if (withCards.length <= 1) {
    state.handSizes = state.hands.map(h => h.length);
    state.loser = withCards.length ? withCards[0] : playerIndex;
    state.winner = -1;
    return null;
  }

  // Move to next active player with cards (skip empty hands and abandoned seats)
  let turn = (playerIndex + 1) % state.hands.length;
  for (let i = 0; i < state.hands.length; i++) {
    if (!isAbandoned(state, turn) && state.hands[turn].length > 0) break;
    turn = (turn + 1) % state.hands.length;
  }
  state.currentPlayer = turn;
  state.drawingFrom = -1;
  state.handSizes = state.hands.map(h => h.length);

  return null;
};

// Hide other players' cards (and draw piles) from each client.
const { maskView } = require('./lib/hidden');
exports.playerView = function (state, playerIndex) {
  const view = maskView(state, playerIndex);
  if (view === state) return view;
  // Only the two players involved know which card changed hands.
  const sees = d => d.from === playerIndex || d.to === playerIndex;
  if (state.lastDraw && !sees(state.lastDraw)) view.lastDraw = Object.assign({}, state.lastDraw, { card: null });
  view.messages = (state.messages || []).map(m => (m.cardDrawn && !sees(m) ? Object.assign({}, m, { cardDrawn: null }) : m));
  return view;
};
