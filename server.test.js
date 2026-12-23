const test = require("node:test"),
  a = require("node:assert/strict"),
  gateway = require("./server");
const room = "!test:local",
  alice = "@alice:local",
  bob = "@bob:remote",
  carol = "@carol:discovered.example.org",
  bot = "@bot:local",
  origin = "https://activities.local";
const env = {
  BOT_ID: bot,
  BOT_TOKEN: "test",
  ORIGIN: origin,
  HOMESERVER: "https://local",
  ISSUERS: '{"local":"https://local","remote":"https://remote"}',
  FRAMES: "https://client.local",
  ROOMS: room,
  DB: ":memory:",
};

function makePoster(server) {
  return async function post(
    action,
    body = {},
    token = "",
    status = 200,
    site = origin,
  ) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + action,
      {
        method: "POST",
        headers: {
          origin: site,
          "content-type": "application/json",
          authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      },
    );
    a.equal(res.status, status, action);
    return res.json();
  };
}

test("Matrix authentication, room access, handoff, forfeit on leave, and notices", async (t) => {
  let users = [alice, bob, bot],
    command = "";
  const notices = [];
  let encrypted = false,
    writeLevel = 0;
  const server = gateway({ ...env, ROOM_NOTICES: "true" }, async (url, o) => {
    a.equal(o.redirect, "error");
    if (url.includes("userinfo")) {
      a.equal(o.headers.Authorization, undefined);
      return Response.json({ sub: url.endsWith("alice") ? alice : bob });
    }
    a.equal(o.headers.Authorization, "Bearer test");
    if (url.includes("/send/")) {
      a.equal(o.method, "PUT");
      notices.push(JSON.parse(o.body));
      return Response.json({ event_id: "$test" });
    }
    if (url.includes("power_levels"))
      return Response.json({ events_default: writeLevel });
    if (url.includes("encryption") && encrypted)
      return Response.json({ algorithm: "test" });
    if (url.includes("encryption"))
      return Response.json({ errcode: "M_NOT_FOUND" }, { status: 404 });
    if (url.includes("messages"))
      return Response.json({
        chunk: [
          { type: "m.room.message", sender: bob, content: { body: command } },
        ],
      });
    return Response.json({
      chunk: users.map((u) => ({
        type: "m.room.member",
        content: { membership: "join" },
        event_id: "$" + u,
        state_key: u,
      })),
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);

  const auth = { user: alice, room, access_token: "alice" };
  await post("openid", auth, "", 403, "https://evil.local");
  await post("openid", { ...auth, user: "@a:localhost" }, "", 403);
  await post("openid", { ...auth, user: bob }, "", 401);
  const A = (await post("openid", auth)).token;
  await post("openid", auth, "", 401);
  const challenge = await post("challenge", { user: bob, room });
  await post("confirm", challenge, "", 409);
  command = challenge.command;
  const B = (await post("confirm", challenge)).token;
  await post("confirm", challenge, "", 401);
  const code = await post("handoff", {}, A);
  const browser = await post("redeem", code);
  const pending = await post("handoff", {}, browser.token);
  await post("logout", {}, browser.token);
  await post("redeem", pending, "", 401);
  await post("status", {}, browser.token, 401);
  await post("redeem", code, "", 401);
  let { table } = await post("create", { game: "connect4" }, A);
  await post("announce", table, B, 403);
  encrypted = true;
  await post("announce", table, A, 412);
  a.equal(notices.length, 0);
  encrypted = false;
  writeLevel = 50;
  await post("announce", table, A, 422);
  writeLevel = 0;
  await post("announce", table, A);
  await post("announce", table, A);
  a.deepEqual(notices, [
    {
      msgtype: "m.notice",
      body:
        "Matrix Activities · Vier in einer Reihe · https://activities.local/?roomId=%21test%3Alocal&tableId=" +
        encodeURIComponent(table.id),
      "m.mentions": {},
    },
  ]);
  a.equal((await post("status", { id: table.id }, A)).canAnnounce, false);
  table = (await post("join", table, B)).table;
  await post("start", table, B, 403);
  table = (await post("start", table, A)).table;
  await post("move", { ...table, col: 0 }, A);
  await post("move", { ...table, col: 1 }, A, 409);

  // Bob leaves the Matrix room: Alice wins by forfeit instead of the game vanishing.
  users = [alice, bot];
  await post(
    "move",
    { ...table, col: 1, revision: table.revision + 1 },
    B,
    403,
  );
  await post("status", {}, B, 403);
  const afterLeave = (await post("status", { id: table.id }, A)).table;
  a.equal(afterLeave.state.winner, 0);
  a.equal(afterLeave.state.forfeit, true);
  a.deepEqual(afterLeave.left, [bob]);

  // Multiple concurrent tables in the same room work alongside the finished table.
  const next = await post("create", { game: "reversi" }, A);
  a.equal(next.tables.length, 2);
  await post("announce", next.table, A, 429);
  a.equal(notices.length, 1);
});

test("Multi-table room, 3-player leave resilience, host migration, remote providers, and auto-discovery", async (t) => {
  const users = [alice, bob, carol, bot];
  const revoked = [];
  let closedCount = 0;

  const server = gateway(
    {
      ...env,
      VTT_UPSTREAM: "http://vtt.internal",
      VTT_URL: "https://vtt.example.org",
      SCRIBBL_UPSTREAM: "http://scribbl.internal",
      SCRIBBL_URL: "https://scribbl.example.org",
      CALL_URL: "https://call.example.org/room",
      CALL_ORIGINS: "https://call.example.org",
    },
    async (url, o = {}) => {
      if (url === "https://discovered.example.org/.well-known/matrix/server") {
        return Response.json({
          "m.server": "fed.discovered.example.org:443",
        });
      }
      if (url.startsWith("https://fed.discovered.example.org/")) {
        return Response.json({ sub: carol });
      }
      if (url.includes("userinfo")) {
        return Response.json({
          sub: url.includes("alice") ? alice : bob,
        });
      }
      if (url === "http://scribbl.internal/v1/lobby") {
        return new Response("", {
          status: 302,
          headers: { location: "/ssrEnterLobby/sc-room-7" },
        });
      }
      if (url.startsWith("http://vtt.internal/state/") && o.method === "PUT") {
        closedCount++;
        return Response.json({ ok: true });
      }
      if (url.includes("/members")) {
        return Response.json({
          chunk: users.map((u) => ({
            type: "m.room.member",
            content: { membership: "join" },
            event_id: "$" + u,
            state_key: u,
          })),
        });
      }
      return Response.json({ ok: true });
    },
    {
      accessEphemeral: true,
      discovery: {
        lookup: async () => [{ address: "93.184.216.34" }],
        resolveSrv: async () => {
          throw Error("ENODATA");
        },
      },
    },
  );
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);

  // Verify CSP frame-src and Permissions-Policy include providers and call origin
  const page = await fetch(
    "http://127.0.0.1:" + server.address().port + "/call",
  );
  a.equal(page.status, 200);
  const csp = page.headers.get("content-security-policy");
  a.ok(csp.includes("https://vtt.example.org"));
  a.ok(csp.includes("https://scribbl.example.org"));
  a.ok(csp.includes("https://call.example.org"));
  const pp = page.headers.get("permissions-policy");
  a.ok(pp.includes('camera=(self "https://call.example.org")'));
  a.ok(!pp.includes("vtt.example.org"));

  // Authenticate all three users — Carol uses automatic .well-known discovery!
  const A = (await post("openid", { user: alice, room, access_token: "alice" }))
    .token;
  const B = (await post("openid", { user: bob, room, access_token: "bob" }))
    .token;
  const C = (await post("openid", { user: carol, room, access_token: "carol" }))
    .token;

  // Table 1: 3-player Crazy Eights (local)
  let t1 = (await post("create", { game: "eights" }, A)).table;
  t1 = (await post("join", { id: t1.id, revision: t1.revision }, B)).table;
  t1 = (await post("join", { id: t1.id, revision: t1.revision }, C)).table;
  t1 = (await post("start", { id: t1.id, revision: t1.revision }, A)).table;

  // Table 2: Concurrent VirtualTabletop remote session in the SAME room!
  let t2 = (await post("create", { game: "vtt-table" }, B)).table;
  a.equal((await post("status", { lobby: true }, A)).tables.length, 2);
  t2 = (await post("start", { id: t2.id, revision: t2.revision }, B)).table;
  a.equal(t2.remote.started, true);

  // Carol late-joins the running VTT session and gets her own launch URL!
  t2 = (await post("join", { id: t2.id, revision: t2.revision }, C)).table;
  const launchC = await post("launch", { id: t2.id }, C);
  a.ok(launchC.url.startsWith("https://vtt.example.org/_seat/#"));
  a.equal(launchC.embeddable, true);

  // Host Bob leaves the running VTT session -> host migrates to Carol, session stays alive!
  t2 = (await post("leave", { id: t2.id, revision: t2.revision }, B)).table;
  a.equal(t2.host, carol);
  a.deepEqual(t2.players, [carol]);

  // Carol leaves last -> VTT session closes cleanly
  await post("leave", { id: t2.id, revision: t2.revision }, C);
  a.equal(closedCount, 1);

  // Back to Table 1 (3-player Crazy Eights): Host Alice leaves mid-game -> host migrates to Bob, game continues for Bob & Carol!
  const afterAliceLeft = await post(
    "leave",
    { id: t1.id, revision: t1.revision },
    A,
  );
  a.equal(afterAliceLeft.table.host, bob);
  a.equal(afterAliceLeft.table.started, true);
  a.deepEqual(afterAliceLeft.table.left, [alice]);
  // Bob can still see his private state and the game has NOT ended!
  const bobView = (await post("status", { id: t1.id }, B)).table;
  a.equal(bobView.state.winner, null);
  a.notEqual(bobView.state.currentPlayer, 0); // skipped departed Alice!

  // Providers health endpoint returns status for all local + remote providers
  const prov = await post("providers", { refresh: false }, B);
  a.ok(prov.providers.some((p) => p.id === "virtualtabletop"));
  a.ok(prov.providers.some((p) => p.id === "scribbl"));
  a.equal(revoked.length, 0);
});

test("Element Desktop is opt-in and limited to the exact frame origin", async (t) => {
  for (const FRAMES of [
    "vector://evil",
    "vector://vector/path",
    "vector:",
    "http://host.test",
    "*",
  ])
    a.throws(() => gateway({ ...env, FRAMES }));
  a.throws(() => gateway({ ...env, HOMESERVER: "vector://vector" }));
  a.throws(() => gateway({ ...env, ISSUERS: '{"local":"vector://vector"}' }));
  const FRAMES = env.FRAMES + " vector://vector";
  const server = gateway({ ...env, FRAMES });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const response = await fetch(
    "http://127.0.0.1:" + server.address().port + "/widget",
  );
  a.equal(response.status, 200);
  a.ok(
    response.headers
      .get("content-security-policy")
      .endsWith("frame-ancestors " + FRAMES),
  );
});

test("remote seats are reconciled after a Matrix kick with no widget polling", async (t) => {
  let users = [alice, bob, bot];
  const revoked = [],
    leases = [];
  const server = gateway(
    { ...env, GAMENEST_URL: "https://games.test", GAMENEST_TOKEN: "test" },
    async (url, o) => {
      if (url.includes("userinfo"))
        return Response.json({ sub: url.includes("alice") ? alice : bob });
      if (url.includes("/members"))
        return Response.json({
          chunk: users.map((u) => ({
            type: "m.room.member",
            content: { membership: "join" },
            event_id: "$" + u,
            state_key: u,
          })),
        });
      if (url.endsWith("/api/games"))
        return Response.json([{ id: "go", min: 2, max: 2 }]);
      if (url.endsWith("/api/rooms"))
        return Response.json({
          private: true,
          roomId: "abc",
          matrixSeats: true,
          seatProtocol: 2,
        });
      if (url.endsWith("/launch"))
        return Response.json({
          ticket: crypto.randomUUID(),
          expiresAt: Date.now() + 30000,
        });
      if (url.endsWith("/kick")) revoked.push(JSON.parse(o.body).user);
      if (url.endsWith("/renew")) leases.push(JSON.parse(o.body).users);
      return Response.json({});
    },
    { seatIntervalMs: 25 },
  );
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);
  const A = (await post("openid", { user: alice, room, access_token: "alice" }))
    .token;
  const B = (await post("openid", { user: bob, room, access_token: "bob" }))
    .token;
  let table = (await post("create", { game: "gn-go" }, A)).table;
  table = (await post("join", { id: table.id, revision: table.revision }, B))
    .table;
  await post("start", { id: table.id, revision: table.revision }, A);
  await post("launch", { id: table.id }, B);
  users = [alice, bot];
  for (let i = 0; i < 50 && !revoked.length; i++)
    await new Promise((r) => setTimeout(r, 20));
  a.deepEqual(revoked, [bob]);
  a.deepEqual(leases.at(-1), [alice]);
  await post("launch", { id: table.id }, B, 403);
});

test("ROOMS=* and live MatrixRTC call state detection work end to end", async (t) => {
  const server = gateway({ ...env, ROOMS: "*" }, async (url) => {
    if (url.includes("userinfo")) return Response.json({ sub: alice });
    if (url.includes("/sync?")) {
      const params = new URL(url).searchParams;
      const filter = JSON.parse(params.get("filter"));
      a.deepEqual(filter.room.rooms, ["!any-new-room:local"]);
      a.deepEqual(filter.room.state.types, [
        "org.matrix.msc3401.call.member",
        "m.call.member",
      ]);
      const events = [
        {
          type: "org.matrix.msc3401.call.member",
          sender: alice,
          state_key: "_" + alice + "_DEV1",
          content: {
            application: "m.call",
            expires_ts: Date.now() + 60000,
          },
        },
        {
          type: "m.call.member",
          state_key: bob,
          content: {
            memberships: [{ expires_ts: Date.now() - 1000 }],
          },
        },
      ];
      return Response.json({
        rooms: {
          join: {
            "!any-new-room:local": {
              state: {
                events: [
                  ...events,
                  { ...events[0], sender: bob, state_key: "_old" },
                ],
              },
              timeline: {
                events: [
                  { ...events[0], sender: bob, state_key: "_old", content: {} },
                ],
              },
            },
          },
        },
      });
    }
    return Response.json({
      chunk: [alice, bot].map((u) => ({
        type: "m.room.member",
        content: { membership: "join" },
        event_id: "$" + u,
        state_key: u,
      })),
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);
  const { token } = await post("openid", {
    user: alice,
    room: "!any-new-room:local",
    access_token: "alice",
  });
  const st = await post("status", {}, token);
  a.equal(st.rtc.active, true);
  a.deepEqual(st.rtc.participants, [alice]);
  a.equal(st.rtc.callCount, 1);
});

test("auto-accept only joins invites from INVITE_SERVERS and declines the rest", async (t) => {
  const calls = [];
  const invite = (sender) => ({
    invite_state: {
      events: [
        {
          type: "m.room.member",
          state_key: bot,
          sender,
          content: { membership: "invite" },
        },
      ],
    },
  });
  const run = async (extra) => {
    calls.length = 0;
    const server = gateway(
      { ...env, ROOMS: "*", AUTO_ACCEPT_INVITES: "true", ...extra },
      async (url, opts) => {
        if (url.includes("/sync")) {
          return Response.json({
            next_batch: "s1",
            rooms: {
              invite: {
                "!own:local": invite(alice),
                "!foreign:remote": invite(bob),
                "!forged:local": invite("not-a-user"),
              },
            },
          });
        }
        if (opts?.method === "POST") calls.push(url);
        return Response.json({});
      },
    );
    t.after(() => server.close());
    for (let i = 0; i < 200 && calls.length < 3; i++)
      await new Promise((r) => setTimeout(r, 10));
    return calls.map((u) => decodeURIComponent(u.split("/rooms/")[1])).sort();
  };
  a.deepEqual(await run({}), [
    "!foreign:remote/leave",
    "!forged:local/leave",
    "!own:local/join",
  ]);
  a.deepEqual(await run({ INVITE_SERVERS: "local, remote" }), [
    "!foreign:remote/join",
    "!forged:local/leave",
    "!own:local/join",
  ]);
});

test("MatrixRTC parser handles relative expires duration and rejects NaN", async (t) => {
  const now = Date.now();
  const server = gateway({ ...env, ROOMS: "*" }, async (url) => {
    if (url.includes("userinfo")) return Response.json({ sub: alice });
    if (url.includes("/sync?")) {
      const params = new URL(url).searchParams;
      const filter = JSON.parse(params.get("filter"));
      a.deepEqual(filter.room.rooms, ["!rtc-rel:local"]);
      a.deepEqual(filter.room.state.types, [
        "org.matrix.msc3401.call.member",
        "m.call.member",
      ]);
      const events = [
        {
          type: "org.matrix.msc3401.call.member",
          sender: alice,
          origin_server_ts: now - 10000,
          state_key: "_" + alice + "_D1",
          content: {
            application: "m.call",
            expires: 60000,
          },
        },
        {
          type: "org.matrix.msc3401.call.member",
          sender: bob,
          origin_server_ts: now - 120000,
          state_key: "_" + bob + "_D2",
          content: {
            application: "m.call",
            expires: 60000,
          },
        },
        {
          type: "m.call.member",
          state_key: carol,
          origin_server_ts: now,
          content: {
            memberships: [{ expires_ts: "not-a-number" }],
          },
        },
      ];
      return Response.json({
        rooms: {
          join: {
            "!rtc-rel:local": {
              state: {
                events: [
                  ...events,
                  { ...events[0], sender: bob, state_key: "_old" },
                ],
              },
              timeline: {
                events: [
                  { ...events[0], sender: bob, state_key: "_old", content: {} },
                ],
              },
            },
          },
        },
      });
    }
    return Response.json({
      chunk: [alice, bot].map((u) => ({
        type: "m.room.member",
        content: { membership: "join" },
        event_id: "$" + u,
        state_key: u,
      })),
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);
  const { token } = await post("openid", {
    user: alice,
    room: "!rtc-rel:local",
    access_token: "alice",
  });
  const st = await post("status", {}, token);
  a.equal(st.rtc.active, true);
  a.deepEqual(st.rtc.participants, [alice]);
});

test("GameNest upstream separates internal API calls from public launch URL", async () => {
  const seen = [];
  const createGameNest = require("./providers/gamenest-remote");
  const gn = createGameNest(
    {
      url: "https://gamenest.example.org",
      upstream: "http://gamenest:39818",
      token: "a".repeat(32),
    },
    async (url) => {
      seen.push(url);
      if (url.endsWith("/api/games")) {
        return Response.json([{ id: "2048", name: "2048", min: 1, max: 4 }]);
      }
      if (url.endsWith("/api/rooms")) {
        return Response.json({
          roomId: "abc123",
          private: true,
          matrixSeats: true,
          seatProtocol: 2,
        });
      }
      if (url.endsWith("/launch")) {
        return Response.json({
          ticket: "t".repeat(36),
          expiresAt: Date.now() + 30000,
        });
      }
      return new Response(null, { status: 204 });
    },
  );
  const games = await gn.discoverGames();
  gn.acceptCatalog(games);
  const sess = await gn.createSession({ gameId: "gn-2048", hostUser: alice });
  const launch = await gn.issueLaunch({
    externalId: sess.externalId,
    gameId: "gn-2048",
    userId: alice,
    meta: sess.meta,
  });
  a.ok(seen.every((u) => u.startsWith("http://gamenest:39818/")));
  a.ok(launch.url.startsWith("https://gamenest.example.org/game.html#"));
  a.deepEqual(gn.frameOrigins(), ["https://gamenest.example.org"]);
});

test("SQLite restart reserves both VTT instances before the first membership refresh", async (t) => {
  const fs = require("node:fs"),
    path = require("node:path"),
    { once } = require("node:events");
  const dir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "ma-pool-"),
  );
  const settings = {
    ...env,
    DB: path.join(dir, "sessions.db"),
    VTT_URL: "https://first.example.org",
    VTT_UPSTREAM: "http://first",
    VTT_INSTANCES: JSON.stringify([
      {
        slot: "second",
        url: "https://second.example.org",
        upstream: "http://second",
        port: 3011,
      },
    ]),
  };
  let server;
  const mock = async (url) => {
    if (url.includes("userinfo")) return Response.json({ sub: alice });
    if (url.includes("/members"))
      return Response.json({
        chunk: [alice, bot].map((u) => ({
          type: "m.room.member",
          content: { membership: "join" },
          event_id: "$" + u,
          state_key: u,
        })),
      });
    return Response.json({});
  };
  async function start() {
    server = gateway(settings, mock, {
      accessEphemeral: true,
      seatIntervalMs: 60000,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return makePoster(server);
  }
  async function stop() {
    const closed = once(server, "close");
    server.close();
    await closed;
  }
  t.after(async () => {
    if (server.listening) await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  let post = await start();
  const token = (
    await post("openid", { room, user: alice, access_token: "test" })
  ).token;
  const tables = [];
  for (let i = 0; i < 2; i++) {
    const { table } = await post("create", { game: "vtt-table" }, token);
    tables.push(
      (await post("start", { id: table.id, revision: table.revision }, token))
        .table,
    );
  }
  await stop();
  post = await start();
  const third = (await post("create", { game: "vtt-table" }, token)).table;
  const occupied = await post(
    "start",
    { id: third.id, revision: third.revision },
    token,
    409,
  );
  a.equal(occupied.error, "occupied");
  for (const [i, table] of tables.entries()) {
    const { url } = await post("launch", { id: table.id }, token);
    a.equal(
      new URL(url).hostname,
      ["first.example.org", "second.example.org"][i],
    );
  }
  await post(
    "close",
    { id: tables[1].id, revision: tables[1].revision },
    token,
  );
  await post("start", { id: third.id, revision: third.revision }, token);
  a.equal(
    new URL((await post("launch", { id: third.id }, token)).url).hostname,
    "second.example.org",
  );
});

test("MatrixRTC parser extracts MXIDs containing underscores from state_key fallback", async (t) => {
  const dana = "@dana_smith:local";
  const eve = "@eve_jones:local";
  const server = gateway({ ...env, ROOMS: "*" }, async (url) => {
    if (url.includes("userinfo")) return Response.json({ sub: alice });
    if (url.includes("/sync?")) {
      return Response.json({
        rooms: {
          join: {
            "!rtc-under:local": {
              state: {
                events: [
                  {
                    type: "org.matrix.msc3401.call.member",
                    state_key: "_" + dana + "_DEV1",
                    content: {
                      application: "m.call",
                      expires_ts: Date.now() + 60000,
                    },
                  },
                  {
                    type: "org.matrix.msc3401.call.member",
                    state_key: eve + "_DEV2",
                    content: {
                      application: "m.call",
                      expires_ts: Date.now() + 60000,
                    },
                  },
                ],
              },
            },
          },
        },
      });
    }
    return Response.json({
      chunk: [alice, dana, eve, bot].map((u) => ({
        type: "m.room.member",
        content: { membership: "join" },
        event_id: "$" + u,
        state_key: u,
      })),
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);
  const { token } = await post("openid", {
    user: alice,
    room: "!rtc-under:local",
    access_token: "alice",
  });
  const st = await post("status", {}, token);
  a.equal(st.rtc.active, true);
  a.deepEqual(st.rtc.participants.sort(), [dana, eve].sort());
});

test("requirePlainRoom returns 502 on upstream errors and INVITE_SERVERS rejects leading-dot wildcard spoofs", async (t) => {
  let encStatus = 500;
  let encBody = { errcode: "M_UNKNOWN" };
  const calls = [];
  const server = gateway(
    {
      ...env,
      ROOMS: "*",
      AUTO_ACCEPT_INVITES: "true",
      INVITE_SERVERS: "*.example.org",
    },
    async (url, opts) => {
      if (url.includes("/sync")) {
        return Response.json({
          next_batch: "s1",
          rooms: {
            invite: {
              "!ok:example.org": {
                invite_state: {
                  events: [
                    {
                      type: "m.room.member",
                      state_key: bot,
                      sender: "@alice:sub.example.org",
                      content: { membership: "invite" },
                    },
                  ],
                },
              },
              "!bad:example.org": {
                invite_state: {
                  events: [
                    {
                      type: "m.room.member",
                      state_key: bot,
                      sender: "@evil:.example.org",
                      content: { membership: "invite" },
                    },
                  ],
                },
              },
            },
          },
        });
      }
      if (url.includes("/state/m.room.encryption")) {
        return Response.json(encBody, { status: encStatus });
      }
      if (url.includes("/members")) {
        return Response.json({
          chunk: [alice, bot].map((u) => ({
            type: "m.room.member",
            content: { membership: "join" },
            event_id: "$" + u,
            state_key: u,
          })),
        });
      }
      if (opts?.method === "POST" && url.includes("/rooms/")) calls.push(url);
      return Response.json({});
    },
  );
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  for (let i = 0; i < 200 && calls.length < 2; i++)
    await new Promise((r) => setTimeout(r, 10));
  a.deepEqual(
    calls.map((u) => decodeURIComponent(u.split("/rooms/")[1])).sort(),
    ["!bad:example.org/leave", "!ok:example.org/join"],
  );
  const post = makePoster(server);
  await post("challenge", { user: alice, room: "!plain:local" }, "", 502);
  encStatus = 404;
  encBody = {};
  await post("challenge", { user: alice, room: "!plain:local" }, "", 502);
  encStatus = 200;
  encBody = { algorithm: "m.megolm.v1.aes-sha2" };
  await post("challenge", { user: alice, room: "!plain:local" }, "", 412);
});

test("Long-poll /api/v1/wait wakes immediately on move, moderator gets canClose, and spectators see sanitized state", async (t) => {
  const mod = "@mod:local";
  const spec = "@spec:local";
  const users = [alice, bob, mod, spec, bot];
  const server = gateway(env, async (url) => {
    if (url.includes("userinfo")) {
      if (url.endsWith("alice")) return Response.json({ sub: alice });
      if (url.endsWith("bob")) return Response.json({ sub: bob });
      if (url.endsWith("mod")) return Response.json({ sub: mod });
      return Response.json({ sub: spec });
    }
    if (url.includes("power_levels")) {
      return Response.json({ kick: 50, users: { [mod]: 50 } });
    }
    return Response.json({
      chunk: users.map((u) => ({
        type: "m.room.member",
        content: { membership: "join" },
        event_id: "$" + u,
        state_key: u,
      })),
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);

  const tokA = (
    await post("openid", { user: alice, room, access_token: "alice" })
  ).token;
  const tokB = (await post("openid", { user: bob, room, access_token: "bob" }))
    .token;
  const tokMod = (
    await post("openid", { user: mod, room, access_token: "mod" })
  ).token;
  const tokSpec = (
    await post("openid", { user: spec, room, access_token: "spec" })
  ).token;

  let created = await post("create", { game: "connect4" }, tokA);
  let table = created.table;
  table = (await post("join", { id: table.id, revision: table.revision }, tokB))
    .table;
  const started = await post(
    "start",
    { id: table.id, revision: table.revision },
    tokA,
  );
  table = started.table;

  // Regular spectator cannot close, moderator can close, both get sanitized spectator state
  const specStatus = await post("status", { id: table.id }, tokSpec);
  a.equal(specStatus.canClose, false);
  a.equal(specStatus.table.state.spectator, true);
  a.deepEqual(specStatus.table.state.legalMoves, []);
  const modStatus = await post("status", { id: table.id }, tokMod);
  a.equal(modStatus.canClose, true);
  a.equal(modStatus.table.state.spectator, true);

  // /api/v1/wait wakes promptly when Alice makes a move
  const startMs = Date.now();
  const waitPromise = post("wait", { version: started.roomVersion }, tokB);
  await new Promise((r) => setTimeout(r, 50));
  await post("move", { id: table.id, revision: table.revision, col: 3 }, tokA);
  const wake = await waitPromise;
  a.equal(wake.changed, true);
  a.ok(wake.version > started.roomVersion);
  a.ok(Date.now() - startMs < 2000);
});

test("Handoff preserves tableId, /favicon.svg is served, room_full emits structured error, and replaced wait sets flag", async (t) => {
  const server = gateway({ ...env, MAX_TABLES_PER_ROOM: "1" }, async (url) => {
    if (url.includes("userinfo")) return Response.json({ sub: alice });
    return Response.json({
      chunk: [alice, bot].map((u) => ({
        type: "m.room.member",
        content: { membership: "join" },
        event_id: "$" + u,
        state_key: u,
      })),
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);

  const fav = await fetch(
    "http://127.0.0.1:" + server.address().port + "/favicon.svg",
  );
  a.equal(fav.status, 200);
  a.match(fav.headers.get("content-type") || "", /image\/svg\+xml/);

  const tokA = (
    await post("openid", { user: alice, room, access_token: "alice" })
  ).token;
  const created = await post("create", { game: "tictactoe" }, tokA);
  const full = await post("create", { game: "connect4" }, tokA, 409);
  a.equal(full.error, "room_full");

  const handoff = await post("handoff", { tableId: created.table.id }, tokA);
  const redeemed = await post("redeem", handoff);
  a.equal(redeemed.tableId, created.table.id);

  const w1 = post("wait", { version: created.roomVersion }, tokA);
  await new Promise((r) => setTimeout(r, 40));
  const w2 = post("wait", { version: created.roomVersion }, tokA);
  const first = await w1;
  a.equal(first.changed, false);
  a.equal(first.replaced, true);
  await post("logout", {}, tokA);
  await w2;
});

test("HSTS header, same-origin rejection, OpenID replay pre-check, RTC member filtering, and IPv6 /64 limiting", async (t) => {
  a.throws(() =>
    gateway(env, async () => Response.json({}), {
      providers: [
        {
          apiVersion: 1,
          id: "bad-remote",
          version: "1",
          kind: "remote",
          capabilities: { privateSession: true, reconnect: true },
          frameOrigins: () => [env.ORIGIN],
          listGames: () => [
            {
              id: "bad-g",
              title: { de: "Bad", en: "Bad" },
              min: 1,
              max: 2,
              renderer: "external",
              category: "party",
              license: "MIT",
            },
          ],
          health: async () => ({ ready: true }),
          createSession: async () => ({ externalId: "x" }),
          issueLaunch: async () => ({ url: env.ORIGIN }),
          revokeParticipant: async () => ({ ok: true }),
          closeSession: async () => ({ ok: true }),
          reconcile: async () => ({ alive: true }),
        },
      ],
    }),
  );

  let openidCalls = 0;
  const server = gateway(
    { ...env, TRUST_PROXY: "true", ROOMS: "*" },
    async (url) => {
      if (url.includes("userinfo")) {
        openidCalls++;
        return Response.json({ sub: alice });
      }
      if (url.includes("/sync?")) {
        return Response.json({
          rooms: {
            join: {
              "!rtc-filt:local": {
                state: {
                  events: [
                    {
                      type: "org.matrix.msc3401.call.member",
                      sender: alice,
                      state_key: "_a",
                      content: {
                        application: "m.call",
                        expires_ts: Date.now() + 60000,
                      },
                    },
                    {
                      type: "org.matrix.msc3401.call.member",
                      sender: "@ghost:local",
                      state_key: "_g",
                      content: {
                        application: "m.call",
                        expires_ts: Date.now() + 60000,
                      },
                    },
                  ],
                },
              },
            },
          },
        });
      }
      return Response.json({
        chunk: [alice, bot].map((u) => ({
          type: "m.room.member",
          content: { membership: "join" },
          event_id: "$" + u,
          state_key: u,
        })),
      });
    },
  );
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const health = await fetch(base + "/health");
  a.equal(
    health.headers.get("strict-transport-security"),
    "max-age=31536000; includeSubDomains",
  );

  const post = makePoster(server);
  const { token } = await post("openid", {
    user: alice,
    room: "!rtc-filt:local",
    access_token: "replay-once",
  });
  const callsAfterFirst = openidCalls;
  await post(
    "openid",
    {
      user: alice,
      room: "!rtc-filt:local",
      access_token: "replay-once",
    },
    "",
    401,
  );
  a.equal(openidCalls, callsAfterFirst);

  const st = await post("status", {}, token);
  a.equal(st.rtc.active, true);
  a.deepEqual(st.rtc.participants, [alice]);
  a.equal(st.rtc.callCount, 1);

  // Distinct IPv6 addresses inside one /64 share the challenge bucket (limit 15).
  let hit429 = false;
  for (let i = 1; i <= 16; i++) {
    const r = await fetch(base + "/api/v1/challenge", {
      method: "POST",
      headers: {
        Origin: env.ORIGIN,
        "Content-Type": "application/json",
        "X-Forwarded-For": "2001:db8:abcd:0001::" + i.toString(16),
      },
      body: JSON.stringify({ room: "!rtc-filt:local", user: alice }),
    });
    if (r.status === 429) hit429 = true;
  }
  a.equal(hit429, true);
});

test("stale aborted /api/v1/wait does not replace a newer live waiter", async (t) => {
  const http = require("node:http");
  const baseNow = Date.now();
  let offset = 0;
  t.mock.method(Date, "now", () => baseNow + offset);
  let releaseMembers = null;
  let memberCalls = 0;
  const server = gateway(env, async (url) => {
    if (url.includes("userinfo")) return Response.json({ sub: alice });
    if (url.includes("/members")) {
      memberCalls++;
      if (memberCalls === 2) {
        await new Promise((r) => {
          releaseMembers = r;
        });
      }
      return Response.json({
        chunk: [alice, bot].map((u) => ({
          type: "m.room.member",
          content: { membership: "join" },
          event_id: "$" + u,
          state_key: u,
        })),
      });
    }
    return Response.json({});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const post = makePoster(server);
  const { token } = await post("openid", {
    user: alice,
    room,
    access_token: "alice",
  });
  offset = 5000;
  const port = server.address().port;
  const req1 = http.request({
    hostname: "127.0.0.1",
    port,
    path: "/api/v1/wait",
    method: "POST",
    headers: {
      Origin: env.ORIGIN,
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
  });
  req1.on("error", () => {});
  req1.write(JSON.stringify({ version: 0 }));
  req1.end();
  await new Promise((r) => setTimeout(r, 20));
  a.equal(memberCalls, 2);
  req1.destroy();
  await new Promise((r) => setTimeout(r, 20));
  const w2 = post("wait", { version: 0 }, token);
  await new Promise((r) => setTimeout(r, 20));
  releaseMembers?.();
  await new Promise((r) => setTimeout(r, 20));
  await post("create", { game: "tictactoe" }, token);
  const res2 = await w2;
  a.equal(res2.replaced, undefined);
  a.equal(res2.changed, true);
});
