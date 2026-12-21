// Secure Matrix homeserver OpenID endpoint discovery with SSRF protection.
// Implements static ISSUERS overrides plus Matrix Federation discovery
// (.well-known/matrix/server -> DNS SRV -> direct :8448) with strict public-IP checks.
const dns = require("node:dns").promises;
const net = require("node:net");

const HOSTNAME_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MAX_WELL_KNOWN_BYTES = 16384;
const POSITIVE_TTL_MS = 30 * 60 * 1000;
const NEGATIVE_TTL_MS = 2 * 60 * 1000;
const MAX_CACHE_ENTRIES = 512;

function isPublicIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  )
    return false;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false; // RFC 1918
  if (a === 192 && b === 0 && c === 0) return false; // IETF protocol
  if (a === 192 && b === 0 && c === 2) return false; // TEST-NET-1
  if (a === 192 && b === 168) return false; // RFC 1918
  if (a === 198 && (b === 18 || b === 19)) return false; // Benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  if (a >= 224) return false; // Multicast & reserved
  return true;
}

function expandIpv6(ip) {
  const lower = ip.toLowerCase();
  if (lower.includes(".")) {
    const lastColon = lower.lastIndexOf(":");
    const ipv4 = lower.slice(lastColon + 1);
    const parts = ipv4.split(".").map(Number);
    if (parts.length !== 4) return null;
    const hi = ((parts[0] << 8) | parts[1]).toString(16);
    const lo = ((parts[2] << 8) | parts[3]).toString(16);
    return expandIpv6(lower.slice(0, lastColon + 1) + hi + ":" + lo);
  }
  const halves = lower.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;
  const full = [...left, ...Array(missing).fill("0"), ...right].map((g) =>
    parseInt(g, 16),
  );
  if (
    full.length !== 8 ||
    full.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)
  )
    return null;
  return full;
}

function isPublicIpv6(ip) {
  const groups = expandIpv6(ip);
  if (!groups) return false;
  const allZero = groups.every((g) => g === 0);
  if (allZero) return false; // ::
  if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return false; // ::1
  // IPv4-mapped ::ffff:0:0/96
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    const a = (groups[6] >> 8) & 0xff;
    const b = groups[6] & 0xff;
    const c = (groups[7] >> 8) & 0xff;
    const d = groups[7] & 0xff;
    return isPublicIpv4(`${a}.${b}.${c}.${d}`);
  }
  // NAT64 64:ff9b::/96
  if (groups[0] === 0x0064 && groups[1] === 0xff9b) return false;
  // Discard 100::/64
  if (
    groups[0] === 0x0100 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0
  )
    return false;
  // Documentation 2001:db8::/32
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return false;
  // ULA fc00::/7
  if ((groups[0] & 0xfe00) === 0xfc00) return false;
  // Link-local fe80::/10
  if ((groups[0] & 0xffc0) === 0xfe80) return false;
  // Multicast ff00::/8
  if ((groups[0] & 0xff00) === 0xff00) return false;
  // Only allow global unicast 2000::/3
  return (groups[0] & 0xe000) === 0x2000;
}

function isPublicIp(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) return isPublicIpv4(ip);
  if (kind === 6) return isPublicIpv6(ip);
  return false;
}

function parseServerName(raw) {
  if (typeof raw !== "string" || !raw || raw.length > 260) return null;
  const trimmed = raw.trim().toLowerCase();
  if (/[\s/@\\?#]/.test(trimmed)) return null;
  let host = trimmed;
  let port = null;
  const colon = trimmed.lastIndexOf(":");
  if (colon !== -1) {
    host = trimmed.slice(0, colon);
    const portStr = trimmed.slice(colon + 1);
    if (!/^[1-9][0-9]{0,4}$/.test(portStr)) return null;
    port = Number(portStr);
    if (port < 1 || port > 65535) return null;
  }
  if (net.isIP(host) || !HOSTNAME_RE.test(host)) return null;
  return { host, port };
}

function matchesPattern(serverName, patterns) {
  if (!patterns.length) return false;
  const host = serverName.toLowerCase().split(":")[0];
  return patterns.some((pat) => {
    const p = pat.toLowerCase();
    if (p.startsWith("*.")) {
      const suffix = p.slice(1); // ".example.org"
      return host.endsWith(suffix) && host.length > suffix.length;
    }
    return host === p || serverName.toLowerCase() === p;
  });
}

function formatOrigin(host, port) {
  return !port || port === 443 ? `https://${host}` : `https://${host}:${port}`;
}

function createDiscovery(
  env = {},
  {
    request = fetch,
    lookup = (h) => dns.lookup(h, { all: true }),
    resolveSrv = (name) => dns.resolveSrv(name),
  } = {},
) {
  const issuers = new Map();
  if (env.ISSUERS) {
    const parsed = JSON.parse(env.ISSUERS);
    for (const [k, v] of Object.entries(parsed)) {
      const u = new URL(v);
      if (u.origin !== v || u.protocol !== "https:") {
        throw Error("Invalid ISSUERS origin for " + k);
      }
      issuers.set(k.toLowerCase(), v);
    }
  }
  // Default to "auto" unless explicitly set to "static".
  const mode = env.DISCOVERY === "static" ? "static" : "auto";
  const allowList = (env.ALLOWED_SERVERS || "").split(/\s+/).filter(Boolean);
  const denyList = (env.DENIED_SERVERS || "").split(/\s+/).filter(Boolean);

  const cache = new Map();

  function cacheSet(key, value, ttlMs) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const firstKey = cache.keys().next().value;
      cache.delete(firstKey);
    }
    cache.set(key, { value, expiry: Date.now() + ttlMs });
  }

  async function assertPublicHost(host) {
    if (net.isIP(host) || !HOSTNAME_RE.test(host)) return false;
    let records;
    try {
      records = await lookup(host);
    } catch {
      return false;
    }
    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((r) => isPublicIp(r.address));
  }

  async function fetchWellKnown(host) {
    try {
      const res = await request(`https://${host}/.well-known/matrix/server`, {
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const text = await res.text();
      if (text.length > MAX_WELL_KNOWN_BYTES) return null;
      const data = JSON.parse(text);
      if (typeof data?.["m.server"] !== "string") return null;
      return parseServerName(data["m.server"]);
    } catch {
      return null;
    }
  }

  async function resolveFederationSrv(host) {
    for (const prefix of ["_matrix-fed._tcp.", "_matrix._tcp."]) {
      try {
        const records = await resolveSrv(prefix + host);
        if (!Array.isArray(records) || !records.length) continue;
        records.sort((a, b) => a.priority - b.priority || b.weight - a.weight);
        for (const rec of records) {
          const target = String(rec.name || "")
            .replace(/\.$/, "")
            .toLowerCase();
          if (
            HOSTNAME_RE.test(target) &&
            Number.isInteger(rec.port) &&
            rec.port >= 1 &&
            rec.port <= 65535
          ) {
            return { host: target, port: rec.port };
          }
        }
      } catch {
        // SRV not present, continue.
      }
    }
    return null;
  }

  async function resolve(serverName) {
    if (typeof serverName !== "string" || !serverName) return null;
    const key = serverName.trim().toLowerCase();

    // 1. Explicit static pin in ISSUERS always takes precedence.
    if (issuers.has(key)) return issuers.get(key);
    if (mode === "static") return null;

    // 2. Enforce optional allow/deny lists.
    if (denyList.length && matchesPattern(key, denyList)) return null;
    if (allowList.length && !matchesPattern(key, allowList)) return null;

    // 3. Check cache.
    const cached = cache.get(key);
    if (cached && cached.expiry > Date.now()) return cached.value;

    const parsed = parseServerName(key);
    if (!parsed) {
      cacheSet(key, null, NEGATIVE_TTL_MS);
      return null;
    }

    // 4. Explicit port: verify public IP and use directly.
    if (parsed.port) {
      if (!(await assertPublicHost(parsed.host))) {
        cacheSet(key, null, NEGATIVE_TTL_MS);
        return null;
      }
      const origin = formatOrigin(parsed.host, parsed.port);
      cacheSet(key, origin, POSITIVE_TTL_MS);
      return origin;
    }

    // 5. Verify base host resolves exclusively to public IPs before touching .well-known.
    if (!(await assertPublicHost(parsed.host))) {
      cacheSet(key, null, NEGATIVE_TTL_MS);
      return null;
    }

    // 6. Try .well-known/matrix/server delegation.
    const delegated = await fetchWellKnown(parsed.host);
    if (delegated) {
      if (!(await assertPublicHost(delegated.host))) {
        cacheSet(key, null, NEGATIVE_TTL_MS);
        return null;
      }
      const origin = formatOrigin(delegated.host, delegated.port || 8448);
      cacheSet(key, origin, POSITIVE_TTL_MS);
      return origin;
    }

    // 7. Try DNS SRV (_matrix-fed._tcp / _matrix._tcp).
    const srv = await resolveFederationSrv(parsed.host);
    if (srv) {
      if (!(await assertPublicHost(srv.host))) {
        cacheSet(key, null, NEGATIVE_TTL_MS);
        return null;
      }
      const origin = formatOrigin(srv.host, srv.port);
      cacheSet(key, origin, POSITIVE_TTL_MS);
      return origin;
    }

    // 8. Fallback to direct :8448 on verified public host.
    const origin = formatOrigin(parsed.host, 8448);
    cacheSet(key, origin, POSITIVE_TTL_MS);
    return origin;
  }

  return {
    resolve,
    issuers,
    mode,
    clearCache: () => cache.clear(),
  };
}

module.exports = {
  createDiscovery,
  isPublicIp,
  parseServerName,
};
