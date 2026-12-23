// Scribble.rs (scribble-rs/scribble.rs) remote provider adapter.
// Creates private drawing/guessing lobbies via Scribble.rs HTTP API and
// issues direct lobby launch URLs for Matrix room members.

const { readBoundedText } = require("./bounded-read");

function normalizeUrl(raw) {
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    throw Error("Scribble.rs provider requires clean https:// URL");
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function createScribblProvider(config, request = fetch) {
  const baseUrl = normalizeUrl(config.url);
  const origin = new URL(baseUrl).origin;
  const id = config.id || "scribbl";
  const embeddable = config.embeddable !== false;
  const version = config.version || "scribbl-1";
  const defaults = {
    drawingTime: Number(config.defaults?.drawingTime) || 80,
    rounds: Number(config.defaults?.rounds) || 4,
    maxPlayers: Number(config.defaults?.maxPlayers) || 12,
  };

  const entries = [
    {
      id: "scribbl-de",
      language: "german",
      title: {
        de: "Scribble.rs: Zeichnen & Raten (DE)",
        en: "Scribble.rs: Draw & Guess (German)",
      },
      min: 2,
      max: Math.min(24, Math.max(2, defaults.maxPlayers)),
      renderer: "external",
      category: "drawing",
      license: "BSD-3-Clause",
      duration: "15 min",
      embeddable,
      lateJoin: true,
    },
    {
      id: "scribbl-en",
      language: "english",
      title: {
        de: "Scribble.rs: Zeichnen & Raten (EN)",
        en: "Scribble.rs: Draw & Guess (English)",
      },
      min: 2,
      max: Math.min(24, Math.max(2, defaults.maxPlayers)),
      renderer: "external",
      category: "drawing",
      license: "BSD-3-Clause",
      duration: "15 min",
      embeddable,
      lateJoin: true,
    },
  ];

  const byId = new Map(entries.map((e) => [e.id, e]));

  return {
    apiVersion: 1,
    id,
    version,
    kind: "remote",
    capabilities: {
      privateSession: true,
      reconnect: true,
      leaveWithoutAbort: true,
      spectators: false,
      embeddable,
      lateJoin: true,
    },
    frameOrigins: () => (embeddable ? [origin] : []),
    listGames: () => entries.map(({ language, ...publicEntry }) => publicEntry),
    async health() {
      const stats = await request(baseUrl + "/v1/stats", {
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);
      if (stats) {
        await stats.body?.cancel?.().catch(() => null);
        if (stats.ok) return { ready: true, version };
      }
      const root = await request(baseUrl + "/", {
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);
      if (root) await root.body?.cancel?.().catch(() => null);
      return { ready: Boolean(root?.ok), version };
    },
    async createSession({ gameId, hostUser, options = {} }) {
      const spec = byId.get(gameId) || entries[0];
      const drawingTime =
        typeof options?.drawingTime === "number" &&
        Number.isFinite(options.drawingTime)
          ? Math.min(180, Math.max(30, Math.round(options.drawingTime)))
          : defaults.drawingTime;
      const rounds =
        typeof options?.rounds === "number" && Number.isFinite(options.rounds)
          ? Math.min(10, Math.max(1, Math.round(options.rounds)))
          : defaults.rounds;
      const form = new URLSearchParams({
        language: spec.language,
        drawing_time: String(drawingTime),
        rounds: String(rounds),
        max_players: String(spec.max),
        public: "false",
        clients_per_ip_limit: String(spec.max),
        custom_words_per_turn: "3",
        words_per_turn: "3",
        enable_votekick: "true",
      });
      const res = await request(baseUrl + "/v1/lobby", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        redirect: "manual",
        signal: AbortSignal.timeout(6000),
      });
      const cookies = Object.fromEntries(
        (res.headers.getSetCookie?.() || [])
          .map((line) => {
            const pair = line.split(";")[0];
            const eq = pair.indexOf("=");
            return eq > 0
              ? [pair.slice(0, eq).trim(), pair.slice(eq + 1).trim()]
              : ["", ""];
          })
          .filter(
            ([key, value]) =>
              ["usersession", "lobby-id"].includes(key) &&
              /^[a-zA-Z0-9_-]+$/.test(value),
          ),
      );
      let externalId = "";
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel?.().catch(() => null);
        const loc = res.headers.get("location") || "";
        const match = loc.match(/\/ssrEnterLobby\/([^/?#]+)/);
        if (match) {
          try {
            externalId = decodeURIComponent(match[1]);
          } catch {
            externalId = "";
          }
        }
      } else if (res.ok) {
        const text = await readBoundedText(res, 1024 * 1024);
        const ct = res.headers.get("content-type") || "";
        if (text !== null && ct.includes("application/json")) {
          let data;
          try {
            data = JSON.parse(text);
          } catch {
            data = {};
          }
          externalId = String(
            data?.lobbyId || data?.id || cookies["lobby-id"] || "",
          );
        } else if (text !== null) {
          const match = text.match(/ssrEnterLobby\/([A-Za-z0-9_-]+)/);
          if (match) externalId = match[1];
        }
      } else {
        await res.body?.cancel?.().catch(() => null);
      }
      if (!/^[a-zA-Z0-9_-]+$/.test(externalId)) {
        throw Object.assign(new Error("Scribble.rs lobby creation failed"), {
          status: 502,
        });
      }
      return {
        externalId,
        meta: {
          language: spec.language,
          ...(hostUser && cookies.usersession
            ? { owner: hostUser, ownerSession: cookies.usersession }
            : {}),
        },
      };
    },
    async issueLaunch({ externalId }) {
      const url = baseUrl + "/lobby/" + encodeURIComponent(externalId);
      return { url, embeddable };
    },
    async closeSession() {
      // Scribble.rs automatically reaps empty private lobbies.
      return { ok: true };
    },
    async reconcile({ externalId }) {
      return { alive: Boolean(externalId) };
    },
  };
}

module.exports = createScribblProvider;
