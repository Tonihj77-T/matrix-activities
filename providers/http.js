// Generic Open HTTP Remote Provider Protocol adapter.
// Enables plugging any external game platform or bridge into Matrix Activities
// via a minimal JSON REST API without modifying gateway code.

const { readBoundedJson } = require("./bounded-read");

function normalizeUrl(raw) {
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    throw Error("HTTP provider requires clean https:// URL");
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function createHttpProvider(config, request = fetch) {
  const baseUrl = normalizeUrl(config.url);
  const origin = new URL(baseUrl).origin;
  const id = config.id;
  if (!id || !/^[a-z][a-z0-9-]{0,47}$/.test(id))
    throw Error("HTTP provider requires valid id");
  const token = config.token || "";
  const version = config.version || "http-1";
  const embeddable = config.embeddable !== false;
  const allowedOrigins = new Set([origin]);
  if (Array.isArray(config.frameOrigins)) {
    for (const o of config.frameOrigins) {
      const parsed = new URL(o);
      if (parsed.origin !== o || parsed.protocol !== "https:")
        throw Error("Invalid HTTP provider frameOrigin: " + o);
      allowedOrigins.add(o);
    }
  }

  const entries = (
    Array.isArray(config.games) && config.games.length
      ? config.games
      : [
          {
            id: id + "-lobby",
            title: {
              de: (config.name || id) + " Lobby",
              en: (config.name || id) + " Lobby",
            },
            min: 1,
            max: 16,
            category: "party",
            license: config.license || "Custom",
          },
        ]
  ).map((g) => ({
    ...g,
    renderer: "external",
    embeddable:
      embeddable && (g.embeddable !== undefined ? Boolean(g.embeddable) : true),
    lateJoin: g.lateJoin !== undefined ? Boolean(g.lateJoin) : true,
  }));

  function headers(json = false) {
    const h = { Accept: "application/json" };
    if (json) h["Content-Type"] = "application/json";
    if (token) h.Authorization = "Bearer " + token;
    return h;
  }

  async function call(path, method = "GET", body = undefined) {
    const res = await request(baseUrl + path, {
      method,
      headers: headers(body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => null);
      throw Object.assign(new Error("Remote provider HTTP " + res.status), {
        status: 502,
      });
    }
    return readBoundedJson(res);
  }

  function verifyLaunchUrl(urlStr) {
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      throw Object.assign(new Error("Invalid launch URL"), { status: 502 });
    }
    if (parsed.protocol !== "https:" || !allowedOrigins.has(parsed.origin)) {
      throw Object.assign(new Error("Untrusted launch URL origin"), {
        status: 502,
      });
    }
    return parsed.href;
  }

  return {
    apiVersion: 1,
    id,
    version,
    kind: "remote",
    capabilities: {
      privateSession: true,
      reconnect: true,
      leaveWithoutAbort: config.leaveWithoutAbort !== false,
      spectators: Boolean(config.spectators),
      embeddable,
      lateJoin: config.lateJoin !== false,
    },
    frameOrigins: () => (embeddable ? [...allowedOrigins] : []),
    listGames: () => entries,
    async discoverGames() {
      const data = await call("/v1/games");
      const list = Array.isArray(data) ? data : data?.games;
      if (Array.isArray(list) && list.length) {
        return list.map((g) => ({
          ...g,
          renderer: "external",
          embeddable:
            embeddable &&
            (g.embeddable !== undefined ? Boolean(g.embeddable) : true),
          lateJoin: g.lateJoin !== undefined ? Boolean(g.lateJoin) : true,
        }));
      }
      return entries;
    },
    async health() {
      const data = await call("/v1/health");
      return { ready: Boolean(data?.ready), version: data?.version || version };
    },
    async createSession(payload) {
      const data = await call("/v1/sessions", "POST", payload);
      if (!data?.externalId)
        throw Object.assign(new Error("Missing externalId from provider"), {
          status: 502,
        });
      return { externalId: String(data.externalId), meta: data.meta || null };
    },
    async issueLaunch(payload) {
      const data = await call(
        "/v1/sessions/" + encodeURIComponent(payload.externalId) + "/launch",
        "POST",
        payload,
      );
      return {
        url: verifyLaunchUrl(data?.url),
        embeddable:
          embeddable &&
          (data.embeddable !== undefined ? Boolean(data.embeddable) : true),
        expiresAt: data.expiresAt || null,
      };
    },
    async revokeParticipant({ externalId, userId }) {
      await call(
        "/v1/sessions/" + encodeURIComponent(externalId) + "/revoke",
        "POST",
        { userId },
      ).catch(() => null);
      return { ok: true };
    },
    async closeSession({ externalId }) {
      await call(
        "/v1/sessions/" + encodeURIComponent(externalId),
        "DELETE",
      ).catch(() => null);
      return { ok: true };
    },
    async reconcile({ externalId, activeUsers }) {
      const data = await call(
        "/v1/sessions/" + encodeURIComponent(externalId) + "/reconcile",
        "POST",
        { activeUsers },
      );
      return { alive: Boolean(data?.alive), players: data?.players || null };
    },
  };
}

module.exports = createHttpProvider;
