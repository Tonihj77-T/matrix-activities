// HTTPS adapter for GameNest deployments with the room API.
const { randomBytes } = require("node:crypto");
const { readBoundedJson } = require("./bounded-read");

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

function normalizeUrl(raw, allowHttp = false) {
  const parsed = new URL(raw);
  const okProto =
    parsed.protocol === "https:" || (allowHttp && parsed.protocol === "http:");
  if (!okProto || parsed.username || parsed.password)
    throw Error("GameNest provider requires clean https:// URL");
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function createGameNestProvider(config, request = fetch) {
  const baseUrl = normalizeUrl(config.url);
  const apiBase = config.upstream
    ? normalizeUrl(config.upstream, true)
    : baseUrl;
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

  async function control(id, path, body) {
    const res = await request(
      apiBase + "/api/rooms/" + encodeURIComponent(id) + path,
      {
        method: body ? "POST" : "DELETE",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!res.ok && res.status !== 404) {
      await res.body?.cancel?.().catch(() => null);
      throw Error("GameNest access update failed");
    }
    await res.body?.cancel?.().catch(() => null);
    return { ok: true };
  }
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
      const res = await request(apiBase + "/api/games", {
        headers: authHeaders(),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        await res.body?.cancel?.().catch(() => null);
        throw Error("GameNest catalog unavailable");
      }
      const payload = await readBoundedJson(res);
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
      const res = await request(apiBase + "/api/rooms", {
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
      if (!res.ok) {
        await res.body?.cancel?.().catch(() => null);
        throw Error("GameNest room creation failed");
      }
      const data = await readBoundedJson(res);
      const code = data?.roomId ?? data?.code ?? data?.id;
      if (
        !(typeof code === "string" || Number.isSafeInteger(code)) ||
        !String(code).trim() ||
        data.private !== true ||
        data.seatProtocol !== 2 ||
        data.matrixSeats !== true ||
        data.isPrivate === false
      )
        throw Error("Invalid GameNest room response");
      return {
        externalId: String(code),
        meta: {
          remoteGame,
          seatProtocol: 2,
          matrixSeats: data.matrixSeats === true,
        },
      };
    },
    async issueLaunch({ externalId, gameId, userId, displayName, meta }) {
      const remoteGame = meta?.remoteGame || remoteIdMap.get(gameId) || gameId;
      if (meta?.seatProtocol === 2) {
        const launchBody = { user: userId };
        if (typeof displayName === "string" && displayName.trim()) {
          launchBody.displayName = displayName.trim().slice(0, 40);
        }
        const res = await request(
          apiBase + "/api/rooms/" + encodeURIComponent(externalId) + "/launch",
          {
            method: "POST",
            headers: { ...authHeaders(), "Content-Type": "application/json" },
            body: JSON.stringify(launchBody),
            redirect: "error",
            signal: AbortSignal.timeout(5000),
          },
        );
        if (!res.ok) {
          await res.body?.cancel?.().catch(() => null);
          throw Error("GameNest seat unavailable");
        }
        const { ticket, expiresAt } = await readBoundedJson(res);
        if (
          !Number.isSafeInteger(expiresAt) ||
          expiresAt <= Date.now() ||
          typeof ticket !== "string" ||
          ticket.length < 32
        )
          throw Error("Invalid GameNest ticket");
        const url = new URL(baseUrl + "/game.html");
        url.hash = new URLSearchParams({
          game: remoteGame,
          room: externalId,
          matrixTicket: ticket,
        }).toString();
        return { url: url.href, embeddable, expiresAt };
      }
      throw Error("GameNest seat protocol upgrade required");
    },
    renewParticipants({ externalId, users }) {
      return control(externalId, "/renew", { users });
    },
    revokeParticipant({ externalId, userId }) {
      return control(externalId, "/kick", { user: userId });
    },
    closeSession({ externalId }) {
      return control(externalId, "", null);
    },
    async reconcile({ externalId }) {
      return { alive: Boolean(externalId) };
    },
  };
}

module.exports = createGameNestProvider;
