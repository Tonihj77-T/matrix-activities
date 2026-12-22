// Loads built-in local providers plus configured remote game platforms.
const pool = require("./pool");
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

function parseInstances(raw, name) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Error("Provider configuration: invalid " + name + " JSON");
  }
  if (!Array.isArray(parsed)) {
    throw Error("Provider configuration: " + name + " must be a JSON array");
  }
  return parsed;
}

function loadProviders(env = {}, request = fetch) {
  const providers = [...local];
  const specs = [];
  const origins = new Set([env.ORIGIN]),
    targets = new Set(),
    ports = new Set([3000]);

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
      instances: parseInstances(env.VTT_INSTANCES, "VTT_INSTANCES"),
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
      instances: parseInstances(env.SCRIBBL_INSTANCES, "SCRIBBL_INSTANCES"),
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
      const instances = spec.instances ?? [];
      if (!Array.isArray(instances) || instances.length > 31)
        throw Error("Invalid instance list");
      const names = new Set();
      const slots = [
        {
          slot: "primary",
          url: spec.url,
          upstream: spec.upstream,
          port: spec.port ?? (spec.type === "vtt" ? 3001 : 3002),
        },
        ...instances,
      ].map(({ slot, url, upstream, port }) => {
        if (
          typeof slot !== "string" ||
          !/^[a-z][a-z0-9-]{0,31}$/.test(slot) ||
          names.has(slot)
        )
          throw Error("Invalid or duplicate instance name");
        if (!url || origins.has(url))
          throw Error("Dedicated public origin required");
        if (!upstream || targets.has(upstream))
          throw Error("Dedicated private upstream required");
        if (
          !Number.isInteger(port) ||
          port < 1 ||
          port > 65535 ||
          ports.has(port)
        )
          throw Error("Invalid or duplicate access port");
        const parsedUrl = new URL(url);
        const parsedUpstream = new URL(upstream);
        if (
          parsedUrl.protocol !== "https:" ||
          parsedUrl.origin !== url ||
          parsedUpstream.protocol !== "http:" ||
          parsedUpstream.origin !== upstream
        )
          throw Error("Expected clean HTTPS origin and HTTP upstream origin");
        names.add(slot);
        origins.add(url);
        targets.add(upstream);
        ports.add(port);
        const config = { ...spec, slot, url, upstream, port };
        const internal = (target, options) => {
          if (!String(target).startsWith(url + "/") && target !== url)
            throw Error("Unexpected internal target");
          return request(upstream + target.slice(url.length), options);
        };
        return protect(factory(config, internal), {
          ...config,
          frameOrigin: env.ORIGIN || "",
          clientOrigins: (env.FRAMES || "").split(/\s+/).filter(Boolean),
        });
      });
      providers.push(pool(slots));
    } else providers.push(factory(spec, request));
  }

  return providers;
}

module.exports = { loadProviders, FACTORIES };
