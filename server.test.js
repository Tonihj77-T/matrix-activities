const test = require("node:test"),
  a = require("node:assert/strict"),
  gateway = require("./server");
const room = "!test:local",
  alice = "@alice:local",
  bob = "@bob:remote",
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
test("Matrix authentication, room access, handoff and concurrent seats", async (t) => {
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
  async function post(
    action,
    body = {},
    token = "",
    status = 200,
    site = origin,
  ) {
    let res = await fetch(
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
  }
  const auth = { user: alice, room, access_token: "alice" };
  await post("openid", auth, "", 403, "https://evil.local");
  await post("openid", { ...auth, user: "@a:localhost" }, "", 401);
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
      body: "Matrix Activities · Vier in einer Reihe · https://activities.local/?roomId=%21test%3Alocal",
      "m.mentions": {},
    },
  ]);
  a.equal((await post("status", {}, A)).canAnnounce, false);
  table = (await post("join", table, B)).table;
  await post("start", table, B, 403);
  table = (await post("start", table, A)).table;
  await post("move", { ...table, col: 0 }, A);
  await post("move", { ...table, col: 1 }, A, 409);
  users = [alice, bot];
  await post(
    "move",
    { ...table, col: 1, revision: table.revision + 1 },
    B,
    403,
  );
  await post("status", {}, B, 403);
  a.equal((await post("status", {}, A)).table, null);
  const next = await post("create", { game: "reversi" }, A);
  await post("announce", next.table, A, 429);
  a.equal(notices.length, 1);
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
