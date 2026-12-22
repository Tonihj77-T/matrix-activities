// Crisp inline SVG artwork for all games, pieces, cards, and catalog icons.
// Uses pure DOM SVG elements so strict `default-src 'self'` CSP is preserved.

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (parent) parent.append(node);
  return node;
}

// Staunton-inspired chess pieces (viewBox 0 0 45 45)
const CHESS_SHAPES = {
  K: (g, fill, stroke, detail) => {
    svgEl(
      "path",
      {
        d: "M22.5 11.63V6M20 8h5",
        fill: "none",
        stroke,
        "stroke-width": 2,
        "stroke-linecap": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M12.5 37c5.5 3.5 14.5 3.5 20 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-2.5-7.5-12-10.5-16-4-3 6 6 10.5 6 10.5v7z",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M12.5 30c5.5-3 14.5-3 20 0M12.5 33.5c5.5-3 14.5-3 20 0M12.5 37c5.5-3 14.5-3 20 0",
        fill: "none",
        stroke: detail,
        "stroke-width": 1.3,
        "stroke-linecap": "round",
      },
      g,
    );
  },
  Q: (g, fill, stroke, detail) => {
    for (const [cx, cy] of [
      [6, 12],
      [14, 9],
      [22.5, 8],
      [31, 9],
      [39, 12],
    ]) {
      svgEl("circle", { cx, cy, r: 2.3, fill, stroke, "stroke-width": 1.4 }, g);
    }
    svgEl(
      "path",
      {
        d: "M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0",
        fill: "none",
        stroke: detail,
        "stroke-width": 1.3,
        "stroke-linecap": "round",
      },
      g,
    );
  },
  R: (g, fill, stroke, detail) => {
    svgEl(
      "path",
      {
        d: "M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M34 14l-3 3H14l-3-3",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M31 17v12.5H14V17",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M31 29.5l1.5 2.5h-20l1.5-2.5",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M12 32h21M14 29.5h17M14 17h17",
        fill: "none",
        stroke: detail,
        "stroke-width": 1.2,
      },
      g,
    );
  },
  B: (g, fill, stroke, detail) => {
    svgEl(
      "path",
      {
        d: "M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "circle",
      { cx: 22.5, cy: 8, r: 2.5, fill, stroke, "stroke-width": 1.5 },
      g,
    );
    svgEl(
      "path",
      {
        d: "M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5",
        fill: "none",
        stroke: detail,
        "stroke-width": 1.4,
        "stroke-linecap": "round",
      },
      g,
    );
  },
  N: (g, fill, stroke, detail) => {
    svgEl(
      "path",
      {
        d: "M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl("circle", { cx: 15, cy: 15.5, r: 1.2, fill: detail }, g);
    svgEl(
      "path",
      {
        d: "M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z",
        fill: detail,
        opacity: 0.35,
      },
      g,
    );
  },
  P: (g, fill, stroke, detail) => {
    svgEl(
      "path",
      {
        d: "M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z",
        fill,
        stroke,
        "stroke-width": 1.6,
        "stroke-linejoin": "round",
      },
      g,
    );
    svgEl(
      "path",
      {
        d: "M14.5 36.5h16",
        fill: "none",
        stroke: detail,
        "stroke-width": 1.3,
        "stroke-linecap": "round",
      },
      g,
    );
  },
};

export function chessPieceSvg(type, side, cls = "piece-svg") {
  const svg = svgEl("svg", {
    viewBox: "0 0 45 45",
    class: cls + (side === 0 ? " piece-white" : " piece-black"),
    "aria-hidden": "true",
  });
  const isWhite = side === 0;
  const fill = isWhite ? "#faf6ee" : "#1c222b";
  const stroke = isWhite ? "#1a222b" : "#dce4ee";
  const detail = isWhite ? "#5a6674" : "#9aa9bc";
  const g = svgEl("g", {}, svg);
  const draw = CHESS_SHAPES[type] || CHESS_SHAPES.P;
  draw(g, fill, stroke, detail);
  return svg;
}

export function tttMarkSvg(side) {
  const svg = svgEl("svg", {
    viewBox: "0 0 64 64",
    class: "piece-svg ttt-svg " + (side === 0 ? "ttt-x" : "ttt-o"),
    "aria-hidden": "true",
  });
  if (side === 0) {
    svgEl(
      "path",
      {
        d: "M17 17 L47 47 M47 17 L17 47",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 7.5,
        "stroke-linecap": "round",
      },
      svg,
    );
  } else {
    svgEl(
      "circle",
      {
        cx: 32,
        cy: 32,
        r: 17,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 7.5,
      },
      svg,
    );
  }
  return svg;
}

export function checkerPieceSvg(side, isKing) {
  const svg = svgEl("svg", {
    viewBox: "0 0 64 64",
    class:
      "piece-svg checker-svg " +
      (side === 0 ? "checker-light" : "checker-dark"),
    "aria-hidden": "true",
  });
  const outer = side === 0 ? "#f2e8d4" : "#b93d35";
  const rim = side === 0 ? "#c3b293" : "#7c1f1a";
  const inner = side === 0 ? "#fbf6eb" : "#d45349";
  const ring = side === 0 ? "#d2c3a7" : "#932923";
  svgEl("circle", { cx: 32, cy: 34, r: 24, fill: "rgba(0,0,0,0.35)" }, svg);
  svgEl(
    "circle",
    { cx: 32, cy: 31, r: 24, fill: outer, stroke: rim, "stroke-width": 2.5 },
    svg,
  );
  svgEl(
    "circle",
    { cx: 32, cy: 31, r: 18, fill: inner, stroke: ring, "stroke-width": 1.8 },
    svg,
  );
  svgEl(
    "circle",
    {
      cx: 32,
      cy: 31,
      r: 12.5,
      fill: "none",
      stroke: ring,
      "stroke-width": 1.3,
      opacity: 0.7,
    },
    svg,
  );
  if (isKing) {
    svgEl(
      "path",
      {
        d: "M21 37 L23 25 L28.5 30 L32 23 L35.5 30 L41 25 L43 37 Z",
        fill: side === 0 ? "#d49a2a" : "#f7d06b",
        stroke: side === 0 ? "#7c5412" : "#6c4810",
        "stroke-width": 1.4,
        "stroke-linejoin": "round",
      },
      svg,
    );
  }
  return svg;
}

// Traditional Xiangqi characters: Red (side 0) vs Black (side 1)
const XIANGQI_LABELS = {
  0: { K: "帥", A: "仕", E: "相", R: "俥", H: "傌", C: "炮", P: "兵" },
  1: { K: "將", A: "士", E: "象", R: "車", H: "馬", C: "炮", P: "卒" },
};

export function xiangqiPieceEl(type, side) {
  const token = document.createElement("span");
  token.className = "xq-token " + (side === 0 ? "xq-red" : "xq-black");
  token.setAttribute("aria-hidden", "true");
  const inner = document.createElement("span");
  inner.className = "xq-token-inner";
  inner.textContent = XIANGQI_LABELS[side]?.[type] || type;
  token.append(inner);
  return token;
}

// Full Xiangqi grid overlay with Palace diagonals and Chu-Han River
export function xiangqiBoardSvg(flipped = false) {
  const svg = svgEl("svg", {
    viewBox: "0 0 90 100",
    class: "board-underlay xq-underlay",
    preserveAspectRatio: "none",
    "aria-hidden": "true",
  });
  const lineStyle = { stroke: "#5c3d22", "stroke-width": 0.45, opacity: 0.85 };
  // Outer border
  svgEl(
    "rect",
    {
      x: 5,
      y: 5,
      width: 80,
      height: 90,
      fill: "none",
      stroke: "#5c3d22",
      "stroke-width": 0.85,
    },
    svg,
  );
  // Horizontal ranks (10 rows: y = 5, 15, ..., 95)
  for (let r = 0; r < 10; r++) {
    svgEl(
      "line",
      { x1: 5, y1: 5 + r * 10, x2: 85, y2: 5 + r * 10, ...lineStyle },
      svg,
    );
  }
  // Vertical files (9 cols: x = 5, 15, ..., 85), split by the river for inner files
  for (let c = 0; c < 9; c++) {
    const x = 5 + c * 10;
    if (c === 0 || c === 8) {
      svgEl("line", { x1: x, y1: 5, x2: x, y2: 95, ...lineStyle }, svg);
    } else {
      svgEl("line", { x1: x, y1: 5, x2: x, y2: 45, ...lineStyle }, svg);
      svgEl("line", { x1: x, y1: 55, x2: x, y2: 95, ...lineStyle }, svg);
    }
  }
  // Palace diagonals (top cols 3-5 rows 0-2, bottom cols 3-5 rows 7-9)
  svgEl("line", { x1: 35, y1: 5, x2: 55, y2: 25, ...lineStyle }, svg);
  svgEl("line", { x1: 55, y1: 5, x2: 35, y2: 25, ...lineStyle }, svg);
  svgEl("line", { x1: 35, y1: 75, x2: 55, y2: 95, ...lineStyle }, svg);
  svgEl("line", { x1: 55, y1: 75, x2: 35, y2: 95, ...lineStyle }, svg);

  // River labels (swap sides when viewed from Black's perspective)
  const t1 = svgEl(
    "text",
    {
      x: 25,
      y: 51.8,
      "text-anchor": "middle",
      "font-size": 5.4,
      fill: "#6b4728",
      "font-family": "serif",
      opacity: 0.8,
    },
    svg,
  );
  t1.textContent = flipped ? "漢 界" : "楚 河";
  const t2 = svgEl(
    "text",
    {
      x: 65,
      y: 51.8,
      "text-anchor": "middle",
      "font-size": 5.4,
      fill: "#6b4728",
      "font-family": "serif",
      opacity: 0.8,
    },
    svg,
  );
  t2.textContent = flipped ? "楚 河" : "漢 界";
  return svg;
}

// Gomoku intersection grid + star points (hoshi)
export function gomokuBoardSvg(size = 11) {
  const max = size * 10;
  const svg = svgEl("svg", {
    viewBox: `0 0 ${max} ${max}`,
    class: "board-underlay gomoku-underlay",
    preserveAspectRatio: "none",
    "aria-hidden": "true",
  });
  const first = 5;
  const last = max - 5;
  for (let i = 0; i < size; i++) {
    const pos = 5 + i * 10;
    svgEl(
      "line",
      {
        x1: first,
        y1: pos,
        x2: last,
        y2: pos,
        stroke: "#5c4121",
        "stroke-width": 0.45,
        opacity: 0.78,
      },
      svg,
    );
    svgEl(
      "line",
      {
        x1: pos,
        y1: first,
        x2: pos,
        y2: last,
        stroke: "#5c4121",
        "stroke-width": 0.45,
        opacity: 0.78,
      },
      svg,
    );
  }
  const stars =
    size === 11
      ? [
          [2, 2],
          [2, 8],
          [5, 5],
          [8, 2],
          [8, 8],
        ]
      : [[Math.floor(size / 2), Math.floor(size / 2)]];
  for (const [r, c] of stars) {
    svgEl(
      "circle",
      { cx: 5 + c * 10, cy: 5 + r * 10, r: 1.25, fill: "#4a3318" },
      svg,
    );
  }
  return svg;
}

// Playing card suit vectors (viewBox 0 0 24 24)
const SUIT_PATHS = {
  spades:
    "M12 2C9 6.5 4 10.2 4 14.2c0 2.5 2 4.3 4.3 4.3 1.4 0 2.6-.7 3.2-1.7-.1 1.7-.8 3.2-2.2 4.2h5.4c-1.4-1-2.1-2.5-2.2-4.2.6 1 1.8 1.7 3.2 1.7 2.3 0 4.3-1.8 4.3-4.3C20 10.2 15 6.5 12 2z",
  hearts:
    "M12 21.2C10.8 20.1 3.5 14.3 3.5 8.8 3.5 5.6 5.9 3.5 8.6 3.5c1.6 0 3 .8 3.4 2.1.4-1.3 1.8-2.1 3.4-2.1 2.7 0 5.1 2.1 5.1 5.3 0 5.5-7.3 11.3-8.5 12.4z",
  diamonds: "M12 2 L20.5 12 L12 22 L3.5 12 Z",
  clubs:
    "M12 3.2a3.8 3.8 0 0 0-3.2 5.8A3.9 3.9 0 0 0 4 12.8a3.9 3.9 0 0 0 3.9 3.9c1.3 0 2.5-.6 3.2-1.6-.2 1.9-.9 3.8-2.2 4.9h6.2c-1.3-1.1-2-3-2.2-4.9.7 1 1.9 1.6 3.2 1.6a3.9 3.9 0 0 0 3.9-3.9 3.9 3.9 0 0 0-4.8-3.8A3.8 3.8 0 0 0 12 3.2z",
};

const SUIT_ALIAS = {
  s: "spades",
  h: "hearts",
  d: "diamonds",
  c: "clubs",
  spades: "spades",
  hearts: "hearts",
  diamonds: "diamonds",
  clubs: "clubs",
};

export function normalizeSuit(suit) {
  return SUIT_ALIAS[suit] || null;
}

export function isRedSuit(suit) {
  const s = normalizeSuit(suit);
  return s === "hearts" || s === "diamonds";
}

export function suitSvg(suit, cls = "suit-svg") {
  const key = normalizeSuit(suit);
  const svg = svgEl("svg", {
    viewBox: "0 0 24 24",
    class: cls,
    "aria-hidden": "true",
  });
  if (key && SUIT_PATHS[key]) {
    svgEl("path", { d: SUIT_PATHS[key], fill: "currentColor" }, svg);
  } else {
    // Classic geometric Joker emblem (three-point crown + star)
    svgEl(
      "path",
      {
        d: "M3 18 L5 8 L10 13 L12 5 L14 13 L19 8 L21 18 Z",
        fill: "currentColor",
      },
      svg,
    );
    svgEl("circle", { cx: 5, cy: 6, r: 1.5, fill: "currentColor" }, svg);
    svgEl("circle", { cx: 12, cy: 3.5, r: 1.7, fill: "currentColor" }, svg);
    svgEl("circle", { cx: 19, cy: 6, r: 1.5, fill: "currentColor" }, svg);
  }
  return svg;
}

export function formatRank(rank) {
  const map = { 1: "A", 11: "J", 12: "Q", 13: "K" };
  return String(map[rank] || rank);
}

export function buildPlayingCardContent(el, rankRaw, suitRaw, options = {}) {
  const suitKey = normalizeSuit(suitRaw);
  const isJoker = !suitKey;
  const rank = isJoker ? "JOKER" : formatRank(rankRaw);
  const isWild = Boolean(
    !isJoker && options.wildRank && rank === options.wildRank,
  );
  el.classList.add("playing-card");
  if (isJoker) {
    el.classList.add("is-joker");
  } else {
    el.classList.add(
      isRedSuit(suitKey) ? "suit-red" : "suit-black",
      "suit-" + suitKey,
    );
    if (isWild) el.classList.add("is-wild");
  }

  const top = document.createElement("span");
  top.className = "card-corner card-corner-top";
  const topRank = document.createElement("span");
  topRank.className = "card-rank";
  topRank.textContent = isJoker ? "JK" : rank;
  top.append(topRank, suitSvg(suitKey, "card-mini-suit"));

  const center = document.createElement("span");
  center.className = "card-center";
  center.append(suitSvg(suitKey, "card-center-suit"));
  if (isJoker) {
    const lbl = document.createElement("span");
    lbl.className = "card-joker-label";
    lbl.textContent = "JOKER";
    center.append(lbl);
  } else if (isWild) {
    const wild = document.createElement("span");
    wild.className = "card-wild-badge";
    wild.textContent = "WILD";
    center.append(wild);
  }

  const bot = document.createElement("span");
  bot.className = "card-corner card-corner-bot";
  const botRank = document.createElement("span");
  botRank.className = "card-rank";
  botRank.textContent = isJoker ? "JK" : rank;
  bot.append(botRank, suitSvg(suitKey, "card-mini-suit"));

  el.replaceChildren(top, center, bot);
}

export function buildCardBack(el, label = "") {
  el.classList.add("playing-card", "card-back");
  const svg = svgEl("svg", {
    viewBox: "0 0 60 88",
    class: "card-back-svg",
    "aria-hidden": "true",
  });
  svgEl(
    "rect",
    {
      x: 4,
      y: 4,
      width: 52,
      height: 80,
      rx: 5,
      fill: "none",
      stroke: "#7fe4cb",
      "stroke-width": 1.4,
      opacity: 0.7,
    },
    svg,
  );
  svgEl(
    "rect",
    {
      x: 8,
      y: 8,
      width: 44,
      height: 72,
      rx: 3,
      fill: "none",
      stroke: "#7fe4cb",
      "stroke-width": 0.9,
      opacity: 0.45,
    },
    svg,
  );
  svgEl(
    "path",
    {
      d: "M30 16 L46 44 L30 72 L14 44 Z",
      fill: "rgba(127,228,203,0.14)",
      stroke: "#7fe4cb",
      "stroke-width": 1.2,
    },
    svg,
  );
  svgEl(
    "path",
    {
      d: "M30 26 L40 44 L30 62 L20 44 Z",
      fill: "none",
      stroke: "#d6f7ee",
      "stroke-width": 1,
      opacity: 0.75,
    },
    svg,
  );
  svgEl(
    "circle",
    { cx: 30, cy: 44, r: 4, fill: "#7fe4cb", opacity: 0.85 },
    svg,
  );
  el.replaceChildren(svg);
  if (label) {
    const tag = document.createElement("span");
    tag.className = "card-back-count";
    tag.textContent = label;
    el.append(tag);
  }
}

// Bespoke 36x36 SVG game icons for catalog and active table cards
export function gameIconSvg(gameId, category = "board") {
  const svg = svgEl("svg", {
    viewBox: "0 0 36 36",
    class: "game-icon-svg",
    "aria-hidden": "true",
  });

  if (gameId === "chess") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#283947" },
      svg,
    );
    svgEl(
      "rect",
      {
        x: 3,
        y: 3,
        width: 15,
        height: 15,
        rx: 2,
        fill: "#d8cbb8",
        opacity: 0.25,
      },
      svg,
    );
    svgEl(
      "rect",
      {
        x: 18,
        y: 18,
        width: 15,
        height: 15,
        rx: 2,
        fill: "#d8cbb8",
        opacity: 0.25,
      },
      svg,
    );
    svgEl(
      "path",
      {
        d: "M12 28h12v-2.5H12V28zm2-3.5h8l-1-9.5c2-1.5 2-4.5-1-6.5l-1.5-2-2.5 2-3.5 3.5 1.5 2 2.5-1c-.5 2.5-2.5 4.5-2.5 11.5z",
        fill: "#f6efe2",
        stroke: "#18222b",
        "stroke-width": 1.1,
        "stroke-linejoin": "round",
      },
      svg,
    );
  } else if (gameId === "connect4") {
    svgEl(
      "rect",
      { x: 3, y: 5, width: 30, height: 26, rx: 5, fill: "#2558a8" },
      svg,
    );
    const discs = [
      [10, 12, "#0d1a2d"],
      [18, 12, "#0d1a2d"],
      [26, 12, "#e84b4b"],
      [10, 19, "#f5be3b"],
      [18, 19, "#e84b4b"],
      [26, 19, "#f5be3b"],
      [10, 26, "#f5be3b"],
      [18, 26, "#f5be3b"],
      [26, 26, "#e84b4b"],
    ];
    for (const [cx, cy, fill] of discs) {
      svgEl("circle", { cx, cy, r: 2.8, fill }, svg);
    }
  } else if (gameId === "reversi") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#1f6848" },
      svg,
    );
    svgEl(
      "line",
      { x1: 18, y1: 3, x2: 18, y2: 33, stroke: "#12422d", "stroke-width": 1.2 },
      svg,
    );
    svgEl(
      "line",
      { x1: 3, y1: 18, x2: 33, y2: 18, stroke: "#12422d", "stroke-width": 1.2 },
      svg,
    );
    svgEl("circle", { cx: 11, cy: 11, r: 4.5, fill: "#f5f3ec" }, svg);
    svgEl("circle", { cx: 25, cy: 25, r: 4.5, fill: "#f5f3ec" }, svg);
    svgEl("circle", { cx: 25, cy: 11, r: 4.5, fill: "#141a21" }, svg);
    svgEl("circle", { cx: 11, cy: 25, r: 4.5, fill: "#141a21" }, svg);
  } else if (gameId === "checkers") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#4f3626" },
      svg,
    );
    svgEl(
      "path",
      {
        d: "M9 3 H18 V18 H3 V9 A6 6 0 0 1 9 3 Z",
        fill: "#cbb08c",
        opacity: 0.72,
      },
      svg,
    );
    svgEl(
      "path",
      {
        d: "M18 18 H33 V27 A6 6 0 0 1 27 33 H18 Z",
        fill: "#cbb08c",
        opacity: 0.72,
      },
      svg,
    );
    svgEl(
      "circle",
      {
        cx: 25,
        cy: 11,
        r: 5.2,
        fill: "#c8483e",
        stroke: "#7a211b",
        "stroke-width": 1.2,
      },
      svg,
    );
    svgEl(
      "circle",
      {
        cx: 11,
        cy: 25,
        r: 5.2,
        fill: "#f2e7d3",
        stroke: "#a89678",
        "stroke-width": 1.2,
      },
      svg,
    );
  } else if (gameId === "chinesechess") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#cfa874" },
      svg,
    );
    svgEl(
      "circle",
      {
        cx: 18,
        cy: 18,
        r: 11.5,
        fill: "#f5e7cc",
        stroke: "#b52d26",
        "stroke-width": 1.6,
      },
      svg,
    );
    const txt = svgEl(
      "text",
      {
        x: 18,
        y: 22.5,
        "text-anchor": "middle",
        "font-size": 13,
        fill: "#b52d26",
        "font-family": "serif",
        "font-weight": "bold",
      },
      svg,
    );
    txt.textContent = "帥";
  } else if (gameId === "gomoku") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#c99f62" },
      svg,
    );
    for (const p of [10, 18, 26]) {
      svgEl(
        "line",
        { x1: 6, y1: p, x2: 30, y2: p, stroke: "#694c24", "stroke-width": 0.9 },
        svg,
      );
      svgEl(
        "line",
        { x1: p, y1: 6, x2: p, y2: 30, stroke: "#694c24", "stroke-width": 0.9 },
        svg,
      );
    }
    svgEl("circle", { cx: 10, cy: 10, r: 3.4, fill: "#181d24" }, svg);
    svgEl("circle", { cx: 18, cy: 18, r: 3.4, fill: "#181d24" }, svg);
    svgEl("circle", { cx: 26, cy: 26, r: 3.4, fill: "#181d24" }, svg);
    svgEl("circle", { cx: 26, cy: 10, r: 3.4, fill: "#f7f4ec" }, svg);
    svgEl("circle", { cx: 10, cy: 26, r: 3.4, fill: "#f7f4ec" }, svg);
  } else if (gameId === "tictactoe") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#1e303e" },
      svg,
    );
    svgEl(
      "line",
      { x1: 18, y1: 6, x2: 18, y2: 30, stroke: "#4c687c", "stroke-width": 1.4 },
      svg,
    );
    svgEl(
      "line",
      { x1: 6, y1: 18, x2: 30, y2: 18, stroke: "#4c687c", "stroke-width": 1.4 },
      svg,
    );
    svgEl(
      "path",
      {
        d: "M8.5 8.5 L14.5 14.5 M14.5 8.5 L8.5 14.5",
        stroke: "#f27c54",
        "stroke-width": 2.4,
        "stroke-linecap": "round",
      },
      svg,
    );
    svgEl(
      "circle",
      {
        cx: 24.5,
        cy: 24.5,
        r: 3.5,
        fill: "none",
        stroke: "#5ce0b8",
        "stroke-width": 2.4,
      },
      svg,
    );
  } else if (gameId === "eights") {
    svgEl(
      "rect",
      {
        x: 5,
        y: 6,
        width: 17,
        height: 24,
        rx: 3,
        fill: "#2a4757",
        stroke: "#7fe4cb",
        "stroke-width": 1,
        transform: "rotate(-10 13 18)",
      },
      svg,
    );
    svgEl(
      "rect",
      {
        x: 13,
        y: 5,
        width: 17,
        height: 24,
        rx: 3,
        fill: "#faf4e6",
        stroke: "#c9bea6",
        "stroke-width": 1,
        transform: "rotate(7 21 17)",
      },
      svg,
    );
    const txt = svgEl(
      "text",
      {
        x: 21.5,
        y: 21.5,
        "text-anchor": "middle",
        "font-size": 13,
        fill: "#b8243e",
        "font-weight": "700",
        "font-family": "system-ui, sans-serif",
      },
      svg,
    );
    txt.textContent = "8";
  } else if (gameId === "uno") {
    svgEl(
      "rect",
      {
        x: 3,
        y: 6,
        width: 17,
        height: 24,
        rx: 3.2,
        fill: "#2563eb",
        stroke: "#ffffff",
        "stroke-width": 1.1,
        transform: "rotate(-13 11 18)",
      },
      svg,
    );
    svgEl(
      "rect",
      {
        x: 10,
        y: 5,
        width: 17,
        height: 24,
        rx: 3.2,
        fill: "#16a34a",
        stroke: "#ffffff",
        "stroke-width": 1.1,
        transform: "rotate(-2 18 17)",
      },
      svg,
    );
    svgEl(
      "rect",
      {
        x: 15,
        y: 6,
        width: 17,
        height: 24,
        rx: 3.2,
        fill: "#d72638",
        stroke: "#ffffff",
        "stroke-width": 1.1,
        transform: "rotate(11 23 18)",
      },
      svg,
    );
    svgEl(
      "ellipse",
      {
        cx: 23.5,
        cy: 18,
        rx: 6.2,
        ry: 9,
        fill: "#ffffff",
        transform: "rotate(34 23.5 18)",
      },
      svg,
    );
    const txt = svgEl(
      "text",
      {
        x: 23.5,
        y: 21,
        "text-anchor": "middle",
        "font-size": 8.5,
        fill: "#181c24",
        "font-weight": "900",
        "font-family": "system-ui, sans-serif",
        transform: "rotate(11 23.5 18)",
      },
      svg,
    );
    txt.textContent = "UNO";
  } else if (gameId === "oldmaid" || category === "cards") {
    svgEl(
      "rect",
      {
        x: 6,
        y: 5,
        width: 22,
        height: 26,
        rx: 4,
        fill: "#faf4e6",
        stroke: "#c9bea6",
        "stroke-width": 1,
      },
      svg,
    );
    svgEl(
      "path",
      {
        d: "M11 23 L12.5 14 L16 18 L17 12 L18 18 L21.5 14 L23 23 Z",
        fill: "#c23b56",
      },
      svg,
    );
  } else if (category === "drawing") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#1f3241" },
      svg,
    );
    svgEl(
      "path",
      {
        d: "M10 26 L13 19 L23 9 L27 13 L17 23 Z",
        fill: "#f2a754",
        stroke: "#faf4e6",
        "stroke-width": 1.1,
        "stroke-linejoin": "round",
      },
      svg,
    );
  } else if (category === "tabletop") {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#1d353e" },
      svg,
    );
    svgEl(
      "polygon",
      {
        points: "18,6 28,12 28,24 18,30 8,24 8,12",
        fill: "none",
        stroke: "#7fe4cb",
        "stroke-width": 2,
      },
      svg,
    );
    svgEl("circle", { cx: 18, cy: 18, r: 3, fill: "#7fe4cb" }, svg);
  } else {
    svgEl(
      "rect",
      { x: 3, y: 3, width: 30, height: 30, rx: 6, fill: "#223644" },
      svg,
    );
    svgEl(
      "circle",
      {
        cx: 18,
        cy: 18,
        r: 8,
        fill: "none",
        stroke: "#7fe4cb",
        "stroke-width": 2.2,
      },
      svg,
    );
  }
  return svg;
}

export function unoColorGlyphSvg(color, cls = "uno-glyph-svg") {
  const svg = svgEl("svg", {
    viewBox: "0 0 16 16",
    class: cls,
    "aria-hidden": "true",
  });
  if (color === "red") {
    svgEl("circle", { cx: 8, cy: 8, r: 5.5, fill: "currentColor" }, svg);
  } else if (color === "yellow") {
    svgEl("polygon", { points: "8,2 14,13 2,13", fill: "currentColor" }, svg);
  } else if (color === "green") {
    svgEl(
      "polygon",
      { points: "8,1.5 14.5,8 8,14.5 1.5,8", fill: "currentColor" },
      svg,
    );
  } else if (color === "blue") {
    svgEl(
      "rect",
      { x: 2.5, y: 2.5, width: 11, height: 11, rx: 1.5, fill: "currentColor" },
      svg,
    );
  } else {
    svgEl(
      "path",
      { d: "M8 1.5 A6.5 6.5 0 0 1 14.5 8 L8 8 Z", fill: "#e03131" },
      svg,
    );
    svgEl(
      "path",
      { d: "M14.5 8 A6.5 6.5 0 0 1 8 14.5 L8 8 Z", fill: "#2563eb" },
      svg,
    );
    svgEl(
      "path",
      { d: "M8 14.5 A6.5 6.5 0 0 1 1.5 8 L8 8 Z", fill: "#16a34a" },
      svg,
    );
    svgEl(
      "path",
      { d: "M1.5 8 A6.5 6.5 0 0 1 8 1.5 L8 8 Z", fill: "#eab308" },
      svg,
    );
  }
  return svg;
}

export function unoDirectionSvg(direction, cls = "uno-dir-svg") {
  const svg = svgEl("svg", {
    viewBox: "0 0 24 24",
    class: cls + (direction === -1 ? " is-ccw" : " is-cw"),
    "aria-hidden": "true",
  });
  svgEl(
    "path",
    {
      d: "M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 2.1,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    },
    svg,
  );
  return svg;
}

function unoActionSvg(value, cls = "uno-center-svg") {
  const svg = svgEl("svg", {
    viewBox: "0 0 36 36",
    class: cls,
    "aria-hidden": "true",
  });
  if (value === "skip") {
    svgEl(
      "circle",
      {
        cx: 18,
        cy: 18,
        r: 11.5,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 3.8,
      },
      svg,
    );
    svgEl(
      "line",
      {
        x1: 9.8,
        y1: 26.2,
        x2: 26.2,
        y2: 9.8,
        stroke: "currentColor",
        "stroke-width": 3.8,
        "stroke-linecap": "round",
      },
      svg,
    );
  } else if (value === "reverse") {
    svgEl(
      "path",
      {
        d: "M8 14h15l-4-4M28 22H13l4 4",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 3.5,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      },
      svg,
    );
  } else if (value === "draw2") {
    svgEl(
      "rect",
      {
        x: 6,
        y: 10,
        width: 15,
        height: 20,
        rx: 2.5,
        fill: "currentColor",
        opacity: 0.45,
        stroke: "#ffffff",
        "stroke-width": 1.2,
      },
      svg,
    );
    svgEl(
      "rect",
      {
        x: 14,
        y: 6,
        width: 15,
        height: 20,
        rx: 2.5,
        fill: "currentColor",
        stroke: "#ffffff",
        "stroke-width": 1.4,
      },
      svg,
    );
    const t = svgEl(
      "text",
      {
        x: 21.5,
        y: 19.5,
        "text-anchor": "middle",
        "font-size": 11,
        fill: "#ffffff",
        "font-weight": "900",
        "font-family": "system-ui, sans-serif",
      },
      svg,
    );
    t.textContent = "+2";
  } else if (value === "wild") {
    svgEl(
      "path",
      { d: "M18 4 A14 14 0 0 1 32 18 L18 18 Z", fill: "#d72638" },
      svg,
    );
    svgEl(
      "path",
      { d: "M32 18 A14 14 0 0 1 18 32 L18 18 Z", fill: "#2563eb" },
      svg,
    );
    svgEl(
      "path",
      { d: "M18 32 A14 14 0 0 1 4 18 L18 18 Z", fill: "#16a34a" },
      svg,
    );
    svgEl(
      "path",
      { d: "M4 18 A14 14 0 0 1 18 4 L18 18 Z", fill: "#eab308" },
      svg,
    );
    svgEl(
      "circle",
      {
        cx: 18,
        cy: 18,
        r: 14,
        fill: "none",
        stroke: "#181c24",
        "stroke-width": 1.5,
      },
      svg,
    );
  } else if (value === "wild4") {
    const cards = [
      [5, 11, "#2563eb", -10],
      [10, 8, "#16a34a", -3],
      [15, 7, "#eab308", 4],
      [19, 10, "#d72638", 12],
    ];
    for (const [x, y, fill, deg] of cards) {
      svgEl(
        "rect",
        {
          x,
          y,
          width: 11,
          height: 16,
          rx: 2,
          fill,
          stroke: "#ffffff",
          "stroke-width": 1.1,
          transform: `rotate(${deg} ${x + 5.5} ${y + 8})`,
        },
        svg,
      );
    }
    svgEl(
      "rect",
      {
        x: 6,
        y: 20,
        width: 24,
        height: 12,
        rx: 6,
        fill: "#181c24",
        stroke: "#ffffff",
        "stroke-width": 1.2,
      },
      svg,
    );
    const t = svgEl(
      "text",
      {
        x: 18,
        y: 29.3,
        "text-anchor": "middle",
        "font-size": 9.8,
        fill: "#ffffff",
        "font-weight": "900",
        "font-family": "system-ui, sans-serif",
      },
      svg,
    );
    t.textContent = "+4";
  }
  return svg;
}

export function unoCornerText(value) {
  if (value === "skip") return "S";
  if (value === "reverse") return "R";
  if (value === "draw2") return "+2";
  if (value === "wild") return "W";
  if (value === "wild4") return "+4";
  return String(value);
}

export function buildUnoCardContent(el, color, value) {
  const safeColor = ["red", "yellow", "green", "blue", "wild"].includes(color)
    ? color
    : "wild";
  el.classList.add("uno-card", "uno-" + safeColor);

  const cornerLabel = unoCornerText(value);
  const top = document.createElement("span");
  top.className = "uno-corner uno-corner-top";
  const topTxt = document.createElement("span");
  topTxt.className = "uno-corner-text";
  topTxt.textContent = cornerLabel;
  top.append(topTxt, unoColorGlyphSvg(safeColor, "uno-mini-glyph"));

  const oval = document.createElement("span");
  oval.className = "uno-oval";
  const center = document.createElement("span");
  center.className = "uno-center";
  if (/^[0-9]$/.test(String(value))) {
    const num = document.createElement("span");
    num.className = "uno-num";
    num.textContent = String(value);
    center.append(num);
  } else {
    center.append(unoActionSvg(value, "uno-center-svg"));
  }
  oval.append(center);

  const bot = document.createElement("span");
  bot.className = "uno-corner uno-corner-bot";
  const botTxt = document.createElement("span");
  botTxt.className = "uno-corner-text";
  botTxt.textContent = cornerLabel;
  bot.append(botTxt, unoColorGlyphSvg(safeColor, "uno-mini-glyph"));

  el.replaceChildren(oval, top, bot);
}

export function buildUnoCardBack(el, label = "") {
  el.classList.add("uno-card", "uno-back");
  const svg = svgEl("svg", {
    viewBox: "0 0 60 88",
    class: "uno-back-svg",
    "aria-hidden": "true",
  });
  svgEl(
    "rect",
    {
      x: 4,
      y: 4,
      width: 52,
      height: 80,
      rx: 6,
      fill: "#181c24",
      stroke: "#e5e9ef",
      "stroke-width": 1.6,
    },
    svg,
  );
  svgEl(
    "ellipse",
    {
      cx: 30,
      cy: 44,
      rx: 18,
      ry: 29,
      fill: "#d72638",
      stroke: "#f5c43a",
      "stroke-width": 2,
      transform: "rotate(26 30 44)",
    },
    svg,
  );
  const txt = svgEl(
    "text",
    {
      x: 30,
      y: 49,
      "text-anchor": "middle",
      "font-size": 15,
      fill: "#f8d45a",
      stroke: "#181c24",
      "stroke-width": 0.9,
      "font-weight": "900",
      "font-family": "system-ui, sans-serif",
      transform: "rotate(-16 30 44)",
    },
    svg,
  );
  txt.textContent = "UNO";
  el.replaceChildren(svg);
  if (label) {
    const tag = document.createElement("span");
    tag.className = "card-back-count";
    tag.textContent = label;
    el.append(tag);
  }
}
