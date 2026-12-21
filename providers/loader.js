// Loads built-in local providers plus configured remote game platforms.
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
      token: env.GAMENEST_TOKEN || "",
      embeddable: env.GAMENEST_EMBEDDABLE !== "false",
    });
  }
  if (env.VTT_URL) {
    specs.push({
      type: "vtt",
      id: "virtualtabletop",
      url: env.VTT_URL,
      embeddable: env.VTT_EMBEDDABLE !== "false",
    });
  }
  if (env.SCRIBBL_URL) {
    specs.push({
      type: "scribbl",
      id: "scribbl",
      url: env.SCRIBBL_URL,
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
    providers.push(factory(spec, request));
  }

  return providers;
}

module.exports = { loadProviders, FACTORIES };
