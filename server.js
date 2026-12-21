const { createServer } = require("node:http"),
  { readFileSync } = require("node:fs"),
  { DatabaseSync } = require("node:sqlite"),
  { createHash, randomBytes } = require("node:crypto");
const { runtime } = require("./games");
const { loadProviders } = require("./providers/loader");
const { createDiscovery } = require("./discovery");

const hash = (x) => createHash("sha256").update(x).digest("hex"),
  secret = () => randomBytes(32).toString("base64url");

function parseHttpsOrigins(raw) {
  return (raw || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((o) => {
      const u = new URL(o);
      if (u.origin !== o || u.protocol !== "https:")
        throw Object.assign(new Error("Invalid HTTPS origin: " + o), {
          status: 400,
        });
      return o;
    });
}

function gateway(env, request = fetch, options = {}) {
  const { ORIGIN, BOT_TOKEN, BOT_ID, HOMESERVER, FRAMES, ROOMS } = env;
  const providers = options.providers || loadProviders(env, request);
  const games = runtime(providers);
  const { act, view, summary, removeDepartedMembers, check, registry } = games;
  const discovery = createDiscovery(env, {
    request,
    ...(options.discovery || {}),
  });

  const origins = FRAMES.split(" ").filter(Boolean),
    allowed = ROOMS.split(" ").filter(Boolean);
  for (const o of [
    ORIGIN,
    ...origins.filter((o) => o !== "vector://vector"),
    HOMESERVER,
  ])
    check(new URL(o).origin === o && o.startsWith("https://"));
  check(
    BOT_TOKEN &&
      BOT_ID &&
      allowed.length > 0 &&
      allowed.every((r) => r.startsWith("!")),
  );

  const callOrigins = parseHttpsOrigins(env.CALL_ORIGINS);
  let callUrl = null;
  if (env.CALL_URL) {
    const parsedCall = new URL(env.CALL_URL);
    check(parsedCall.protocol === "https:");
    if (!callOrigins.includes(parsedCall.origin))
      callOrigins.push(parsedCall.origin);
    callUrl = parsedCall.href;
  }

  const maxTables = Math.min(
    32,
    Math.max(1, Number(env.MAX_TABLES_PER_ROOM) || 8),
  );

  const frameSrcList = [
    "'self'",
    ...new Set([...registry.frameOrigins, ...callOrigins]),
  ];
  const permissionsPolicy = callOrigins.length
    ? ["camera", "microphone", "display-capture"]
        .map(
          (feat) =>
            `${feat}=(self ${callOrigins.map((o) => `"${o}"`).join(" ")})`,
        )
        .join(", ")
    : "camera=(), microphone=(), display-capture=()";

  const db = new DatabaseSync(env.DB || "activities.db");
  db.exec(
    `PRAGMA journal_mode=WAL;
     CREATE TABLE IF NOT EXISTS keys(k TEXT PRIMARY KEY, kind TEXT, data TEXT, expiry INTEGER);
     CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, room TEXT NOT NULL, data TEXT NOT NULL, expiry INTEGER NOT NULL);
     CREATE INDEX IF NOT EXISTS idx_sessions_room ON sessions(room, expiry);`,
  );

  // Migrate any legacy single-table rows from old `rooms` table cleanly.
  const hasLegacy = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rooms'")
    .get();
  if (hasLegacy) {
    const legacyRows = db
      .prepare("SELECT room, data, expiry FROM rooms WHERE expiry>?")
      .all(Date.now());
    for (const r of legacyRows) {
      try {
        const parsed = JSON.parse(r.data);
        if (parsed?.id) {
          db.prepare(
            "INSERT OR IGNORE INTO sessions(id, room, data, expiry) VALUES(?,?,?,?)",
          ).run(parsed.id, r.room, r.data, r.expiry);
        }
      } catch {
        // Ignore corrupt legacy rows.
      }
    }
    db.exec("DROP TABLE rooms");
  }

  function sweep() {
    for (const table of ["keys", "sessions"])
      db.prepare("DELETE FROM " + table + " WHERE expiry<=?").run(Date.now());
  }
  sweep();

  // Trigger non-blocking initial remote catalog discovery when remote providers exist.
  if (registry.providers.some((p) => typeof p.discoverGames === "function")) {
    registry.refresh().catch(() => null);
  }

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

  function announced(room, id) {
    return !!db
      .prepare("SELECT 1 FROM keys WHERE k=? AND kind='notice' AND expiry>?")
      .get(hash("notice:" + room + ":" + id), Date.now());
  }

  function loadRoomSessions(room) {
    return db
      .prepare(
        "SELECT id, data FROM sessions WHERE room=? AND expiry>? ORDER BY rowid ASC",
      )
      .all(room, Date.now())
      .map((row) => JSON.parse(row.data));
  }

  function saveSession(room, t) {
    db.prepare(
      "INSERT OR REPLACE INTO sessions(id, room, data, expiry) VALUES(?,?,?,?)",
    ).run(t.id, room, JSON.stringify(t), Date.now() + 7200000);
  }

  function deleteSession(room, id) {
    db.prepare("DELETE FROM sessions WHERE id=? AND room=?").run(id, room);
  }

  async function reconcileRoom(room, memberMap) {
    const activeSet = new Set(memberMap.keys());
    const list = loadRoomSessions(room);
    const alive = [];
    for (const t of list) {
      const beforePlayers = [...t.players];
      const updated = removeDepartedMembers(t, activeSet);
      if (!updated) {
        deleteSession(room, t.id);
        if (t.remote?.started) {
          const adapter = registry.get(t.game);
          adapter?.provider
            .closeSession({
              sessionId: t.id,
              externalId: t.remote.externalId,
            })
            .catch(() => null);
        }
        continue;
      }
      if (updated.revision !== t.revision) {
        saveSession(room, updated);
        if (t.remote?.started) {
          const adapter = registry.get(t.game);
          for (const u of beforePlayers) {
            if (!activeSet.has(u)) {
              adapter?.provider
                .revokeParticipant({
                  sessionId: t.id,
                  externalId: t.remote.externalId,
                  userId: u,
                })
                .catch(() => null);
            }
          }
        }
      }
      alive.push(updated);
    }
    return alive;
  }

  async function announce(room, user, t, b, key) {
    const host = t?.host || t?.players?.[0];
    check(notices && host === user, 403);
    check(
      t.id === b.id &&
        !t.state &&
        !t.remote?.started &&
        t.revision === b.revision,
      409,
    );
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
        .prepare("SELECT data FROM sessions WHERE id=? AND room=? AND expiry>?")
        .get(t.id, room, Date.now());
      check(active && active.data === JSON.stringify(t), 409);
      const link = new URL("/", ORIGIN);
      link.searchParams.set("roomId", room);
      const gameEntry = games.catalog.find((g) => g.id === t.game);
      check(gameEntry, 409);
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
            body:
              "Matrix Activities · " + gameEntry.title.de + " · " + link.href,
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
        const serverName = user.slice(user.indexOf(":") + 1);
        const base = await discovery.resolve(serverName);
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

    if (action === "providers") {
      if (b.refresh) await registry.refresh();
      return {
        providers: await registry.health(),
        catalog: games.catalog,
      };
    }

    let roomSessions = await reconcileRoom(room, m);
    let selected =
      (b.id ? roomSessions.find((s) => s.id === b.id) : null) || null;

    if (action === "announce") return announce(room, user, selected, b, key);

    if (action === "launch") {
      check(selected && selected.remote?.started, 409);
      const adapter = registry.get(selected.game);
      check(adapter && adapter.entry.kind === "remote", 400);
      const seat = selected.players.indexOf(user);
      check(seat >= 0, 403);
      return adapter.provider.issueLaunch({
        sessionId: selected.id,
        externalId: selected.remote.externalId,
        gameId: selected.game,
        userId: user,
        seat,
        role:
          (selected.host || selected.players[0]) === user ? "host" : "player",
        meta: selected.remote.meta,
      });
    }

    if (action === "create") {
      check(roomSessions.length < maxTables, 409);
      const created = act(null, user, { ...b, action: "create" }, moderator);
      saveSession(room, created);
      roomSessions = [...roomSessions, created];
      selected = created;
    } else if (action !== "status") {
      check(selected, 409);
      let extra = {};
      const adapter = registry.get(selected.game);
      check(adapter, 503);

      if (action === "start" && adapter.entry.kind === "remote") {
        check(
          (selected.host || selected.players[0]) === user &&
            !selected.remote?.started &&
            selected.players.length >= adapter.entry.min &&
            selected.revision === b.revision,
          403,
        );
        extra.remote = await adapter.provider.createSession({
          sessionId: selected.id,
          roomId: room,
          gameId: selected.game,
          hostUser: user,
          players: selected.players,
          options: b.options || {},
        });
      }

      const prevRemote = selected.remote;
      const next = act(selected, user, { ...b, ...extra, action }, moderator);
      if (next) {
        saveSession(room, next);
        roomSessions = roomSessions.map((s) => (s.id === next.id ? next : s));
        selected = next;
        if (action === "leave" && prevRemote?.started) {
          adapter.provider
            .revokeParticipant({
              sessionId: selected.id,
              externalId: prevRemote.externalId,
              userId: user,
            })
            .catch(() => null);
        }
      } else {
        deleteSession(room, selected.id);
        roomSessions = roomSessions.filter((s) => s.id !== selected.id);
        if (prevRemote?.started) {
          adapter.provider
            .closeSession({
              sessionId: selected.id,
              externalId: prevRemote.externalId,
            })
            .catch(() => null);
        }
        selected = null;
      }
    } else if (!selected && !b.lobby) {
      // Backwards-compatible default selection when caller did not specify a table id:
      // pick the user's active table, or the sole open table in the room.
      selected =
        roomSessions.find(
          (s) => s.players.includes(user) && !(s.left || []).includes(user),
        ) || (roomSessions.length === 1 ? roomSessions[0] : null);
    }

    const host = selected ? selected.host || selected.players[0] : null;
    return {
      user,
      room,
      catalog: games.catalog,
      tables: roomSessions.map((s) => summary(s, user)),
      table: view(selected, user),
      canAnnounce: !!(
        notices &&
        selected &&
        !selected.state &&
        !selected.remote?.started &&
        host === user &&
        !announced(room, selected.id)
      ),
      config: {
        maxTables,
        callUrl,
        callOrigins,
        discoveryMode: discovery.mode,
      },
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
    res.setHeader("Permissions-Policy", permissionsPolicy);
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-src " +
        frameSrcList.join(" ") +
        "; frame-ancestors " +
        FRAMES,
    );
    try {
      const route = req.url.split("?")[0];
      const path = route === "/widget" || route === "/call" ? "/" : route;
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
