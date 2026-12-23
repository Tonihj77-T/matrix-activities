const test = require("node:test"),
  assert = require("node:assert/strict");
const registry = require("./providers/registry");
const local = require("./providers/local");
const { loadProviders } = require("./providers/loader");
const { runtime } = require("./games");

test("registry rejects duplicate games, missing operations and unsafe renderer declarations", () => {
  const provider = local[0],
    entry = provider.listGames()[0];
  for (const invalid of [
    { ...provider, apiVersion: 2 },
    { ...provider, move: null },
    { ...provider, capabilities: {} },
    ...["unknown", "external"].map((renderer) => ({
      ...provider,
      listGames: () => [{ ...entry, renderer }],
    })),
  ])
    assert.throws(() => registry([invalid]));
  assert.throws(
    () => registry([provider, { ...provider, id: "duplicate" }]),
    /duplicate game/,
  );
});

test("another board provider works without game-specific gateway code", () => {
  const adapter = {
    ...local[0],
    id: "fixture",
    listGames: () => [
      { ...local[0].listGames()[0], id: "fixture", min: 3, max: 3 },
    ],
    start: (game, n) => ({ currentPlayer: 0, winner: null, n }),
    move: (game, state) => {
      state.winner = 0;
      return true;
    },
    playerView: (game, s, i) => ({ winner: s.winner, seat: i }),
  };
  const { act, view } = runtime([adapter]);
  const t = act(null, "a", { action: "create", game: "fixture" });
  const apply = (action, id) =>
    act(t, id, { action, id: t.id, revision: t.revision });
  apply("join", "b");
  assert.throws(() => apply("start", "a"));
  apply("join", "c");
  apply("start", "a");
  apply("move", "a");
  assert.deepEqual(view(t, "b").state, { winner: 0, seat: 1 });
  assert.equal(view(t, "other").state, undefined);
});

test("remote providers (GameNest, VTT, Scribble.rs, Generic HTTP) load, validate origins, and manage sessions", async () => {
  const mockFetch = async (url, opts = {}) => {
    if (url === "https://gamenest.example.org/api/games") {
      return Response.json({
        games: [
          {
            slug: "mahjong",
            name: "Mahjong",
            min: 2,
            max: 4,
            category: "tabletop",
          },
          {
            slug: "uno-clone",
            name: "Switch",
            min: 2,
            max: 8,
            category: "cards",
          },
        ],
      });
    }
    if (url.endsWith("/launch") && url.includes("gamenest.example.org"))
      return Response.json({
        ticket: crypto.randomUUID(),
        expiresAt: Date.now() + 30000,
      });
    if (url === "https://gamenest.example.org/api/rooms") {
      return Response.json({
        roomId: "gn-room-42",
        private: true,
        matrixSeats: true,
        seatProtocol: 2,
      });
    }
    if (url === "http://scribbl.internal/v1/lobby") {
      assert.equal(opts.method, "POST");
      assert.ok(String(opts.body).includes("public=false"));
      return new Response("", {
        status: 302,
        headers: { location: "/ssrEnterLobby/priv-lobby-99" },
      });
    }
    if (url === "https://custom.example.org/v1/sessions") {
      return Response.json({ externalId: "ext-1" });
    }
    if (url === "https://custom.example.org/v1/sessions/ext-1/launch") {
      const body = JSON.parse(opts.body);
      if (body.userId === "@evil:example.org")
        return Response.json({ url: "https://attacker.example.org/steal" });
      return Response.json({
        url: "https://custom.example.org/play/ext-1?u=alice",
      });
    }
    if (url.endsWith("/health") || url.endsWith("/v1/health")) {
      return Response.json({ ready: true, version: "1.0" });
    }
    return Response.json({ ok: true });
  };

  const providers = loadProviders(
    {
      GAMENEST_URL: "https://gamenest.example.org",
      VTT_UPSTREAM: "http://vtt.internal",
      VTT_URL: "https://vtt.example.org",
      SCRIBBL_UPSTREAM: "http://scribbl.internal",
      SCRIBBL_URL: "https://scribbl.example.org",
      PROVIDERS: JSON.stringify([
        {
          type: "http",
          id: "custom-party",
          url: "https://custom.example.org",
          token: "tok-123",
        },
      ]),
    },
    mockFetch,
  );

  const reg = registry(providers);
  assert.deepEqual([...reg.frameOrigins].sort(), [
    "https://custom.example.org",
    "https://gamenest.example.org",
    "https://scribbl.example.org",
    "https://vtt.example.org",
  ]);

  // Dynamic catalog discovery on GameNest remote provider
  await reg.refresh();
  assert.ok(reg.get("gn-mahjong"));
  assert.ok(reg.get("gn-uno-clone"));
  assert.ok(reg.get("vtt-table"));
  assert.ok(reg.get("scribbl-de"));
  assert.ok(reg.get("custom-party-lobby"));

  // GameNest remote session + launch
  const gn = reg.get("gn-mahjong").provider;
  const gnSess = await gn.createSession({
    gameId: "gn-mahjong",
    hostUser: "@alice:example.org",
  });
  assert.equal(gnSess.externalId, "gn-room-42");
  const gnLaunch = await gn.issueLaunch({
    externalId: gnSess.externalId,
    gameId: "gn-mahjong",
    userId: "@alice:example.org",
    meta: gnSess.meta,
  });
  assert.ok(gnLaunch.url.startsWith("https://gamenest.example.org/"));
  assert.ok(gnLaunch.url.includes("room=gn-room-42"));

  // VTT private 128-bit slug + launch
  const vtt = reg.get("vtt-table").provider;
  const vttSess = await vtt.createSession({ gameId: "vtt-table" });
  assert.match(vttSess.externalId, /^vtt-[A-Za-z0-9_-]{20,}$/);
  const vttLaunch = await vtt.issueLaunch({
    externalId: vttSess.externalId,
    userId: "@alice:example.org",
  });
  assert.ok(vttLaunch.url.startsWith("https://vtt.example.org/_seat/#"));

  // Scribble.rs private lobby creation + launch
  const scribbl = reg.get("scribbl-de").provider;
  const scSess = await scribbl.createSession({ gameId: "scribbl-de" });
  assert.equal(scSess.externalId, "priv-lobby-99");
  const scLaunch = await scribbl.issueLaunch({
    externalId: scSess.externalId,
    userId: "@alice:example.org",
  });
  assert.ok(scLaunch.url.startsWith("https://scribbl.example.org/_seat/#"));

  // Generic HTTP provider rejects untrusted launch origins
  const httpProv = reg.get("custom-party-lobby").provider;
  const httpSess = await httpProv.createSession({
    gameId: "custom-party-lobby",
  });
  const okLaunch = await httpProv.issueLaunch({
    externalId: httpSess.externalId,
    userId: "@alice:example.org",
  });
  assert.equal(okLaunch.url, "https://custom.example.org/play/ext-1?u=alice");
  await assert.rejects(
    () =>
      httpProv.issueLaunch({
        externalId: httpSess.externalId,
        userId: "@evil:example.org",
      }),
    /Untrusted launch URL origin/,
  );

  // Health aggregation works across all local and remote providers
  const health = await reg.health();
  assert.ok(health.length >= 7);
  assert.ok(health.every((h) => h.ready === true));
});

test("loader rejects non-HTTPS provider URLs and malformed PROVIDERS JSON", () => {
  assert.throws(() => loadProviders({ VTT_URL: "http://vtt.local" }));
  assert.throws(() =>
    loadProviders({ GAMENEST_URL: "https://user:pass@gamenest.example.org" }),
  );
  assert.throws(() => loadProviders({ PROVIDERS: "not-json" }));
  assert.throws(() =>
    loadProviders({
      PROVIDERS: JSON.stringify([{ type: "unknown", url: "https://x.org" }]),
    }),
  );
});

test("GameNest isolates local IDs, retains validated mappings and requires confirmed rooms", async () => {
  let games = [{ id: "chess", remoteId: "standard" }],
    response = () =>
      Response.json({
        roomId: "abc",
        private: true,
        matrixSeats: true,
        seatProtocol: 2,
      });
  const reg = registry(
    loadProviders(
      { GAMENEST_URL: "https://games.example.org" },
      async (url, o) => {
        if (url.endsWith("/api/games")) return Response.json(games);
        assert.equal(JSON.parse(o.body).game, "standard");
        return response();
      },
    ),
  );
  assert.equal(reg.get("gn-chess"), undefined);
  await reg.refresh();
  assert.equal(reg.get("chess").entry.kind, "local");
  const gn = reg.get("gn-chess").provider;
  games = [{ id: "chess", remoteId: "bad" }, { id: "chess" }];
  await reg.refresh();
  const start = () =>
    gn.createSession({ gameId: "gn-chess", hostUser: "@a:test" });
  assert.equal((await start()).externalId, "abc");
  for (response of [
    () => new Response(null, { status: 403 }),
    () => Response.json({}),
    () => Response.json({ roomId: "abc", private: false }),
    () => Response.json({ roomId: "abc", private: true, matrixSeats: true }),
    () => {
      throw Error("offline");
    },
  ])
    await assert.rejects(start);
});

test("Scribble.rs clamps custom rounds and drawingTime options safely", async () => {
  let seenBody = "";
  const providers = loadProviders(
    {
      SCRIBBL_URL: "https://scribbl.example.org",
      SCRIBBL_UPSTREAM: "http://scribbl.internal",
    },
    async (_url, opts) => {
      seenBody = String(opts.body || "");
      return new Response("", {
        status: 302,
        headers: { location: "/ssrEnterLobby/clamped-room" },
      });
    },
  );
  const sc = registry(providers).get("scribbl-de").provider;
  let sess = await sc.createSession({
    gameId: "scribbl-de",
    options: { rounds: 99, drawingTime: 5 },
  });
  const form = new URLSearchParams(seenBody);
  assert.equal(form.get("rounds"), "10");
  assert.equal(form.get("drawing_time"), "30");
  assert.equal(form.get("public"), "false");
  await sc.closeSession(sess);

  sess = await sc.createSession({
    gameId: "scribbl-de",
    options: { rounds: null, drawingTime: "" },
  });
  const nullForm = new URLSearchParams(seenBody);
  assert.equal(nullForm.get("rounds"), "4");
  assert.equal(nullForm.get("drawing_time"), "80");
  await sc.closeSession(sess);

  sess = await sc.createSession({
    gameId: "scribbl-de",
    options: { rounds: false, drawingTime: false },
  });
  const boolForm = new URLSearchParams(seenBody);
  assert.equal(boolForm.get("rounds"), "4");
  assert.equal(boolForm.get("drawing_time"), "80");
  await sc.closeSession(sess);
});

test("pool fails over when an earlier slot errors and VTT rejects failed template uploads", async () => {
  const pool = require("./providers/pool");
  const p = pool([
    {
      slot: "first",
      version: "1",
      frameOrigins: () => [],
      shutdown() {},
      health: async () => ({ ready: false }),
      createSession: async () => {
        throw Object.assign(new Error("down"), { status: 502 });
      },
    },
    {
      slot: "second",
      version: "1",
      frameOrigins: () => [],
      shutdown() {},
      health: async () => ({ ready: true }),
      createSession: async () => ({ externalId: "ok" }),
    },
  ]);
  const created = await p.createSession({ gameId: "vtt-table" });
  assert.equal(created.externalId, "second:ok");

  const createVtt = require("./providers/vtt");
  const vtt = createVtt(
    {
      url: "https://vtt.example.org",
      presets: [
        {
          id: "vtt-custom",
          title: { de: "Custom", en: "Custom" },
          stateTemplate: { deck: [] },
        },
      ],
    },
    async () => new Response("err", { status: 500 }),
  );
  await assert.rejects(() => vtt.createSession({ gameId: "vtt-custom" }), {
    status: 502,
  });
});
