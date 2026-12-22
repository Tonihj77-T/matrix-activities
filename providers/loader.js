// Loads built-in local providers plus configured remote game platforms.
const protect = require("./access");
const local = require("./local");
const createGameNestProvider = require("./gamenest-remote");
const createVttProvider = require("./vtt");
const createScribblProvider = require("./scribbl");
const createHttpProvider = require("./http");

const FACTORIES = {
  gamenest: createGameNestProvider,
  vtt: createVttProvider,
  scribbl: createScribblProvider,
  http: createHttpProvider,
};

function loadProviders(env = {}, request = fetch) {
  const providers = [...local];
  const specs = [];

  if (env.GAMENEST_URL) {
    specs.push({
      type: "gamenest",
      id: "gamenest-remote",
      url: env.GAMENEST_URL,
      upstream: env.GAMENEST_UPSTREAM || "",
      token: env.GAMENEST_TOKEN || "",
      embeddable: env.GAMENEST_EMBEDDABLE !== "false",
    });
  }
  if (env.VTT_URL) {
    specs.push({
      type: "vtt",
      id: "virtualtabletop",
      url: env.VTT_URL,
      upstream: env.VTT_UPSTREAM,
      port: 3001,
      embeddable: env.VTT_EMBEDDABLE !== "false",
    });
  }
  if (env.SCRIBBL_URL) {
    specs.push({
      type: "scribbl",
      id: "scribbl",
      url: env.SCRIBBL_URL,
      upstream: env.SCRIBBL_UPSTREAM,
      port: 3002,
      embeddable: env.SCRIBBL_EMBEDDABLE !== "false",
    });
  }

  if (env.PROVIDERS) {
    let parsed;
    try {
      parsed = JSON.parse(env.PROVIDERS);
    } catch {
      throw Error("Provider configuration: invalid PROVIDERS JSON");
    }
    if (!Array.isArray(parsed))
      throw Error("Provider configuration: PROVIDERS must be a JSON array");
    specs.push(...parsed);
  }

  for (const spec of specs) {
    const factory = FACTORIES[spec?.type];
    if (!factory)
      throw Error(
        "Provider configuration: unknown provider type " + spec?.type,
      );
    if (spec.type === "vtt" || spec.type === "scribbl") {
      if (
        spec.url === env.ORIGIN ||
        providers.some((p) => p.publicOrigin === spec.url)
      )
        throw Error("Dedicated public origin required");
      if (!spec.upstream)
        throw Error("Private upstream required for " + spec.type);
      const port = spec.port ?? (spec.type === "vtt" ? 3001 : 3002);
      if (
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        providers.some((p) => p.port === port)
      )
        throw Error("Invalid or duplicate access port");
      const internal = (url, options) =>
        request(spec.upstream + url.slice(spec.url.length), options);
      providers.push(
        protect(factory(spec, internal), {
          ...spec,
          port,
          frameOrigin: env.ORIGIN || "",
          clientOrigins: (env.FRAMES || "").split(/\s+/).filter(Boolean),
        }),
      );
    } else providers.push(factory(spec, request));
  }

  return providers;
}

module.exports = { loadProviders, FACTORIES };
