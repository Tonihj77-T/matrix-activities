const { createServer } = require("node:http"),
  { readFileSync } = require("node:fs"),
  { DatabaseSync } = require("node:sqlite"),
  { createHash, randomBytes } = require("node:crypto");
const { act, view, check, catalog } = require("./games");
const hash = (x) => createHash("sha256").update(x).digest("hex"),
  secret = () => randomBytes(32).toString("base64url");
function gateway(env, request = fetch) {
  const { ORIGIN, BOT_TOKEN, BOT_ID, HOMESERVER, FRAMES, ROOMS } = env,
    issuers = new Map(Object.entries(JSON.parse(env.ISSUERS)));
  const origins = FRAMES.split(" "),
    allowed = ROOMS.split(" ");
  for (const o of [
    ORIGIN,
    ...origins.filter((o) => o !== "vector://vector"),
    HOMESERVER,
    ...issuers.values(),
  ])
    check(new URL(o).origin === o && o.startsWith("https://"));
  check(BOT_TOKEN && BOT_ID && allowed.every((r) => r.startsWith("!")));
  const db = new DatabaseSync(env.DB || "activities.db");
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS keys(k TEXT PRIMARY KEY,kind TEXT,data TEXT,expiry INTEGER); CREATE TABLE IF NOT EXISTS rooms(room TEXT PRIMARY KEY,data TEXT,expiry INTEGER)",
  );
  function sweep() {
    for (const table of ["keys", "rooms"])
      db.prepare("DELETE FROM " + table + " WHERE expiry<=?").run(Date.now());
  }
  sweep();
  function issue(kind, data, seconds, key = secret()) {
    check(
      db
        .prepare("INSERT OR IGNORE INTO keys VALUES(?,?,?,?)")
        .run(hash(key), kind, JSON.stringify(data), Date.now() + seconds * 1000)
        .changes,
      401,
    );
    return key;
  }
  function lookup(kind, key, consume = false) {
    check(typeof key === "string", 401);
    const row = db
      .prepare("SELECT data FROM keys WHERE k=? AND kind=? AND expiry>?")
      .get(hash(key), kind, Date.now());
    check(row, 401);
    if (consume) db.prepare("DELETE FROM keys WHERE k=?").run(hash(key));
    return JSON.parse(row.data);
  }
  async function get(url, bot = true) {
    const res = await request(url, {
      headers: bot ? { Authorization: "Bearer " + BOT_TOKEN } : {},
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    check(res.ok, res.status === 403 ? 403 : 502);
    return res.json();
  }
  const roomUrl = (r) =>
    HOMESERVER + "/_matrix/client/v3/rooms/" + encodeURIComponent(r);
  const roomCache = new Map();
  async function members(room, fresh = false) {
    let c = roomCache.get(room);
    if (fresh || !c || Date.now() - c.time > 4000) {
      c = {
        time: Date.now(),
        data: get(roomUrl(room) + "/members?membership=join").then(
          ({ chunk }) =>
            new Map(
              chunk
                .filter(
                  (e) =>
                    e.type === "m.room.member" &&
                    e.content.membership === "join" &&
                    e.event_id,
                )
                .map((e) => [e.state_key, e.event_id]),
            ),
        ),
      };
      roomCache.set(room, c);
    }
    const m = await c.data;
    check(m.has(BOT_ID), 403);
    return m;
  }
  const login = (data) => ({ token: issue("session", data, 3600), ...data });
  async function requirePlainRoom(room) {
    const encryption = await request(
      roomUrl(room) + "/state/m.room.encryption",
      {
        redirect: "error",
        headers: { Authorization: "Bearer " + BOT_TOKEN },
        signal: AbortSignal.timeout(5000),
      },
    );
    check(
      encryption.status === 404 &&
        (await encryption.json()).errcode === "M_NOT_FOUND",
      412,
    );
  }
  const notices = env.ROOM_NOTICES === "true";
  const pending = new Set();
  const titles = {
    eights: "Wilde Acht",
    connect4: "Vier in einer Reihe",
    chess: "Schach",
    reversi: "Reversi",
    oldmaid: "Jokerjagd",
  };
  function announced(room, id) {
    return !!db
      .prepare("SELECT 1 FROM keys WHERE k=? AND kind='notice' AND expiry>?")
      .get(hash("notice:" + room + ":" + id), Date.now());
  }
  async function announce(room, user, t, b, key) {
    check(notices && t?.players[0] === user, 403);
    check(t.id === b.id && !t.state && t.revision === b.revision, 409);
    if (announced(room, t.id)) return {};
    check(!pending.has(room), 429);
    pending.add(room);
    try {
      const rate = hash("notice-rate:" + room);
      check(
        !db
          .prepare("SELECT 1 FROM keys WHERE k=? AND expiry>?")
          .get(rate, Date.now()),
        429,
      );
      await requirePlainRoom(room);
      const powers = await get(roomUrl(room) + "/state/m.room.power_levels");
      const threshold =
        powers.events?.["m.room.message"] ?? powers.events_default ?? 0;
      check(
        [user, BOT_ID].every(
          (id) =>
            (powers.users?.[id] ?? powers.users_default ?? 0) >= threshold,
        ),
        422,
      );
      lookup("session", key);
      const active = db
        .prepare("SELECT data FROM rooms WHERE room=? AND expiry>?")
        .get(room, Date.now());
      check(active && active.data === JSON.stringify(t), 409);
      const link = new URL("/", ORIGIN);
      link.searchParams.set("roomId", room);
      const sent = await request(
        roomUrl(room) + "/send/m.room.message/activities-" + t.id,
        {
          method: "PUT",
          redirect: "error",
          signal: AbortSignal.timeout(6000),
          headers: {
            Authorization: "Bearer " + BOT_TOKEN,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            msgtype: "m.notice",
            body: "Matrix Activities · " + titles[t.game] + " · " + link.href,
            "m.mentions": {},
          }),
        },
      );
      check(sent.ok, 502);
      db.prepare("INSERT OR REPLACE INTO keys VALUES(?,?,?,?)").run(
        rate,
        "notice",
        "{}",
        Date.now() + 60000,
      );
      issue("notice", {}, 86400, "notice:" + room + ":" + t.id);
      return {};
    } finally {
      pending.delete(room);
    }
  }
  async function api(action, b, key) {
    if (action === "openid" || action === "challenge") {
      const { room, user } = b;
      check(
        allowed.includes(room) &&
          typeof user === "string" &&
          /^@[^:]+:.+$/.test(user),
        403,
      );
      if (action === "openid") {
        const base = issuers.get(user.slice(user.indexOf(":") + 1));
        check(
          base &&
            typeof b.access_token === "string" &&
            b.access_token.length > 0,
          401,
        );
        const profile = await get(
          base +
            "/_matrix/federation/v1/openid/userinfo?access_token=" +
            encodeURIComponent(b.access_token),
          false,
        );
        check(profile.sub === user, 401);
        issue("used", {}, 86400, b.access_token);
      }
      const join = (await members(room)).get(user);
      check(join, 403);
      if (action === "openid") return login({ user, room, join });
      await requirePlainRoom(room);
      const command = "!activities " + secret().slice(0, 22);
      return {
        command,
        proof: issue("proof", { command, user, room, join }, 120),
      };
    }
    if (action === "confirm") {
      const { command, user, room, join } = lookup("proof", b.proof);
      const filter = encodeURIComponent(
        JSON.stringify({ types: ["m.room.message"], senders: [user] }),
      );
      const { chunk } = await get(
        roomUrl(room) + "/messages?dir=b&limit=10&filter=" + filter,
      );
      check(
        chunk.some(
          (e) =>
            e.sender === user &&
            e.type === "m.room.message" &&
            e.content.body === command,
        ),
        409,
      );
      check((await members(room)).get(user) === join, 403);
      lookup("proof", b.proof, true);
      return login({ user, room, join });
    }
    if (action === "redeem") {
      const { source, ...data } = lookup("handoff", b.code, true);
      check((await members(data.room, true)).get(data.user) === data.join, 403);
      check(
        db
          .prepare(
            "SELECT 1 FROM keys WHERE k=? AND kind='session' AND expiry>?",
          )
          .get(source, Date.now()),
        401,
      );
      return login(data);
    }
    const data = lookup("session", key),
      { user, room, join } = data;
    if (action === "logout") {
      lookup("session", key, true);
      return {};
    }
    let moderator = false;
    if (action === "close") {
      const p = await get(roomUrl(room) + "/state/m.room.power_levels");
      moderator = (p.users?.[user] ?? p.users_default ?? 0) >= (p.kick ?? 50);
    }
    const m = await members(room, action !== "status");
    lookup("session", key);
    check(m.get(user) === join, 403);
    if (action === "handoff")
      return { code: issue("handoff", { ...data, source: hash(key) }, 60) };
    const row = db
      .prepare("SELECT data FROM rooms WHERE room=? AND expiry>?")
      .get(room, Date.now());
    let t = row ? JSON.parse(row.data) : null;
    if (t && t.players.some((u, i) => m.get(u) !== t.joins[i])) {
      db.prepare("DELETE FROM rooms WHERE room=?").run(room);
      t = null;
    }
    if (action === "announce") return announce(room, user, t, b, key);
    if (action !== "status") {
      t = act(t, user, { ...b, action }, moderator);
      if (t) {
        t.joins = t.players.map((u) => m.get(u));
        db.prepare("INSERT OR REPLACE INTO rooms VALUES(?,?,?)").run(
          room,
          JSON.stringify(t),
          Date.now() + 7200000,
        );
      } else db.prepare("DELETE FROM rooms WHERE room=?").run(room);
    }
    if (t) delete t.joins;
    return {
      user,
      room,
      catalog,
      table: view(t, user),
      canAnnounce: !!(
        notices &&
        t &&
        !t.state &&
        t.players[0] === user &&
        !announced(room, t.id)
      ),
    };
  }
  const limits = new Map();
  const timer = setInterval(() => {
    limits.clear();
    sweep();
  }, 60000);
  timer.unref();
  const server = createServer({ requestTimeout: 10000 }, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), display-capture=()",
    );
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors " +
        FRAMES,
    );
    try {
      const route = req.url.split("?")[0];
      const path = route === "/widget" ? "/" : route;
      if (req.method === "GET") {
        if (path === "/health") return res.end("ok");
        const mime = new Map([
          ["/", "text/html"],
          ["/app.js", "text/javascript"],
          ["/style.css", "text/css"],
        ]).get(path);
        check(mime, 404);
        res.setHeader("Content-Type", mime + "; charset=utf-8");
        return res.end(
          readFileSync(
            __dirname + "/public" + (path === "/" ? "/index.html" : path),
          ),
        );
      }
      check(
        req.method === "POST" &&
          req.headers.origin === ORIGIN &&
          req.headers["content-type"] === "application/json",
        403,
      );
      const action = path.match(/^\/api\/v1\/([a-z]+)$/)?.[1];
      check(action, 404);
      const key = req.headers.authorization?.replace(/^Bearer /, "");
      const auth = ["openid", "challenge", "confirm", "redeem"].includes(
        action,
      );
      const bucket = auth
        ? "auth:" + req.socket.remoteAddress
        : "api:" + req.socket.remoteAddress;
      const count = (limits.get(bucket) || 0) + 1;
      limits.set(bucket, count);
      check(count <= (auth ? 60 : 3000), 429);
      let raw = "";
      req.setEncoding("utf8");
      for await (const s of req) {
        raw += s;
        check(raw.length <= 8192, 413);
      }
      let b;
      try {
        b = JSON.parse(raw);
      } catch {
        check(false);
      }
      check(b && typeof b === "object");
      const result = await api(action, b, key);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    } catch (e) {
      res.writeHead(e.status || 503);
      res.end("{}");
    }
  });
  server.on("close", () => {
    clearInterval(timer);
    db.close();
  });
  return server;
}
module.exports = gateway;
if (require.main === module) gateway(process.env).listen(3000);
