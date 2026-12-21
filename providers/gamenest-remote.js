// Full GameNest remote provider adapter.
// Connects to a dedicated GameNest HTTPS instance so all games hosted on it
// are exposed through Matrix Activities without copying individual rule modules.
const { randomBytes } = require("node:crypto");

const DEFAULT_GAMES = [
  {
    id: "gn-chess",
    remoteId: "chess",
    title: { de: "GameNest: Schach", en: "GameNest: Chess" },
    min: 2,
    max: 2,
    category: "board",
    duration: "20 min",
  },
  {
    id: "gn-reversi",
    remoteId: "reversi",
    title: { de: "GameNest: Reversi", en: "GameNest: Reversi" },
    min: 2,
    max: 2,
    category: "board",
    duration: "15 min",
  },
  {
    id: "gn-connect4",
    remoteId: "connect4",
    title: { de: "GameNest: Vier gewinnt", en: "GameNest: Connect Four" },
    min: 2,
    max: 2,
    category: "board",
    duration: "10 min",
  },
  {
    id: "gn-checkers",
    remoteId: "checkers",
    title: { de: "GameNest: Dame", en: "GameNest: Checkers" },
    min: 2,
    max: 2,
    category: "board",
    duration: "15 min",
  },
  {
    id: "gn-gomoku",
    remoteId: "gomoku",
    title: { de: "GameNest: Gomoku", en: "GameNest: Gomoku" },
    min: 2,
    max: 2,
    category: "board",
    duration: "15 min",
  },
  {
    id: "gn-oldmaid",
    remoteId: "oldmaid",
    title: { de: "GameNest: Old Maid", en: "GameNest: Old Maid" },
    min: 2,
    max: 6,
    category: "cards",
    duration: "10 min",
  },
  {
    id: "gn-go",
    remoteId: "go",
    title: { de: "GameNest: Go", en: "GameNest: Go" },
    min: 2,
    max: 2,
    category: "board",
    duration: "30 min",
  },
  {
    id: "gn-ludo",
    remoteId: "ludo",
    title: { de: "GameNest: Mensch ärgere dich nicht", en: "GameNest: Ludo" },
    min: 2,
    max: 4,
    category: "board",
    duration: "20 min",
  },
];

function sanitizeId(raw, prefix) {
  const clean = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  if (!clean) return null;
  const full = prefix ? prefix + "-" + clean : clean;
  return /^[a-z][a-z0-9-]{0,47}$/.test(full) ? full : null;
}

function normalizeUrl(raw) {
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    throw Error("GameNest provider requires clean https:// URL");
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function createGameNestProvider(config, request = fetch) {
  const baseUrl = normalizeUrl(config.url);
  const origin = new URL(baseUrl).origin;
  const id = config.id || "gamenest-remote";
  const prefix = config.prefix ?? "gn";
  const embeddable = config.embeddable !== false;
  const token = config.token || "";
  const version = config.version || "remote-1";

  function toEntry(g) {
    const gameId =
      g.id && /^[a-z][a-z0-9-]{0,47}$/.test(g.id)
        ? g.id
        : sanitizeId(g.remoteId || g.slug || g.name, prefix);
    if (!gameId) return null;
    const label = g.title?.en || g.name || g.remoteId || gameId;
    return {
      id: gameId,
      remoteId: g.remoteId || g.slug || gameId.replace(/^gn-/, ""),
      title: {
        de: g.title?.de || "GameNest: " + label,
        en: g.title?.en || "GameNest: " + label,
      },
      min: Number.isInteger(g.min) ? g.min : 2,
      max: Number.isInteger(g.max) ? g.max : 6,
      renderer: "external",
      category: ["board", "cards", "party", "tabletop"].includes(g.category)
        ? g.category
        : "board",
      license: g.license || "Apache-2.0",
      duration: g.duration || null,
      embeddable,
      lateJoin: true,
    };
  }

  let entries = (
    Array.isArray(config.games) && config.games.length
      ? config.games
      : DEFAULT_GAMES
  )
    .map(toEntry)
    .filter(Boolean);

  const remoteIdMap = new Map(entries.map((e) => [e.id, e.remoteId]));

  function authHeaders() {
    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    return headers;
  }

  return {
    apiVersion: 1,
    id,
    version,
    kind: "remote",
    capabilities: {
      privateSession: true,
      reconnect: true,
      leaveWithoutAbort: true,
      spectators: true,
      embeddable,
      lateJoin: true,
    },
    frameOrigins: () => (embeddable ? [origin] : []),
    listGames: () => entries,
    async discoverGames() {
      const res = await request(baseUrl + "/api/games", {
        headers: authHeaders(),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return entries;
      const payload = await res.json();
      const list = Array.isArray(payload) ? payload : payload?.games;
      if (!Array.isArray(list) || !list.length) return entries;
      const discovered = list.map(toEntry).filter(Boolean);
      if (discovered.length) {
        entries = discovered;
        remoteIdMap.clear();
        for (const e of entries) remoteIdMap.set(e.id, e.remoteId);
      }
      return entries;
    },
    async health() {
      const res = await request(baseUrl + "/health", {
        headers: authHeaders(),
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      }).catch(() =>
        request(baseUrl + "/", {
          redirect: "error",
          signal: AbortSignal.timeout(4000),
        }),
      );
      return { ready: Boolean(res?.ok), version };
    },
    async createSession({ gameId, hostUser }) {
      const remoteGame = remoteIdMap.get(gameId) || gameId;
      const fallbackSlug = "mx-" + randomBytes(16).toString("base64url");
      try {
        const res = await request(baseUrl + "/api/rooms", {
          method: "POST",
          headers: { ...authHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({
            game: remoteGame,
            private: true,
            roomCode: fallbackSlug,
            host: hostUser,
          }),
          redirect: "error",
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          const externalId = String(
            data.roomId || data.code || data.id || fallbackSlug,
          );
          return {
            externalId,
            meta: { remoteGame, password: data.password || null },
          };
        }
      } catch {
        // Fall back to deterministic private slug if server uses URL-created rooms.
      }
      return { externalId: fallbackSlug, meta: { remoteGame } };
    },
    async issueLaunch({ externalId, gameId, userId, displayName, meta }) {
      const remoteGame = meta?.remoteGame || remoteIdMap.get(gameId) || gameId;
      const url = new URL(baseUrl + "/");
      url.searchParams.set("game", remoteGame);
      url.searchParams.set("room", externalId);
      url.searchParams.set(
        "player",
        (displayName || userId.split(":")[0].slice(1)).slice(0, 32),
      );
      if (meta?.password) url.searchParams.set("pass", meta.password);
      return { url: url.href, embeddable };
    },
    async revokeParticipant({ externalId, userId }) {
      if (token) {
        await request(
          baseUrl + "/api/rooms/" + encodeURIComponent(externalId) + "/kick",
          {
            method: "POST",
            headers: { ...authHeaders(), "Content-Type": "application/json" },
            body: JSON.stringify({ user: userId }),
            redirect: "error",
            signal: AbortSignal.timeout(4000),
          },
        ).catch(() => null);
      }
      return { ok: true };
    },
    async closeSession({ externalId }) {
      if (token) {
        await request(
          baseUrl + "/api/rooms/" + encodeURIComponent(externalId),
          {
            method: "DELETE",
            headers: authHeaders(),
            redirect: "error",
            signal: AbortSignal.timeout(4000),
          },
        ).catch(() => null);
      }
      return { ok: true };
    },
    async reconcile({ externalId }) {
      return { alive: Boolean(externalId) };
    },
  };
}

module.exports = createGameNestProvider;
