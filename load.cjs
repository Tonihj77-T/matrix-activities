// Local gateway benchmark. Uses synthetic accounts and no external network.
const assert = require("node:assert/strict");
const gateway = require("./server");
const origin = "https://launcher.test";
const rooms = Array.from({ length: 10 }, (_, i) => "!room" + i + ":test");
const players = Array.from({ length: 40 }, (_, i) => "@player" + i + ":test");
const bot = "@bot:test";
let reads = 0;
const server = gateway(
  {
    BOT_ID: bot,
    BOT_TOKEN: "test",
    ORIGIN: origin,
    HOMESERVER: "https://test",
    ISSUERS: '{"test":"https://test"}',
    FRAMES: "https://host.test",
    ROOMS: rooms.join(" "),
    DB: ":memory:",
  },
  async (url) => {
    const path = new URL(url);
    if (path.pathname.endsWith("/userinfo"))
      return Response.json({ sub: path.searchParams.get("access_token") });
    const r = rooms.indexOf(
      decodeURIComponent(path.pathname.split("/").at(-2)),
    );
    assert.ok(r >= 0);
    reads++;
    return Response.json({
      chunk: [bot, ...players.slice(4 * r, 4 * r + 4)].map((user) => ({
        type: "m.room.member",
        content: { membership: "join" },
        state_key: user,
        event_id: "$" + user,
      })),
    });
  },
);
async function run() {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    async function post(action, body, token = "") {
      const res = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/v1/" + action,
        {
          method: "POST",
          headers: {
            origin,
            "Content-Type": "application/json",
            authorization: "Bearer " + token,
          },
          body: JSON.stringify(body),
        },
      );
      assert.equal(res.status, 200, action);
      return res.json();
    }
    const seats = await Promise.all(
      rooms.map(async (room, r) => {
        const users = players.slice(r * 4, r * 4 + 4);
        const tokens = await Promise.all(
          users.map(
            async (user) =>
              (await post("openid", { room, user, access_token: user })).token,
          ),
        );
        let { table } = await post("create", { game: "eights" }, tokens[0]);
        for (const token of tokens.slice(1))
          ({ table } = await post("join", table, token));
        await post("start", table, tokens[0]);
        return tokens.map((token, i) => ({ token, room, user: users[i] }));
      }),
    );
    const latencies = [],
      start = performance.now();
    await Promise.all(
      seats.flat().map(async ({ token, room, user }) => {
        for (let k = 0; k < 50; k++) {
          const time = performance.now();
          const result = await post("status", {}, token);
          latencies.push(performance.now() - time);
          assert.equal(result.room, room);
          assert.equal(result.user, user);
          assert.ok(result.table.state.hand.length);
          assert.equal(result.table.state.deck, undefined);
        }
      }),
    );
    latencies.sort((a, b) => a - b);
    console.log({
      requests: latencies.length,
      elapsedMs: Math.round(performance.now() - start),
      p95Ms: Math.ceil(latencies[Math.floor(latencies.length * 0.95)]),
      membershipReadsIncludingSetup: reads,
    });
  } finally {
    server.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
