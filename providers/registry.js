const identifier = /^[a-z][a-z0-9-]{0,47}$/;
const renderers = new Set([
  "grid",
  "drop",
  "chess",
  "draughts",
  "pairs",
  "shedding",
  "external",
]);
function valid(value, message) {
  if (!value) throw Error("Provider configuration: " + message);
}
function registry(providers) {
  const byGame = new Map(),
    byProvider = new Map(),
    catalog = [];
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
      "version",
    );
    valid(
      capabilities?.privateSession === true && capabilities.reconnect === true,
      "private sessions and reconnect required",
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
    const games = provider.listGames();
    valid(
      Array.isArray(games) && games.length && games.length <= 500,
      "invalid catalog",
    );
    for (const game of games) {
      const { id: gameId, title, min, max, renderer, category, license } = game;
      valid(
        typeof gameId === "string" &&
          identifier.test(gameId) &&
          !byGame.has(gameId),
        "invalid or duplicate game " + gameId,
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
        "seat bounds",
      );
      valid(
        renderers.has(renderer) && remote === (renderer === "external"),
        "incompatible renderer",
      );
      valid(
        ["board", "cards", "party", "tabletop"].includes(category) &&
          typeof license === "string" &&
          license.trim(),
        "category or license",
      );
      const entry = Object.freeze({
        id: gameId,
        title: { de: title.de, en: title.en },
        min,
        max,
        renderer,
        category,
        license,
        provider: id,
        version,
        kind: provider.kind,
        duration: game.duration || null,
      });
      catalog.push(entry);
      byGame.set(gameId, { entry, provider });
    }
    byProvider.set(id, provider);
  }
  return {
    catalog: Object.freeze(catalog),
    get: (id) => byGame.get(id),
    providers: [...byProvider.values()],
  };
}
module.exports = registry;
