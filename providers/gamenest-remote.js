// HTTPS adapter for GameNest deployments with the room API.
const { randomBytes } = require("node:crypto");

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

  function toEntry(g, discovered = false) {
    const raw = g.remoteId || g.slug || g.id || g.name;
    if (typeof raw !== "string" || !raw.trim())
      throw Error("Missing GameNest game id");
    const prefixed = prefix && g.id?.startsWith(prefix + "-");
    const gameId =
      (!discovered || prefixed) && g.id && /^[a-z][a-z0-9-]{0,47}$/.test(g.id)
        ? g.id
        : sanitizeId(g.id || raw, prefix);
    if (!gameId) throw Error("Invalid GameNest game id");
    const label = g.title?.en || g.name || g.remoteId || gameId;
    return {
      id: gameId,
      remoteId:
        g.remoteId ||
        g.slug ||
        (prefixed ? g.id.slice(prefix.length + 1) : raw),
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

  let entries = (config.games ?? []).map((g) => toEntry(g));
  let remoteIdMap = new Map(entries.map((e) => [e.id, e.remoteId]));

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
      if (!res.ok) throw Error("GameNest catalog unavailable");
      const payload = await res.json();
      const list = Array.isArray(payload) ? payload : payload?.games;
      if (!Array.isArray(list) || !list.length)
        throw Error("Invalid GameNest catalog");
      return list.map((g) => toEntry(g, true));
    },
    acceptCatalog(games) {
      entries = games;
      remoteIdMap = new Map(entries.map((e) => [e.id, e.remoteId]));
    },
    async health() {
      const games = await this.discoverGames().catch(() => []);
      return { ready: games.length > 0, version };
    },
    async createSession({ gameId, hostUser }) {
      const remoteGame = remoteIdMap.get(gameId) || gameId;
      const requestedCode = "mx-" + randomBytes(16).toString("base64url");
      const res = await request(baseUrl + "/api/rooms", {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          game: remoteGame,
          private: true,
          roomCode: requestedCode,
          host: hostUser,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw Error("GameNest room creation failed");
      const data = await res.json();
      const code = data?.roomId ?? data?.code ?? data?.id;
      if (
        !(typeof code === "string" || Number.isSafeInteger(code)) ||
        !String(code).trim() ||
        data.private === false ||
        data.isPrivate === false
      )
        throw Error("Invalid GameNest room response");
      return {
        externalId: String(code),
        meta: {
          remoteGame,
          password: data.password || null,
          matrixSeats: data.matrixSeats === true,
        },
      };
    },
    async issueLaunch({ externalId, gameId, userId, displayName, meta }) {
      const remoteGame = meta?.remoteGame || remoteIdMap.get(gameId) || gameId;
      if (meta?.matrixSeats) {
        const res = await request(
          baseUrl + "/api/rooms/" + encodeURIComponent(externalId) + "/launch",
          {
            method: "POST",
            headers: { ...authHeaders(), "Content-Type": "application/json" },
            body: JSON.stringify({ user: userId }),
            redirect: "error",
            signal: AbortSignal.timeout(5000),
          },
        );
        if (!res.ok) throw Error("GameNest seat unavailable");
        const { ticket } = await res.json();
        if (typeof ticket !== "string" || ticket.length < 32)
          throw Error("Invalid GameNest ticket");
        const url = new URL(baseUrl + "/game.html");
        url.hash = new URLSearchParams({
          game: remoteGame,
          room: externalId,
          matrixTicket: ticket,
        }).toString();
        return { url: url.href, embeddable };
      }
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
