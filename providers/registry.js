const identifier = /^[a-z][a-z0-9-]{0,47}$/;
const renderers = new Set([
  "grid",
  "drop",
  "chess",
  "draughts",
  "pairs",
  "shedding",
  "uno",
  "external",
]);
const categories = new Set([
  "board",
  "cards",
  "party",
  "tabletop",
  "drawing",
  "sandbox",
]);

function valid(value, message) {
  if (!value) throw Error("Provider configuration: " + message);
}

function assertHttpsOrigin(origin, context) {
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    valid(false, "invalid HTTPS origin for " + context);
  }
  valid(
    parsed.origin === origin && parsed.protocol === "https:",
    "origin must be exact https:// origin for " + context,
  );
  return origin;
}

function normalizeGame(game, provider) {
  const { id: gameId, title, min, max, renderer, category, license } = game;
  valid(
    typeof gameId === "string" && identifier.test(gameId),
    "invalid game id " + gameId,
  );
  valid(
    ["de", "en"].every(
      (lang) =>
        typeof title?.[lang] === "string" &&
        title[lang].trim() &&
        title[lang].length <= 80,
    ),
    "localized title for " + gameId,
  );
  valid(
    Number.isInteger(min) &&
      Number.isInteger(max) &&
      min >= 1 &&
      max >= min &&
      max <= 64,
    "seat bounds for " + gameId,
  );
  const remote = provider.kind === "remote";
  valid(
    renderers.has(renderer) && remote === (renderer === "external"),
    "incompatible renderer for " + gameId,
  );
  valid(
    categories.has(category) && typeof license === "string" && license.trim(),
    "category or license for " + gameId,
  );
  return Object.freeze({
    id: gameId,
    title: Object.freeze({ de: title.de.trim(), en: title.en.trim() }),
    min,
    max,
    renderer,
    category,
    license: license.trim(),
    provider: provider.id,
    version: provider.version,
    kind: provider.kind,
    pieces: !remote && renderer === "draughts" ? game.pieces || null : null,
    duration: typeof game.duration === "string" ? game.duration : null,
    embeddable: remote
      ? game.embeddable !== undefined
        ? Boolean(game.embeddable)
        : provider.capabilities.embeddable !== false
      : false,
    lateJoin: remote
      ? game.lateJoin !== undefined
        ? Boolean(game.lateJoin)
        : Boolean(provider.capabilities.lateJoin)
      : false,
  });
}

function registry(providers) {
  const byProvider = new Map();
  let byGame = new Map();
  let catalog = Object.freeze([]);
  const origins = new Set();

  for (const provider of providers) {
    const { id, version, capabilities } = provider;
    valid(
      provider.apiVersion === 1 &&
        typeof id === "string" &&
        identifier.test(id) &&
        !byProvider.has(id),
      "invalid or duplicate provider " + id,
    );
    valid(
      typeof version === "string" &&
        version.length > 0 &&
        version.length <= 100,
      "version for " + id,
    );
    valid(
      capabilities?.privateSession === true && capabilities.reconnect === true,
      "private sessions and reconnect required for " + id,
    );
    const remote = provider.kind === "remote";
    valid(remote || provider.kind === "local", "unknown provider kind");
    for (const method of [
      "listGames",
      "health",
      ...(remote
        ? [
            "createSession",
            "issueLaunch",
            "revokeParticipant",
            "closeSession",
            "reconcile",
          ]
        : ["start", "move", "playerView"]),
    ]) {
      valid(typeof provider[method] === "function", id + " missing " + method);
    }
    if (typeof provider.frameOrigins === "function") {
      const list = provider.frameOrigins();
      valid(Array.isArray(list), id + " frameOrigins must return array");
      for (const o of list) origins.add(assertHttpsOrigin(o, id));
    }
    byProvider.set(id, provider);
  }

  const validatedGames = new Map();

  function rebuild(providerGames) {
    const nextByGame = new Map();
    const nextCatalog = [];
    const nextValidated = new Map(validatedGames);
    for (const provider of byProvider.values()) {
      const games =
        providerGames?.get(provider.id) ??
        validatedGames.get(provider.id) ??
        provider.listGames();
      valid(
        Array.isArray(games) &&
          (games.length > 0 ||
            (provider.kind === "remote" &&
              typeof provider.discoverGames === "function")) &&
          games.length <= 500,
        "invalid catalog for " + provider.id,
      );
      for (const raw of games) {
        const entry = normalizeGame(raw, provider);
        valid(!nextByGame.has(entry.id), "duplicate game " + entry.id);
        nextCatalog.push(entry);
        nextByGame.set(entry.id, { entry, provider });
      }
      nextValidated.set(provider.id, games);
    }
    byGame = nextByGame;
    catalog = Object.freeze(nextCatalog);
    validatedGames.clear();
    for (const [k, v] of nextValidated) validatedGames.set(k, v);
  }

  rebuild();

  return {
    get catalog() {
      return catalog;
    },
    get: (id) => byGame.get(id),
    getProvider: (id) => byProvider.get(id),
    providers: [...byProvider.values()],
    frameOrigins: Object.freeze([...origins]),
    async refresh() {
      for (const provider of byProvider.values()) {
        if (typeof provider.discoverGames !== "function") continue;
        try {
          const discovered = await provider.discoverGames();
          if (Array.isArray(discovered) && discovered.length > 0) {
            // Validate each provider update atomically so one bad provider cannot poison others.
            rebuild(new Map([[provider.id, discovered]]));
            provider.acceptCatalog?.(discovered);
          }
        } catch {
          // Keep last validated catalog if remote discovery fails or is malformed.
        }
      }
      return catalog;
    },
    async health() {
      const entries = await Promise.all(
        [...byProvider.values()].map(async (provider) => {
          try {
            const status = await provider.health();
            return {
              id: provider.id,
              kind: provider.kind,
              version: provider.version,
              ready: Boolean(status?.ready),
              games: catalog.filter((g) => g.provider === provider.id).length,
            };
          } catch {
            return {
              id: provider.id,
              kind: provider.kind,
              version: provider.version,
              ready: false,
              games: catalog.filter((g) => g.provider === provider.id).length,
            };
          }
        }),
      );
      return entries;
    },
  };
}

module.exports = registry;
