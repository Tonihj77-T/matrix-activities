const { createServer } = require("node:http"),
  { readFileSync } = require("node:fs"),
  { isIP } = require("node:net"),
  { DatabaseSync } = require("node:sqlite"),
  { createHash, randomBytes } = require("node:crypto");
const { runtime } = require("./games");
const { loadProviders } = require("./providers/loader");
const { createDiscovery } = require("./discovery");

const hash = (x) => createHash("sha256").update(x).digest("hex"),
  secret = () => randomBytes(32).toString("base64url");

function normalizeLimitIp(rawIp) {
  if (typeof rawIp !== "string") return "unknown";
  const ip = rawIp.trim().split("%")[0];
  const kind = isIP(ip);
  if (kind === 4) return ip;
  if (kind !== 6) return ip || "unknown";
  let work = ip.toLowerCase();
  const lastColon = work.lastIndexOf(":");
  const tail = work.slice(lastColon + 1);
  if (tail.includes(".") && isIP(tail) === 4) {
    const octets = tail.split(".").map(Number);
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    work = work.slice(0, lastColon + 1) + hi + ":" + lo;
  }
  const halves = work.split("::");
  let groups;
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(":") : [];
    const right = halves[1] ? halves[1].split(":") : [];
    const missing = Math.max(0, 8 - left.length - right.length);
    groups = [...left, ...Array(missing).fill("0"), ...right];
  } else {
    groups = work.split(":");
  }
  groups = groups.map((g) => g.padStart(4, "0"));
  if (
    groups.length === 8 &&
    groups.slice(0, 5).every((g) => g === "0000") &&
    groups[5] === "ffff"
  ) {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
  }
  return groups.slice(0, 4).join(":") + "::/64";
}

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

function isRtcMembershipLive(obj, originTs, now) {
  if (obj.expires_ts !== undefined && obj.expires_ts !== null) {
    const abs = Number(obj.expires_ts);
    return Number.isFinite(abs) && abs > now;
  }
  if (obj.expires !== undefined && obj.expires !== null) {
    const rel = Number(obj.expires);
    const base = Number(originTs);
    if (!Number.isFinite(rel) || rel <= 0) return false;
    // Some clients send relative duration (ms); treat >=1e12 as absolute epoch ms defensively.
    if (rel >= 1e12) return rel > now;
    return Number.isFinite(base) && base > 0 && base + rel > now;
  }
  return false;
}

function extractRtcUser(ev) {
  if (typeof ev.sender === "string" && ev.sender.startsWith("@")) {
    return ev.sender;
  }
  if (typeof ev.state_key === "string") {
    return (
      ev.state_key.match(/^_?(@[^:]+:[^_]+)/)?.[1] ||
      ev.state_key.replace(/^_/, "").split("_")[0]
    );
  }
  return "";
}

function extractRtcParticipants(events, now = Date.now()) {
  const participants = new Set();
  if (!Array.isArray(events)) return [];
  for (const ev of events) {
    if (
      ev?.type !== "org.matrix.msc3401.call.member" &&
      ev?.type !== "m.call.member"
    )
      continue;
    const c = ev.content;
    if (!c || typeof c !== "object" || Object.keys(c).length === 0) continue;
    if (Array.isArray(c.memberships)) {
      const hasLive = c.memberships.some(
        (m) =>
          m &&
          typeof m === "object" &&
          isRtcMembershipLive(m, ev.origin_server_ts, now),
      );
      if (hasLive) {
        const uid = extractRtcUser(ev);
        if (uid.startsWith("@")) participants.add(uid);
      }
      continue;
    }
    if (c.application === "m.call" || c.focus_active || c.foci_preferred) {
      if (isRtcMembershipLive(c, ev.origin_server_ts, now)) {
        const uid = extractRtcUser(ev);
        if (uid.startsWith("@")) participants.add(uid);
      }
    }
  }
  return [...participants];
}

function gateway(env, request = fetch, options = {}) {
  const { ORIGIN, BOT_TOKEN, BOT_ID, HOMESERVER, FRAMES, ROOMS } = env;
  const providers = options.providers || loadProviders(env, request);
  const games = runtime(providers);
  const { act, view, summary, removeDepartedMembers, check, registry } = games;
  const discovery = createDiscovery(env, {
    request: request === fetch ? null : request,
    ...(options.discovery || {}),
  });

  const origins = FRAMES.split(" ").filter(Boolean);
  const allowAllRooms = String(ROOMS || "").trim() === "*";
  const allowed = allowAllRooms
    ? []
    : String(ROOMS || "")
        .split(" ")
        .filter(Boolean);
  for (const o of [
    ORIGIN,
    ...origins.filter((o) => o !== "vector://vector"),
    HOMESERVER,
  ])
    check(new URL(o).origin === o && o.startsWith("https://"));
  check(
    BOT_TOKEN &&
      BOT_ID &&
      (allowAllRooms ||
        (allowed.length > 0 && allowed.every((r) => r.startsWith("!")))),
  );
  const isRoomAllowed = (room) =>
    typeof room === "string" &&
    room.startsWith("!") &&
    (allowAllRooms || allowed.includes(room));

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
  const trustProxy = env.TRUST_PROXY === "true";
  const autoAcceptInvites = env.AUTO_ACCEPT_INVITES === "true";
  const botServer = BOT_ID.slice(BOT_ID.indexOf(":") + 1).toLowerCase();
  const inviteServers = (env.INVITE_SERVERS || botServer)
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  const isInviterAllowed = (sender) => {
    if (typeof sender !== "string" || !/^@[^:\s]+:[^\s]+$/.test(sender))
      return false;
    const colon = sender.indexOf(":");
    const server = sender.slice(colon + 1).toLowerCase();
    return inviteServers.some((pattern) => {
      if (pattern === "*") return true;
      if (pattern.startsWith("*.")) {
        const suffix = pattern.slice(1);
        return server.endsWith(suffix) && server.length > suffix.length;
      }
      return server === pattern;
    });
  };

  for (const p of providers.flatMap((p) => p.slots ?? [p])) {
    if (typeof p.frameOrigins === "function") {
      check(
        p.frameOrigins().every((origin) => origin !== ORIGIN),
        400,
      );
    }
  }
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
     PRAGMA busy_timeout=5000;
     CREATE TABLE IF NOT EXISTS keys(k TEXT PRIMARY KEY, kind TEXT, data TEXT, expiry INTEGER);
     CREATE INDEX IF NOT EXISTS idx_keys_expiry ON keys(expiry);
     CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, room TEXT NOT NULL, data TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, expiry INTEGER NOT NULL);
     CREATE INDEX IF NOT EXISTS idx_sessions_room ON sessions(room, expiry);`,
  );

  // Upgrade existing sessions table if revision column is missing.
  const cols = db
    .prepare("PRAGMA table_info(sessions)")
    .all()
    .map((c) => c.name);
  if (!cols.includes("revision")) {
    db.exec(
      "ALTER TABLE sessions ADD COLUMN revision INTEGER NOT NULL DEFAULT 0",
    );
    for (const row of db.prepare("SELECT id, data FROM sessions").all()) {
      try {
        const rev = Number(JSON.parse(row.data)?.revision) || 0;
        db.prepare("UPDATE sessions SET revision=? WHERE id=?").run(
          rev,
          row.id,
        );
      } catch {
        // ignore
      }
    }
  }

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
            "INSERT OR IGNORE INTO sessions(id, room, data, revision, expiry) VALUES(?,?,?,?,?)",
          ).run(
            parsed.id,
            r.room,
            r.data,
            Number(parsed.revision) || 0,
            r.expiry,
          );
        }
      } catch {
        // Ignore corrupt legacy rows.
      }
    }
    db.exec("DROP TABLE rooms");
  }

  function providerFor(t) {
    if (!t) return null;
    return (
      registry.get(t.game)?.provider ||
      (t.provider ? registry.getProvider(t.provider) : null)
    );
  }

  function sweep() {
    const now = Date.now();
    db.prepare("DELETE FROM keys WHERE expiry<=?").run(now);
    const expired = db
      .prepare("DELETE FROM sessions WHERE expiry<=? RETURNING data")
      .all(now);
    for (const row of expired) {
      let t;
      try {
        t = JSON.parse(row.data);
      } catch {
        continue;
      }
      if (t?.remote?.started)
        providerFor(t)
          ?.closeSession?.({
            sessionId: t.id,
            externalId: t.remote.externalId,
          })
          .catch(() => null);
    }
  }
  sweep();
  // Reserve persisted assignments synchronously before any new table can start.
  // Browser cookies and tickets deliberately remain process-local.
  for (const row of db
    .prepare(
      "SELECT data FROM sessions WHERE json_extract(data,'$.remote.started')=1",
    )
    .iterate()) {
    try {
      const t = JSON.parse(row.data);
      providerFor(t)?.restoreSession?.(t.remote);
    } catch {
      console.warn(
        "Skipped restoring a saved remote session due to invalid data or missing slot.",
      );
    }
  }

  const hasDiscoverable = registry.providers.some(
    (p) => typeof p.discoverGames === "function",
  );
  let discoverTimer = null;
  if (hasDiscoverable) {
    const refreshPending = () => {
      if (
        registry.providers.some(
          (p) =>
            typeof p.discoverGames === "function" && p.listGames().length === 0,
        )
      ) {
        registry.refresh().catch(() => null);
      }
    };
    registry.refresh().catch(() => null);
    discoverTimer = setInterval(refreshPending, 30000);
    discoverTimer.unref();
  }

  function authFail(status = 401) {
    throw Object.assign(new Error("Auth rejected"), { status, auth: true });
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
    if (typeof key !== "string") authFail(401);
    const row = consume
      ? db
          .prepare(
            "DELETE FROM keys WHERE k=? AND kind=? AND expiry>? RETURNING data",
          )
          .get(hash(key), kind, Date.now())
      : db
          .prepare("SELECT data FROM keys WHERE k=? AND kind=? AND expiry>?")
          .get(hash(key), kind, Date.now());
    if (!row) authFail(401);
    return JSON.parse(row.data);
  }

  const MAX_MATRIX_BYTES = 4 * 1024 * 1024;
  async function readBoundedJson(res, maxBytes = MAX_MATRIX_BYTES) {
    if (!res.body || typeof res.body.getReader !== "function") {
      const text = await res.text();
      check(Buffer.byteLength(text, "utf8") <= maxBytes, 502);
      return JSON.parse(text);
    }
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => null);
          check(false, 502);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }

  async function get(url, bot = true) {
    const res = await request(url, {
      headers: bot ? { Authorization: "Bearer " + BOT_TOKEN } : {},
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      await res.body?.cancel?.().catch(() => null);
      check(false, res.status === 403 ? 403 : 502);
    }
    return readBoundedJson(res);
  }

  const roomUrl = (r) =>
    HOMESERVER + "/_matrix/client/v3/rooms/" + encodeURIComponent(r);
  const MAX_CACHE = 512;
  const roomCache = new Map();
  function setBounded(map, k, v) {
    if (map.has(k)) map.delete(k);
    else if (map.size >= MAX_CACHE) map.delete(map.keys().next().value);
    map.set(k, v);
  }

  async function members(room, fresh = false) {
    let c = roomCache.get(room);
    if (fresh || !c || Date.now() - c.time > 4000) {
      const entry = {
        time: Date.now(),
        data: get(roomUrl(room) + "/members?membership=join")
          .then(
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
          )
          .catch((err) => {
            if (roomCache.get(room) === entry) roomCache.delete(room);
            throw err;
          }),
      };
      c = entry;
      setBounded(roomCache, room, c);
    }
    const m = await c.data;
    if (!m.has(BOT_ID)) authFail(403);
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
    if (encryption.ok) {
      await encryption.body?.cancel?.().catch(() => null);
      check(false, 412);
    }
    if (encryption.status === 404) {
      const body = await readBoundedJson(encryption, 65536).catch(() => null);
      check(body?.errcode === "M_NOT_FOUND", 502);
      return;
    }
    await encryption.body?.cancel?.().catch(() => null);
    check(false, 502);
  }

  const notices = env.ROOM_NOTICES === "true";
  const pending = new Set();
  const startingTables = new Set();
  let healthCache = { time: 0, data: null };
  let lastRefreshTime = 0;

  const roomVersions = new Map();
  const roomWaiters = new Map();
  const sessionWaiters = new Map();
  const modCache = new Map();

  function getRoomVersion(room) {
    return roomVersions.get(room) || 0;
  }

  function notifyRoom(room) {
    const next = getRoomVersion(room) + 1;
    setBounded(roomVersions, room, next);
    const waiters = roomWaiters.get(room);
    if (!waiters || waiters.size === 0) return;
    roomWaiters.delete(room);
    for (const finish of [...waiters]) finish(true);
  }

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

  function loadSession(room, id) {
    const row = db
      .prepare("SELECT data FROM sessions WHERE id=? AND room=? AND expiry>?")
      .get(id, room, Date.now());
    return row ? JSON.parse(row.data) : null;
  }

  function insertSession(room, t) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const { n } = db
        .prepare("SELECT count(*) AS n FROM sessions WHERE room=? AND expiry>?")
        .get(room, Date.now());
      if (n >= maxTables) {
        throw Object.assign(new Error("Room table limit reached"), {
          status: 409,
          code: "room_full",
        });
      }
      db.prepare(
        "INSERT INTO sessions(id, room, data, revision, expiry) VALUES(?,?,?,?,?)",
      ).run(t.id, room, JSON.stringify(t), t.revision, Date.now() + 7200000);
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Transaction already rolled back by SQLite.
      }
      throw err;
    }
  }

  function updateSession(room, t, expectedRevision) {
    const res = db
      .prepare(
        "UPDATE sessions SET data=?, revision=?, expiry=? WHERE id=? AND room=? AND revision=?",
      )
      .run(
        JSON.stringify(t),
        t.revision,
        Date.now() + 7200000,
        t.id,
        room,
        expectedRevision,
      );
    check(res.changes === 1, 409);
  }

  function deleteSession(room, id, expectedRevision = null) {
    if (expectedRevision !== null) {
      const res = db
        .prepare("DELETE FROM sessions WHERE id=? AND room=? AND revision=?")
        .run(id, room, expectedRevision);
      check(res.changes === 1, 409);
    } else {
      db.prepare("DELETE FROM sessions WHERE id=? AND room=?").run(id, room);
    }
  }

  // Synchronous room reconciliation prevents async microtask lost-update windows.
  function reconcileRoom(room, memberMap) {
    const activeSet = new Set(memberMap.keys());
    const list = loadRoomSessions(room);
    const alive = [];
    for (const t of list) {
      const beforeRev = t.revision;
      const beforePlayers = [...t.players];
      const updated = removeDepartedMembers(t, activeSet);
      if (!updated) {
        const del = db
          .prepare("DELETE FROM sessions WHERE id=? AND room=? AND revision=?")
          .run(t.id, room, beforeRev);
        if (del.changes === 1) {
          notifyRoom(room);
          if (t.remote?.started) {
            providerFor(t)
              ?.closeSession?.({
                sessionId: t.id,
                externalId: t.remote.externalId,
              })
              .catch(() => null);
          }
        } else {
          const fresh = loadSession(room, t.id);
          if (fresh) alive.push(fresh);
        }
        continue;
      }
      if (updated.revision !== beforeRev) {
        const res = db
          .prepare(
            "UPDATE sessions SET data=?, revision=?, expiry=? WHERE id=? AND room=? AND revision=?",
          )
          .run(
            JSON.stringify(updated),
            updated.revision,
            Date.now() + 7200000,
            updated.id,
            room,
            beforeRev,
          );
        if (res.changes === 1) {
          notifyRoom(room);
          if (t.remote?.started) {
            const remoteProvider = providerFor(t);
            for (const u of beforePlayers) {
              if (!activeSet.has(u)) {
                remoteProvider
                  ?.revokeParticipant?.({
                    sessionId: t.id,
                    externalId: t.remote.externalId,
                    userId: u,
                  })
                  .catch(() => null);
              }
            }
          }
          alive.push(updated);
        } else {
          const fresh = loadSession(room, t.id);
          if (fresh) alive.push(fresh);
        }
        continue;
      }
      alive.push(updated);
    }
    return alive;
  }

  async function isModerator(room, user, fresh = false) {
    const cacheKey = room + "\0" + user;
    const cached = modCache.get(cacheKey);
    if (!fresh && cached && Date.now() - cached.time < 10000) return cached.val;
    try {
      const res = await request(roomUrl(room) + "/state/m.room.power_levels", {
        headers: { Authorization: "Bearer " + BOT_TOKEN },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        await res.body?.cancel?.().catch(() => null);
        return false;
      }
      const p = await readBoundedJson(res);
      const val = (p.users?.[user] ?? p.users_default ?? 0) >= (p.kick ?? 50);
      setBounded(modCache, cacheKey, { time: Date.now(), val });
      return val;
    } catch {
      return false;
    }
  }

  function validateLaunchResult(launch, provider) {
    let parsed;
    try {
      parsed = new URL(launch?.url);
    } catch {
      throw Object.assign(new Error("Invalid launch URL"), { status: 502 });
    }
    check(parsed.protocol === "https:", 502);
    const allowedOrigins =
      typeof provider.frameOrigins === "function"
        ? provider.frameOrigins()
        : [];
    const embeddable =
      Boolean(launch.embeddable) && allowedOrigins.includes(parsed.origin);
    return {
      url: parsed.href,
      embeddable,
      expiresAt: launch.expiresAt || null,
    };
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
      let powers = {};
      const powersRes = await request(
        roomUrl(room) + "/state/m.room.power_levels",
        {
          headers: { Authorization: "Bearer " + BOT_TOKEN },
          redirect: "error",
          signal: AbortSignal.timeout(5000),
        },
      );
      if (powersRes.ok) {
        powers = await readBoundedJson(powersRes);
      } else if (powersRes.status !== 404) {
        await powersRes.body?.cancel?.().catch(() => null);
        check(false, powersRes.status === 403 ? 403 : 502);
      } else {
        await powersRes.body?.cancel?.().catch(() => null);
      }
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
      link.searchParams.set("tableId", t.id);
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
      await sent.body?.cancel?.().catch(() => null);
      check(sent.ok, 502);
      db.prepare("INSERT OR REPLACE INTO keys VALUES(?,?,?,?)").run(
        rate,
        "notice",
        "{}",
        Date.now() + 60000,
      );
      issue("notice", {}, 86400, "notice:" + room + ":" + t.id);
      notifyRoom(room);
      return {};
    } finally {
      pending.delete(room);
    }
  }

  async function api(action, b, key, res = null) {
    if (action === "openid" || action === "challenge") {
      const { room, user } = b;
      check(
        isRoomAllowed(room) &&
          typeof user === "string" &&
          /^@[^:\s]+:[^\s]+$/.test(user),
        403,
      );
      if (action === "openid") {
        check(
          typeof b.access_token === "string" && b.access_token.length > 0,
          401,
        );
        const join = (await members(room)).get(user);
        if (!join) authFail(403);
        const used = db
          .prepare("SELECT 1 FROM keys WHERE k=? AND kind='used' AND expiry>?")
          .get(hash("used:" + b.access_token), Date.now());
        if (used) authFail(401);
        const serverName = user.slice(user.indexOf(":") + 1);
        const profile = await discovery.fetchOpenIdUserInfo(
          serverName,
          b.access_token,
        );
        check(profile && profile.sub === user, 401);
        issue("used", {}, 86400, "used:" + b.access_token);
        return login({ user, room, join });
      }
      const join = (await members(room)).get(user);
      if (!join) authFail(403);
      await requirePlainRoom(room);
      const existingProofs = db
        .prepare(
          "SELECT count(*) AS n FROM keys WHERE kind='proof' AND expiry>? AND json_extract(data,'$.room')=? AND json_extract(data,'$.user')=?",
        )
        .get(Date.now(), room, user).n;
      check(existingProofs < 5, 429);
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
        roomUrl(room) + "/messages?dir=b&limit=50&filter=" + filter,
      );
      if (
        !Array.isArray(chunk) ||
        !chunk.some(
          (e) =>
            e?.sender === user &&
            e?.type === "m.room.message" &&
            e?.content?.body === command,
        )
      ) {
        throw Object.assign(new Error("Rejected"), {
          status: 409,
          code: "challenge_missing",
        });
      }
      if ((await members(room)).get(user) !== join) authFail(403);
      lookup("proof", b.proof, true);
      return login({ user, room, join });
    }
    if (action === "redeem") {
      const { source, tableId, ...data } = lookup("handoff", b.code, true);
      if ((await members(data.room, true)).get(data.user) !== data.join)
        authFail(403);
      check(
        db
          .prepare(
            "SELECT 1 FROM keys WHERE k=? AND kind='session' AND expiry>?",
          )
          .get(source, Date.now()),
        401,
      );
      return { ...login(data), ...(tableId ? { tableId } : {}) };
    }

    const data = lookup("session", key),
      { user, room, join } = data;
    if (action === "logout") {
      lookup("session", key, true);
      const prev = sessionWaiters.get(hash(key));
      if (prev) prev(false);
      return {};
    }

    const m = await members(room, action !== "status" && action !== "wait");
    lookup("session", key);
    if (m.get(user) !== join) {
      reconcileRoom(room, m);
      authFail(403);
    }

    if (action === "wait") {
      if (res?.destroyed || res?.writableEnded) {
        return { changed: false, version: getRoomVersion(room) };
      }
      const clientVer = Number.isInteger(b.version) ? b.version : -1;
      const currentVer = getRoomVersion(room);
      if (stopped || clientVer !== currentVer) {
        return {
          changed: !stopped && clientVer !== currentVer,
          version: currentVer,
        };
      }
      const sessKey = hash(key);
      const prevWaiter = sessionWaiters.get(sessKey);
      if (prevWaiter) prevWaiter(false, true);
      return new Promise((resolve) => {
        let done = false;
        let waitTimer = null;
        const onClose = () => finish(false);
        const finish = (changed, replaced = false) => {
          if (done) return;
          done = true;
          if (waitTimer) clearTimeout(waitTimer);
          res?.off?.("close", onClose);
          const set = roomWaiters.get(room);
          if (set) {
            set.delete(finish);
            if (set.size === 0) roomWaiters.delete(room);
          }
          if (sessionWaiters.get(sessKey) === finish) {
            sessionWaiters.delete(sessKey);
          }
          resolve({
            changed,
            ...(replaced ? { replaced: true } : {}),
            version: getRoomVersion(room),
          });
        };
        waitTimer = setTimeout(() => finish(false), 8000);
        waitTimer.unref();
        let set = roomWaiters.get(room);
        if (!set) {
          set = new Set();
          roomWaiters.set(room, set);
        }
        set.add(finish);
        sessionWaiters.set(sessKey, finish);
        res?.once?.("close", onClose);
      });
    }

    if (action === "handoff") {
      const tableId =
        typeof b.tableId === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(b.tableId)
          ? b.tableId
          : null;
      return {
        code: issue(
          "handoff",
          { ...data, source: hash(key), ...(tableId ? { tableId } : {}) },
          60,
        ),
      };
    }

    if (action === "providers") {
      const now = Date.now();
      if (b.refresh && now - lastRefreshTime > 60000) {
        lastRefreshTime = now;
        await registry.refresh();
        healthCache = { time: 0, data: null };
      }
      if (!healthCache.data || now - healthCache.time > 15000) {
        healthCache = { time: now, data: await registry.health() };
      }
      return {
        providers: healthCache.data,
        catalog: games.catalog,
      };
    }

    let roomSessions = reconcileRoom(room, m);
    let selected =
      (b.id ? roomSessions.find((s) => s.id === b.id) : null) || null;

    if (action === "announce") return announce(room, user, selected, b, key);

    if (action === "launch") {
      check(selected && selected.remote?.started, 409);
      const adapter = registry.get(selected.game);
      check(adapter && adapter.entry.kind === "remote", 400);
      const seat = selected.players.indexOf(user);
      check(seat >= 0, 403);
      const localOf = (mxid) =>
        typeof mxid === "string" && mxid.startsWith("@") && mxid.includes(":")
          ? mxid.slice(1, mxid.indexOf(":"))
          : String(mxid || "");
      const userLocal = localOf(user);
      const collided =
        selected.players.filter((p) => localOf(p) === userLocal).length > 1;
      const displayName =
        collided && user.startsWith("@") && user.includes(":")
          ? `${userLocal} (${user.slice(user.indexOf(":") + 1)})`
          : userLocal;
      const launch = await adapter.provider.issueLaunch({
        sessionId: selected.id,
        externalId: selected.remote.externalId,
        gameId: selected.game,
        userId: user,
        displayName,
        seat,
        role:
          (selected.host || selected.players[0]) === user ? "host" : "player",
        meta: selected.remote.meta,
      });
      const current = loadSession(room, selected.id);
      if (
        !current?.players.includes(user) ||
        current.remote?.externalId !== selected.remote.externalId
      ) {
        await adapter.provider
          .revokeParticipant({
            sessionId: selected.id,
            externalId: selected.remote.externalId,
            userId: user,
          })
          .catch(() => null);
        authFail(403);
      }
      return validateLaunchResult(launch, adapter.provider);
    }

    if (action === "create") {
      const created = act(null, user, { ...b, action: "create" }, false);
      insertSession(room, created);
      roomSessions = [...roomSessions, created];
      selected = created;
      notifyRoom(room);
    } else if (action !== "status") {
      check(selected, 409);
      let moderator = false;
      if (
        action === "close" &&
        (selected.host || selected.players[0]) !== user
      ) {
        moderator = await isModerator(room, user, true);
      }

      const adapter = registry.get(selected.game);
      const fallbackProvider = !adapter ? providerFor(selected) : null;
      if (
        !adapter &&
        action !== "close" &&
        !(
          action === "leave" &&
          (!(selected.state || selected.remote?.started) ||
            selected.kind === "remote")
        )
      ) {
        check(false, 503);
      }
      const remoteProvider = adapter?.provider || fallbackProvider;
      const expectedRev = selected.revision;
      let extra = {};

      if (action === "start" && adapter.entry.kind === "remote") {
        check(
          selected.revision === b.revision && !selected.remote?.started,
          409,
        );
        check(
          (selected.host || selected.players[0]) === user &&
            selected.players.length >= adapter.entry.min,
          403,
        );
        check(!startingTables.has(selected.id), 409);
        startingTables.add(selected.id);
        let createdRemote = null;
        try {
          createdRemote = await adapter.provider.createSession({
            sessionId: selected.id,
            roomId: room,
            gameId: selected.game,
            hostUser: user,
            players: selected.players,
            options: b.options || {},
          });
          if (stopped) {
            adapter.provider
              .closeSession({
                sessionId: selected.id,
                externalId: createdRemote.externalId,
              })
              .catch(() => null);
            check(false, 503);
          }
          // Re-read from SQLite after async network call to detect concurrent mutations.
          const fresh = loadSession(room, selected.id);
          if (
            !fresh ||
            fresh.revision !== expectedRev ||
            fresh.remote?.started
          ) {
            adapter.provider
              .closeSession({
                sessionId: selected.id,
                externalId: createdRemote.externalId,
              })
              .catch(() => null);
            check(false, 409);
          }
          selected = fresh;
          extra.remote = createdRemote;
        } finally {
          startingTables.delete(selected.id);
        }
      }

      const prevRemote = selected.remote;
      let next;
      try {
        next = act(selected, user, { ...b, ...extra, action }, moderator);
        if (next) updateSession(room, next, expectedRev);
      } catch (err) {
        if (extra.remote?.externalId) {
          remoteProvider
            ?.closeSession?.({
              sessionId: selected.id,
              externalId: extra.remote.externalId,
            })
            .catch(() => null);
        }
        throw err;
      }
      if (next) {
        roomSessions = roomSessions.map((s) => (s.id === next.id ? next : s));
        selected = next;
        notifyRoom(room);
        if (action === "leave" && prevRemote?.started) {
          remoteProvider
            ?.revokeParticipant?.({
              sessionId: selected.id,
              externalId: prevRemote.externalId,
              userId: user,
            })
            .catch(() => null);
        }
      } else {
        deleteSession(room, selected.id, expectedRev);
        roomSessions = roomSessions.filter((s) => s.id !== selected.id);
        notifyRoom(room);
        if (prevRemote?.started) {
          remoteProvider
            ?.closeSession?.({
              sessionId: selected.id,
              externalId: prevRemote.externalId,
            })
            .catch(() => null);
        }
        selected = null;
      }
    } else if (!selected && !b.id && !b.lobby) {
      // Auto-select only when caller did not request a specific table id or lobby view.
      selected =
        roomSessions.find(
          (s) => s.players.includes(user) && !(s.left || []).includes(user),
        ) || (roomSessions.length === 1 ? roomSessions[0] : null);
    }

    const host = selected ? selected.host || selected.players[0] : null;
    const canClose = Boolean(
      selected && (host === user || (await isModerator(room, user))),
    );
    const rawRtc = await getRtcStatus(room);
    const rtcParticipants = (rawRtc?.participants || []).filter((uid) =>
      m.has(uid),
    );
    const rtc = {
      active: rtcParticipants.length > 0,
      participants: rtcParticipants,
      callCount: rtcParticipants.length,
    };
    return {
      user,
      room,
      roomVersion: getRoomVersion(room),
      catalog: games.catalog,
      tables: roomSessions.map((s) => summary(s, user)),
      table: view(selected, user, { allowSpectator: true }),
      rtc,
      canClose,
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

  const rtcCache = new Map();
  const MAX_STATE_BYTES = 2 * 1024 * 1024;
  async function getRtcStatus(room) {
    const cached = rtcCache.get(room);
    if (cached && Date.now() - cached.time < 5000) return cached.data;
    const data = readRtcStatus(room);
    setBounded(rtcCache, room, { time: Date.now(), data });
    return data;
  }

  async function readRtcStatus(room) {
    const types = ["org.matrix.msc3401.call.member", "m.call.member"];
    const filter = {
      presence: { types: [] },
      account_data: { types: [] },
      room: {
        rooms: [room],
        ephemeral: { types: [] },
        account_data: { types: [] },
        state: { types },
        timeline: { types, limit: 1 },
      },
      event_fields: [
        "type",
        "sender",
        "state_key",
        "origin_server_ts",
        "content",
      ],
    };
    const params = new URLSearchParams({
      filter: JSON.stringify(filter),
      set_presence: "offline",
      full_state: "true",
      timeout: "0",
    });
    const empty = { active: false, participants: [], callCount: 0 };
    try {
      const res = await request(
        HOMESERVER + "/_matrix/client/v3/sync?" + params,
        {
          headers: { Authorization: "Bearer " + BOT_TOKEN },
          redirect: "error",
          signal: AbortSignal.timeout(4000),
        },
      );
      if (!res.ok) {
        await res.body?.cancel?.().catch(() => null);
        return empty;
      }
      const len = Number(res.headers?.get?.("content-length") || 0);
      if (len > MAX_STATE_BYTES) {
        await res.body?.cancel?.().catch(() => null);
        return empty;
      }
      let text;
      if (typeof res.body?.getReader === "function") {
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > MAX_STATE_BYTES) {
              await reader.cancel().catch(() => null);
              return empty;
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        text = Buffer.concat(chunks, total).toString("utf8");
      } else {
        text = await res.text();
        if (Buffer.byteLength(text) > MAX_STATE_BYTES) {
          return empty;
        }
      }
      const joined = JSON.parse(text)?.rooms?.join?.[room];
      if (!joined) return empty;
      // Matrix state is the snapshot before the returned timeline. Later events
      // replace earlier values, including an empty content object on leave.
      const current = new Map();
      for (const ev of [
        ...(joined.state?.events ?? []),
        ...(joined.timeline?.events ?? []),
      ]) {
        if (types.includes(ev?.type) && typeof ev.state_key === "string")
          current.set(JSON.stringify([ev.type, ev.state_key]), ev);
      }
      const participants = extractRtcParticipants([...current.values()]);
      return {
        active: participants.length > 0,
        participants,
        callCount: participants.length,
      };
    } catch {
      return empty;
    }
  }

  let stopped = false;
  const widgetSetup = new Set();
  async function setupWidget(room) {
    if (stopped || env.AUTO_WIDGET !== "true" || widgetSetup.has(room)) return;
    widgetSetup.add(room);
    try {
      await members(room, true);
      if (!stopped)
        await require("./providers/room-widget")(
          { HOMESERVER, BOT_TOKEN, ORIGIN },
          room,
          request,
        );
    } catch {
      console.warn(
        "Widget setup failed. Check bot membership and power to set im.vector.modular.widgets.",
      );
    } finally {
      widgetSetup.delete(room);
    }
  }
  let inviteTimer = null;
  let syncSince = "";
  let pollingInvites = false;
  const inviteBackoff = new Map();
  const declinedInvites = new Map();
  if (autoAcceptInvites) {
    const inviteFilter = encodeURIComponent(
      JSON.stringify({
        presence: { types: [] },
        account_data: { types: [] },
        room: {
          ephemeral: { types: [] },
          account_data: { types: [] },
          timeline: { limit: 0 },
          state: { types: [] },
          invite: { state: { types: ["m.room.member"] } },
        },
      }),
    );
    const pollInvites = async () => {
      if (pollingInvites || stopped) return;
      pollingInvites = true;
      try {
        const now = Date.now();
        for (const [roomId, exp] of declinedInvites) {
          if (exp <= now) declinedInvites.delete(roomId);
        }
        const qs =
          `?timeout=0&set_presence=offline&filter=${inviteFilter}` +
          (syncSince ? `&since=${encodeURIComponent(syncSince)}` : "");
        const data = await get(HOMESERVER + "/_matrix/client/v3/sync" + qs);
        if (stopped) return;
        const invites = data?.rooms?.invite || {};
        for (const [roomId, roomData] of Object.entries(invites)) {
          if (!isRoomAllowed(roomId)) continue;
          const prev = inviteBackoff.get(roomId);
          if (prev && prev.retryAt > now) continue;
          const inviteEvent = (roomData?.invite_state?.events || []).find(
            (e) =>
              e?.type === "m.room.member" &&
              e?.state_key === BOT_ID &&
              e?.content?.membership === "invite",
          );
          if (!inviteEvent?.sender) continue;
          const accept = isInviterAllowed(inviteEvent.sender);
          if (!accept && (declinedInvites.get(roomId) || 0) > now) continue;
          inviteBackoff.set(roomId, {
            accept,
            retryAt: 0,
            attempts: prev?.attempts || 0,
          });
        }
        // Retry queued invites individually so one failing room never blocks syncSince.
        for (const [roomId, entry] of inviteBackoff) {
          if (stopped) return;
          if (entry.retryAt > now) continue;
          try {
            const res = await request(
              HOMESERVER +
                "/_matrix/client/v3/rooms/" +
                encodeURIComponent(roomId) +
                (entry.accept ? "/join" : "/leave"),
              {
                method: "POST",
                headers: {
                  Authorization: "Bearer " + BOT_TOKEN,
                  "Content-Type": "application/json",
                },
                body: "{}",
                redirect: "error",
                signal: AbortSignal.timeout(5000),
              },
            );
            await res.body?.cancel?.().catch(() => null);
            if (res.ok) {
              inviteBackoff.delete(roomId);
              if (entry.accept) {
                await setupWidget(roomId);
              } else {
                setBounded(declinedInvites, roomId, Date.now() + 300000);
              }
            } else if (
              res.status >= 400 &&
              res.status < 500 &&
              res.status !== 429
            ) {
              inviteBackoff.delete(roomId);
            } else {
              const attempts = entry.attempts + 1;
              const waitMs = Math.min(300000, 15000 * 2 ** (attempts - 1));
              inviteBackoff.set(roomId, {
                ...entry,
                attempts,
                retryAt: Date.now() + waitMs,
              });
            }
          } catch {
            const attempts = entry.attempts + 1;
            const waitMs = Math.min(300000, 15000 * 2 ** (attempts - 1));
            inviteBackoff.set(roomId, {
              ...entry,
              attempts,
              retryAt: Date.now() + waitMs,
            });
          }
          if (inviteBackoff.size > MAX_CACHE) {
            inviteBackoff.delete(inviteBackoff.keys().next().value);
          }
        }
        if (data?.next_batch) syncSince = data.next_batch;
      } catch {
        // Ignore transient sync errors; retry on next tick.
      } finally {
        pollingInvites = false;
      }
    };
    inviteTimer = setInterval(pollInvites, 15000);
    inviteTimer.unref();
    pollInvites();
  }

  function clientIp(req) {
    if (trustProxy) {
      const xff = req.headers["x-forwarded-for"];
      if (typeof xff === "string" && xff.trim()) {
        const parts = xff
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (parts.length) return parts[parts.length - 1];
      }
    }
    return req.socket.remoteAddress;
  }

  // Renew only after fresh Matrix membership checks, even when all widgets are closed.
  const checking = new Set();
  async function checkSeats(room) {
    if (checking.has(room)) return;
    checking.add(room);
    try {
      const current = await members(room, true);
      if (stopped) return;
      const tables = reconcileRoom(room, current);
      await Promise.allSettled(
        tables
          .filter((t) => t.remote?.started)
          .map((t) =>
            providerFor(t)?.renewParticipants?.({
              externalId: t.remote.externalId,
              users: t.players,
            }),
          ),
      );
    } catch {
      // Without a fresh membership list the provider must let seats expire.
    } finally {
      checking.delete(room);
    }
  }
  const accessTimer = setInterval(() => {
    for (const { room } of db
      .prepare(
        "SELECT DISTINCT room FROM sessions WHERE expiry>? AND json_extract(data,'$.remote.started')=1",
      )
      .all(Date.now()))
      void checkSeats(room);
  }, options.seatIntervalMs ?? 10000);
  accessTimer.unref();
  const MAX_LIMIT_KEYS = 8192;
  const WINDOW_MS = 60000;
  const authLimits = new Map();
  const apiLimits = new Map();
  function hitLimit(map, bucket, max) {
    const now = Date.now();
    let entry = map.get(bucket);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + WINDOW_MS };
    } else {
      map.delete(bucket);
    }
    entry.count++;
    if (map.size >= MAX_LIMIT_KEYS) {
      for (const [k, v] of map) {
        if (v.resetAt <= now) map.delete(k);
        if (map.size < MAX_LIMIT_KEYS) break;
      }
      if (map.size >= MAX_LIMIT_KEYS) {
        map.delete(map.keys().next().value);
      }
    }
    map.set(bucket, entry);
    return entry.count <= max;
  }
  const timer = setInterval(() => {
    const now = Date.now();
    for (const map of [authLimits, apiLimits]) {
      for (const [k, v] of map) {
        if (v.resetAt <= now) map.delete(k);
      }
    }
    sweep();
  }, 60000);
  timer.unref();

  const staticAssets = new Map([
    [
      "/",
      {
        mime: "text/html",
        body: readFileSync(__dirname + "/public/index.html"),
      },
    ],
    [
      "/app.js",
      {
        mime: "text/javascript",
        body: readFileSync(__dirname + "/public/app.js"),
      },
    ],
    [
      "/style.css",
      {
        mime: "text/css",
        body: readFileSync(__dirname + "/public/style.css"),
      },
    ],
    [
      "/favicon.svg",
      {
        mime: "image/svg+xml",
        body: readFileSync(__dirname + "/public/favicon.svg"),
      },
    ],
  ]);

  const frameAncestors = origins.length ? origins.join(" ") : "'none'";

  const server = createServer({ requestTimeout: 10000 }, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
    res.setHeader("Permissions-Policy", permissionsPolicy);
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-src " +
        frameSrcList.join(" ") +
        "; frame-ancestors " +
        frameAncestors,
    );
    try {
      const route = req.url.split("?")[0];
      const path = route === "/widget" || route === "/call" ? "/" : route;
      if (req.method === "GET") {
        if (path === "/health") return res.end("ok");
        const asset = staticAssets.get(path);
        check(asset, 404);
        res.setHeader("Content-Type", asset.mime + "; charset=utf-8");
        return res.end(asset.body);
      }
      const contentType = req.headers["content-type"] || "";
      check(
        req.method === "POST" &&
          req.headers.origin === ORIGIN &&
          /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType),
        403,
      );
      const action = path.match(/^\/api\/v1\/([a-z]+)$/)?.[1];
      check(action, 404);
      const key = req.headers.authorization?.replace(/^Bearer /, "");
      const auth = ["openid", "challenge", "confirm", "redeem"].includes(
        action,
      );
      const ip = normalizeLimitIp(clientIp(req));
      check(
        hitLimit(
          auth ? authLimits : apiLimits,
          (auth ? "auth:" : "api:") + ip,
          auth ? 60 : 3000,
        ),
        429,
      );
      if (action === "challenge") {
        check(hitLimit(authLimits, "challenge:" + ip, 15), 429);
      } else if (action === "launch") {
        check(hitLimit(apiLimits, "launch:" + ip, 120), 429);
      }
      let raw = "";
      let bytes = 0;
      req.setEncoding("utf8");
      for await (const s of req) {
        bytes += Buffer.byteLength(s, "utf8");
        check(bytes <= 8192, 413);
        raw += s;
      }
      let b;
      try {
        b = JSON.parse(raw);
      } catch {
        check(false);
      }
      check(b && typeof b === "object");
      if (action === "wait") res.setHeader("X-Accel-Buffering", "no");
      const result = await api(action, b, key, res);
      if (res.writableEnded || res.destroyed) return;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    } catch (e) {
      if (res.writableEnded || res.destroyed) return;
      res.writeHead(e.status || 503, { "Content-Type": "application/json" });
      res.end(
        e.auth
          ? '{"error":"auth"}'
          : e.code === "occupied"
            ? '{"error":"occupied"}'
            : e.code === "room_full"
              ? '{"error":"room_full"}'
              : e.code === "challenge_missing"
                ? '{"error":"challenge_missing"}'
                : "{}",
      );
    }
  });
  server.on("listening", () => {
    if (env.AUTO_WIDGET === "true")
      void (async () => {
        for (const room of new Set(allowed)) await setupWidget(room);
      })();
    for (const p of providers.flatMap((p) => p.slots ?? [p]))
      if (p.listener) {
        p.listener.on("error", (err) => {
          console.error(
            `Access listener failed on port ${p.port}: ${err.message}`,
          );
          server.close(() => {
            process.exitCode = 1;
          });
        });
        p.listener.listen(
          options.accessEphemeral ? 0 : p.port,
          options.accessEphemeral ? "127.0.0.1" : "0.0.0.0",
        );
      }
  });
  server.on("close", () => {
    for (const p of providers) p.shutdown?.();
    stopped = true;
    for (const waiters of roomWaiters.values()) {
      for (const finish of [...waiters]) finish(false);
    }
    roomWaiters.clear();
    sessionWaiters.clear();
    clearInterval(accessTimer);
    clearInterval(timer);
    if (inviteTimer) clearInterval(inviteTimer);
    if (discoverTimer) clearInterval(discoverTimer);
    db.close();
  });
  return server;
}
module.exports = gateway;
if (require.main === module) {
  const server = gateway(process.env).listen(3000);
  const stop = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
