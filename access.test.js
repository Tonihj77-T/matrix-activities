const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { createHash } = require("node:crypto");
const { loadProviders } = require("./providers/loader");
const origin = "https://games.test";
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
for (const type of ["vtt", "scribbl"])
  test(
    type +
      " terminates existing WebSockets and rejects revoked cookies and tickets",
    { timeout: 8000 },
    async (t) => {
      const backend = http.createServer((req, res) => {
        assert.ok(!req.headers.cookie?.includes("MatrixSeat"));
        if (req.url === "/v1/lobby") {
          res.setHeader("Content-Type", "application/json");
          res.end('{"lobbyId":"abc"}');
          return;
        }
        res.end("game");
      });
      backend.on("upgrade", (req, socket) => {
        assert.ok(!req.headers.cookie?.includes("MatrixSeat"));
        const accept = createHash("sha1")
          .update(
            req.headers["sec-websocket-key"] +
              "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
          )
          .digest("base64");
        socket.write(
          "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: " +
            accept +
            "\r\n\r\n",
        );
        socket.on("end", () => socket.destroy());
      });
      const upstream = await listen(backend);
      const provider = loadProviders({
        PROVIDERS: JSON.stringify([{ type, url: origin, upstream }]),
      }).at(-1);
      const local = await listen(provider.listener);
      t.after(() => {
        provider.shutdown();
        backend.close();
      });
      const args = { gameId: provider.listGames()[0].id };
      const session = await provider.createSession(args);
      await assert.rejects(provider.createSession(args));
      const issue = async (userId) =>
        new URL(
          (await provider.issueLaunch({ ...session, userId })).url,
        ).hash.slice(1);
      const claim = (ticket) =>
        fetch(local + "/_seat/", {
          method: "POST",
          headers: { origin, "X-Seat": ticket },
        });
      const access = (cookie) => fetch(local + "/", { headers: { cookie } });
      const open = (cookie) =>
        new Promise((resolve, reject) => {
          http
            .get(local + "/ws", {
              headers: {
                origin,
                cookie,
                connection: "Upgrade",
                upgrade: "websocket",
                "sec-websocket-key": "MTIzNDU2Nzg5MDEyMzQ1Ng==",
                "sec-websocket-version": "13",
              },
            })
            .on("upgrade", (_, socket) => resolve(socket))
            .on("error", reject);
        });
      async function login(user) {
        const ticket = await issue(user);
        const res = await claim(ticket);
        assert.equal(res.status, 200);
        assert.equal((await claim(ticket)).status, 403);
        assert.ok(
          (await res.json()).path.startsWith(
            type === "vtt" ? "/vtt-" : "/lobby/",
          ),
        );
        const cookie = res.headers.get("set-cookie").split(";")[0];
        assert.equal(await (await access(cookie)).text(), "game");
        return { cookie, socket: await open(cookie) };
      }
      const a = await login("a"),
        b = await login("b");
      const pending = await issue("a");
      const closed = once(a.socket, "close");
      a.socket.resume();
      await provider.revokeParticipant({ ...session, userId: "a" });
      await closed;
      assert.equal((await claim(pending)).status, 403);
      assert.equal((await access(a.cookie)).status, 403);
      await assert.rejects(open(a.cookie));
      assert.equal((await access(b.cookie)).status, 200);
      assert.equal(b.socket.destroyed, false);
      const ended = once(b.socket, "close");
      b.socket.resume();
      await provider.closeSession(session);
      await ended;
      assert.equal((await access(b.cookie)).status, 403);
    },
  );

for (const type of ["vtt", "scribbl"])
  test(
    type +
      " allocates concurrent isolated tables and restores stable assignments after reordering",
    async () => {
      const extra = ["second", "third"].map((slot, index) => ({
        slot,
        port: 3110 + index,
        url: "https://" + slot + ".test",
        upstream: "http://" + slot,
      }));
      const load = (instances) =>
        loadProviders(
          {
            PROVIDERS: JSON.stringify([
              { type, url: origin, upstream: "http://primary", instances },
            ]),
          },
          async () => Response.json({ lobbyId: "private" }),
        ).at(-1);
      const first = load(extra);
      const args = { gameId: first.listGames()[0].id };
      const sessions = await Promise.all(
        [0, 1, 2].map(() => first.createSession(args)),
      );
      assert.equal(new Set(sessions.map((s) => s.externalId)).size, 3);
      await assert.rejects(first.createSession(args), { status: 409 });
      const second = load([...extra].reverse());
      for (const session of sessions) second.restoreSession(session);
      await assert.rejects(second.createSession(args), { status: 409 });
      const urls = await Promise.all(
        sessions.map((session) =>
          second.issueLaunch({ ...session, userId: "@a:test" }),
        ),
      );
      assert.deepEqual(
        urls.map((x) => new URL(x.url).origin),
        [origin, ...extra.map((s) => s.url)],
      );
      await second.closeSession(sessions[1]);
      const next = await second.createSession(args);
      assert.match(next.externalId, /^second:/);
      assert.throws(() => load([{ ...extra[0], upstream: "http://primary" }]));
    },
  );

test("scribbl proxy blocks lobby creation and pins lobby-id cookie", async (t) => {
  const seenCookies = [];
  const backend = http.createServer((req, res) => {
    if (req.url === "/v1/lobby" && req.method === "POST") {
      res.setHeader("Content-Type", "application/json");
      res.end('{"lobbyId":"abc"}');
      return;
    }
    seenCookies.push(req.headers.cookie || "");
    res.setHeader("Set-Cookie", [
      "lobby-id=hijack; Path=/",
      "usersession=u123; Path=/",
    ]);
    res.end("ok");
  });
  const upstream = await listen(backend);
  const provider = loadProviders({
    PROVIDERS: JSON.stringify([{ type: "scribbl", url: origin, upstream }]),
  }).at(-1);
  const local = await listen(provider.listener);
  t.after(() => {
    provider.shutdown();
    backend.close();
  });
  const session = await provider.createSession({
    gameId: provider.listGames()[0].id,
  });
  const launch = await provider.issueLaunch({ ...session, userId: "@a:test" });
  const ticket = new URL(launch.url).hash.slice(1);
  const claimed = await fetch(local + "/_seat/", {
    method: "POST",
    headers: { origin, "X-Seat": ticket },
  });
  const cookie = claimed.headers.get("set-cookie").split(";")[0];

  for (const badPath of [
    "/v1/lobby",
    "/v1/./lobby",
    "/v1/%6cobby",
    "/v1/lobby%2f%2e",
    "/v1/lobby%2f..%2flobby",
    "/v1/lobby%2f.",
  ]) {
    const blocked = await fetch(local + badPath, {
      method: "POST",
      headers: { origin, cookie },
    });
    assert.equal(blocked.status, 403);
  }
  const ok1 = await fetch(local + "/lobby/abc", { headers: { cookie } });
  assert.equal(ok1.status, 200);
  const ok2 = await fetch(local + "/lobby/abc", { headers: { cookie } });
  assert.equal(ok2.status, 200);
  assert.ok(seenCookies[1].includes("lobby-id=abc"));
  assert.ok(!seenCookies[1].includes("hijack"));
  assert.ok(seenCookies[1].includes("usersession=u123"));
});
