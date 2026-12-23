// VirtualTabletop (ArnoldSmith86/virtualtabletop) remote provider adapter.
// Creates unguessable 128-bit private tabletop rooms so any VTT board or card
// game can be launched directly inside Matrix Activities.
const { randomBytes } = require("node:crypto");

const DEFAULT_PRESETS = [
  {
    id: "vtt-table",
    title: {
      de: "VirtualTabletop: Freier Tisch",
      en: "VirtualTabletop: Free Table",
    },
    min: 1,
    max: 16,
    category: "tabletop",
    duration: "30+ min",
  },
  {
    id: "vtt-cards",
    title: {
      de: "VirtualTabletop: Kartentisch",
      en: "VirtualTabletop: Card Table",
    },
    min: 2,
    max: 12,
    category: "cards",
    duration: "20 min",
  },
  {
    id: "vtt-board",
    title: {
      de: "VirtualTabletop: Brettspiel-Raum",
      en: "VirtualTabletop: Board Game Room",
    },
    min: 2,
    max: 8,
    category: "tabletop",
    duration: "30 min",
  },
];

function normalizeUrl(raw) {
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    throw Error("VirtualTabletop provider requires clean https:// URL");
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

function createVttProvider(config, request = fetch) {
  const baseUrl = normalizeUrl(config.url);
  const origin = new URL(baseUrl).origin;
  const id = config.id || "virtualtabletop";
  const embeddable = config.embeddable !== false;
  const version = config.version || "vtt-1";
  const presets =
    Array.isArray(config.presets) && config.presets.length
      ? config.presets
      : DEFAULT_PRESETS;

  const entries = presets.map((p) => ({
    id: p.id,
    title: p.title,
    min: Number.isInteger(p.min) ? p.min : 1,
    max: Number.isInteger(p.max) ? p.max : 16,
    renderer: "external",
    category: ["board", "cards", "party", "tabletop", "sandbox"].includes(
      p.category,
    )
      ? p.category
      : "tabletop",
    license: p.license || "GPL-3.0",
    duration: p.duration || null,
    embeddable,
    lateJoin: true,
    stateTemplate: p.stateTemplate || null,
  }));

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
      spectators: true,
      embeddable,
      lateJoin: true,
    },
    frameOrigins: () => (embeddable ? [origin] : []),
    listGames: () =>
      entries.map(({ stateTemplate, ...publicEntry }) => publicEntry),
    async health() {
      const res = await request(baseUrl + "/", {
        redirect: "error",
        signal: AbortSignal.timeout(4000),
      });
      await res.body?.cancel?.().catch(() => null);
      return { ready: res.ok, version };
    },
    async createSession({ gameId }) {
      const slug = "vtt-" + randomBytes(16).toString("base64url");
      const preset = byId.get(gameId);
      if (preset?.stateTemplate) {
        const res = await request(
          baseUrl + "/state/" + encodeURIComponent(slug),
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(preset.stateTemplate),
            redirect: "error",
            signal: AbortSignal.timeout(5000),
          },
        ).catch(() => null);
        await res?.body?.cancel?.().catch(() => null);
        if (!res?.ok) {
          throw Object.assign(
            new Error("VirtualTabletop template initialization failed"),
            { status: 502 },
          );
        }
      }
      return { externalId: slug, meta: { preset: gameId } };
    },
    async issueLaunch({ externalId, userId, displayName }) {
      const name = (displayName || userId.split(":")[0].slice(1)).slice(0, 32);
      const url = new URL(baseUrl + "/" + encodeURIComponent(externalId));
      url.hash = encodeURIComponent(JSON.stringify({ player: name }));
      return { url: url.href, embeddable };
    },
    async closeSession({ externalId }) {
      const res = await request(
        baseUrl + "/state/" + encodeURIComponent(externalId),
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          redirect: "error",
          signal: AbortSignal.timeout(4000),
        },
      ).catch(() => null);
      await res?.body?.cancel?.().catch(() => null);
      return { ok: true };
    },
    async reconcile({ externalId }) {
      return { alive: Boolean(externalId) };
    },
  };
}

module.exports = createVttProvider;
