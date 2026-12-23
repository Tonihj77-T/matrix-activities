// One dedicated upstream per provider. The upstream must have no public listener.
const http = require("node:http");
const path = require("node:path");
const { randomBytes, createHash, timingSafeEqual } = require("node:crypto");
const secret = () => randomBytes(32).toString("base64url");
const digest = (v) => createHash("sha256").update(String(v)).digest();
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  return timingSafeEqual(digest(a), digest(b));
}
const storageScript = require("node:fs").readFileSync(
  require.resolve("./frame-storage.js"),
);
const cookie = "__Host-MatrixSeat";
const claimPage = `<!doctype html><meta charset=utf-8><title>Matrix Activities</title><script>
const ticket=location.hash.slice(1);
history.replaceState(null,"",location.pathname);
fetch("/_seat/",{method:"POST",headers:{"X-Seat":ticket}}).then(async r=>{
if(!r.ok)throw Error();location.replace((await r.json()).path)
}).catch(()=>document.body.textContent="Access expired. Reopen the activity. / Zugang abgelaufen. Aktivität erneut öffnen.");
</script><body></body>`;
module.exports = function protect(provider, config) {
  const publicOrigin = new URL(config.url).origin;
  const upstream = new URL(config.upstream);
  // The browser checks the entire chain: Matrix client -> launcher -> game.
  const ancestors = new Set(
    config.frameOrigin
      ? [config.frameOrigin, ...(config.clientOrigins ?? [])]
      : [],
  );
  for (const origin of ancestors) {
    if (origin === "vector://vector") continue;
    const parsed = new URL(origin);
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== origin ||
      origin.includes("*")
    )
      throw Error("Invalid frame ancestor");
  }
  const frameCsp =
    "frame-ancestors " + (ancestors.size ? [...ancestors].join(" ") : "'none'");
  if (
    upstream.protocol !== "http:" ||
    upstream.origin !== config.upstream ||
    publicOrigin !== config.url
  )
    throw Error("Expected private HTTP upstream and public HTTPS origin");
  const seats = new Map();
  let active = null;
  const now = () => Date.now();
  function revoke(user) {
    const seat = seats.get(user);
    if (!seat) return;
    seats.delete(user);
    for (const conn of seat.connections) conn.destroy();
  }
  function reset() {
    for (const user of seats.keys()) revoke(user);
    active = null;
  }
  function expire() {
    for (const [user, seat] of seats) if (seat.until <= now()) revoke(user);
    // A seat expires independently. Only closing the table releases its upstream.
  }
  function authorized(req) {
    expire();
    const values =
      req.headers.cookie
        ?.split(/;\s*/)
        .filter((x) => x.startsWith(cookie + "="))
        .map((x) => x.slice(cookie.length + 1)) || [];
    if (!values.length) return;
    return [...seats.values()].find((s) =>
      values.some((value) => safeEqual(s.key, value)),
    );
  }
  const deniedHtml = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Matrix Activities</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:15px/1.5 system-ui,-apple-system,sans-serif;background:#101418;color:#edf2f7;padding:24px}main{max-width:420px;background:#182028;border:1px solid #2b3847;border-radius:14px;padding:22px}h1{margin:0 0 8px;font-size:18px}p{margin:0 0 8px;color:#b8c7d9}p:last-child{margin-bottom:0}</style><main><h1>Sitzung nicht verfügbar</h1><p>Der Spielzugang ist abgelaufen oder der Browser blockiert Cookies im eingebetteten Rahmen. Öffne das Spiel über „In neuem Tab öffnen“ direkt im Browser.</p><p lang="en">Session unavailable. Your game seat expired or your browser blocks embedded cookies. Use "Open in new tab" to launch the game directly.</p></main></html>`;
  function proxy(req, res, head, seat) {
    const upgrade = head !== undefined;
    const headers = {
      host: new URL(publicOrigin).host,
      "x-forwarded-proto": "https",
    };
    for (const k of [
      "content-type",
      "content-length",
      "accept",
      "accept-language",
      "accept-encoding",
      "user-agent",
      "origin",
      "referer",
      "range",
      "sec-websocket-key",
      "sec-websocket-version",
      "sec-websocket-protocol",
    ]) {
      if (req.headers[k] !== undefined) headers[k] = req.headers[k];
    }
    const reqPath = req.url.split("?")[0];
    const seatBase = seat.path.split("#")[0].split("?")[0];
    const normReq = reqPath.length > 1 ? reqPath.replace(/\/+$/, "") : reqPath;
    const normSeat =
      seatBase.length > 1 ? seatBase.replace(/\/+$/, "") : seatBase;
    const entry = req.method === "GET" && normReq === normSeat;
    if (entry) headers["accept-encoding"] = "identity";
    const cookies = seat.gameCookies
      ? [...seat.gameCookies]
          .map(([key, value]) => key + "=" + value)
          .join("; ")
      : (req.headers.cookie?.split(/;\s*/) || [])
          .filter((x) => !x.startsWith(cookie + "="))
          .join("; ");
    if (cookies) headers.cookie = cookies;
    if (upgrade)
      Object.assign(headers, { connection: "Upgrade", upgrade: "websocket" });
    const out = http.request(upstream, {
      method: req.method,
      path: req.url,
      headers,
    });
    out.setTimeout(upgrade ? 10000 : 65000, () => out.destroy());
    seat.connections.add(out);
    res.once("close", () => {
      seat.connections.delete(out);
      out.destroy();
    });
    res.on("error", () => out.destroy());
    req.on("error", () => out.destroy());
    out.on("error", () => res.destroy());
    out.on("response", (incoming) => {
      incoming.on("error", () => res.destroy());
      if (upgrade) {
        incoming.destroy();
        res.destroy();
        return;
      }
      const csp =
        (incoming.headers["content-security-policy"] || "")
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean)
          .map((policy) =>
            [
              ...policy
                .split(";")
                .map((d) => d.trim())
                .filter((d) => d && !/^frame-ancestors(?:\s|$)/i.test(d)),
              frameCsp,
            ].join("; "),
          )
          .join(", ") || frameCsp;
      const h = {
        ...incoming.headers,
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "permissions-policy": "camera=(), microphone=(), display-capture=()",
        "strict-transport-security": "max-age=31536000; includeSubDomains",
        "content-security-policy": csp,
      };
      delete h.connection;
      delete h["x-frame-options"];
      if (seat.gameCookies && h["set-cookie"]) {
        for (const raw of h["set-cookie"]) {
          const pair = raw.split(";")[0];
          const eq = pair.indexOf("=");
          if (eq < 1) continue;
          const name = pair.slice(0, eq).trim();
          const value = pair.slice(eq + 1).trim();
          if (
            (config.type === "scribbl"
              ? name === "usersession"
              : ["usersession", "lobby-id"].includes(name)) &&
            /^[a-zA-Z0-9_-]+$/.test(value)
          )
            seat.gameCookies.set(name, value);
        }
        delete h["set-cookie"];
      }
      if (h["set-cookie"])
        h["set-cookie"] = h["set-cookie"].filter(
          (v) => !v.startsWith(cookie + "="),
        );
      if (
        entry &&
        incoming.statusCode === 200 &&
        /^text\/html\b/i.test(h["content-type"]) &&
        !h["content-encoding"]
      ) {
        delete h["content-length"];
        delete h["etag"];
        res.writeHead(200, h);
        // Keep standards mode (including optional UTF-8 BOM) and insert before upstream scripts run.
        const first = [];
        let size = 0;
        function prefix(chunk) {
          first.push(chunk);
          size += chunk.length;
          if (size < 256) return;
          incoming.off("data", prefix);
          incoming.off("end", flush);
          flush();
          if (!res.destroyed) incoming.pipe(res);
        }
        function flush() {
          if (res.destroyed) return;
          const body = Buffer.concat(first);
          const preamble =
            body
              .toString("latin1", 0, 256)
              .match(/^(?:\xEF\xBB\xBF)?\s*<!DOCTYPE html>/i)?.[0].length ?? 0;
          res.write(body.subarray(0, preamble));
          res.write('<script src="/_seat/storage.js"></script>');
          res.write(body.subarray(preamble));
          if (incoming.readableEnded) res.end();
        }
        incoming.on("data", prefix);
        incoming.once("end", flush);
        return;
      }
      res.writeHead(incoming.statusCode, h);
      incoming.pipe(res);
    });
    out.on("upgrade", (response, peer, initial) => {
      out.setTimeout(0);
      if (!upgrade || res.destroyed || authorized(req) !== seat) {
        peer.destroy();
        res.destroy();
        return;
      }
      const lines = [
        "HTTP/1.1 101 Switching Protocols",
        "Connection: Upgrade",
        "Upgrade: websocket",
      ];
      for (const k of ["sec-websocket-accept", "sec-websocket-protocol"])
        if (response.headers[k]) lines.push(k + ": " + response.headers[k]);
      res.write(lines.join("\r\n") + "\r\n\r\n");
      if (initial.length) res.write(initial);
      if (head.length) peer.write(head);
      seat.connections.add(res);
      res.on("error", () => peer.destroy());
      peer.on("error", () => res.destroy());
      res.once("close", () => {
        seat.connections.delete(res);
        peer.destroy();
      });
      peer.once("close", () => res.destroy());
      res.pipe(peer).pipe(res);
    });
    if (upgrade) out.end();
    else req.pipe(out);
  }
  const listener = http.createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), display-capture=()",
    );
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
    res.setHeader("Content-Security-Policy", frameCsp);
    if (req.url === "/_seat/" && req.method === "GET") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(claimPage);
    }
    const deny = () => {
      if (
        req.method === "GET" &&
        /\btext\/html\b/i.test(req.headers.accept || "")
      ) {
        res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(deniedHtml);
      }
      return res.writeHead(403).end();
    };
    if (req.headers.origin && req.headers.origin !== publicOrigin)
      return deny();
    if (req.url === "/_seat/storage.js" && req.method === "GET") {
      res.setHeader("Content-Type", "text/javascript");
      return res.end(storageScript);
    }
    if (req.url === "/_seat/") {
      expire();
      if (req.method !== "POST" || req.headers.origin !== publicOrigin)
        return deny();
      const seat = [...seats.values()].find(
        (s) =>
          s.ticket &&
          s.expiresAt > now() &&
          safeEqual(req.headers["x-seat"], s.ticket),
      );
      if (!seat) return deny();
      seat.ticket = null;
      seat.key = secret();
      for (const conn of seat.connections) conn.destroy();
      res.setHeader(
        "Set-Cookie",
        cookie +
          "=" +
          seat.key +
          "; Secure; HttpOnly; SameSite=None; Partitioned; Path=/",
      );
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ path: seat.path }));
    }
    if (req.url.startsWith("/_seat/")) return deny();
    const seat = authorized(req);
    if (!seat || !/^\/(?!\/)/.test(req.url)) return deny();
    if (
      config.type === "scribbl" &&
      (req.method === "POST" || req.method === "PUT")
    ) {
      let normPath = "";
      try {
        const decoded = decodeURIComponent(
          new URL(req.url, publicOrigin).pathname,
        ).replace(/\\/g, "/");
        normPath = path.posix.normalize(decoded);
      } catch {
        return deny();
      }
      if (/^\/v1\/lobby\/?$/i.test(normPath)) return deny();
    }
    proxy(req, res, undefined, seat);
  });
  listener.on("upgrade", (req, socket, head) => {
    socket.on("error", () => {});
    const seat = authorized(req);
    if (
      !seat ||
      req.headers.origin !== publicOrigin ||
      req.headers.upgrade?.toLowerCase() !== "websocket" ||
      !/^\/(?!\/)/.test(req.url)
    )
      return socket.destroy();
    proxy(req, socket, head, seat);
  });
  let timer;
  listener.on("listening", () => {
    timer = setInterval(expire, 1000);
    timer.unref();
  });
  listener.on("close", () => clearInterval(timer));
  return {
    ...provider,
    publicOrigin,
    slot: config.slot,
    listener,
    port: config.port,
    shutdown() {
      reset();
      clearInterval(timer);
      if (listener.listening) listener.close();
    },
    restoreSession({ externalId }) {
      if (active && active.id !== externalId)
        throw Error("Conflicting saved table assignments");
      active = { id: externalId };
    },
    async createSession(args) {
      expire();
      if (active)
        throw Object.assign(Error("Dedicated game server occupied"), {
          status: 409,
          code: "occupied",
        });
      active = {};
      try {
        const session = await provider.createSession(args);
        active = { id: session.externalId };
        return session;
      } catch (e) {
        reset();
        throw e;
      }
    },
    async issueLaunch(args) {
      expire();
      if (!args.userId || active?.id !== args.externalId)
        throw Error("Session unavailable");
      const { url, embeddable } = await provider.issueLaunch(args);
      const target = new URL(url);
      if (target.origin !== publicOrigin || active?.id !== args.externalId)
        throw Error("Invalid target");
      const seat = seats.get(args.userId) || { connections: new Set() };
      if (config.type === "scribbl" && !seat.gameCookies) {
        seat.gameCookies = new Map([["lobby-id", args.externalId]]);
        if (args.meta?.owner === args.userId && args.meta.ownerSession)
          seat.gameCookies.set("usersession", args.meta.ownerSession);
      }
      Object.assign(seat, {
        path: target.pathname + target.search + target.hash,
        ticket: secret(),
        expiresAt: now() + 30000,
        until: now() + 45000,
      });
      seats.set(args.userId, seat);
      return {
        url: publicOrigin + "/_seat/#" + seat.ticket,
        expiresAt: seat.expiresAt,
        embeddable,
      };
    },
    async renewParticipants({ externalId, users }) {
      expire();
      if (active?.id !== externalId) return;
      const until = now() + 45000;
      for (const [user, seat] of seats)
        if (users.includes(user)) seat.until = until;
        else revoke(user);
    },
    async revokeParticipant({ externalId, userId }) {
      if (active?.id === externalId) revoke(userId);
      return { ok: true };
    },
    async closeSession(args) {
      if (active?.id === args.externalId) reset();
      return provider.closeSession(args);
    },
  };
};
