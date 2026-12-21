const assert = require("node:assert/strict");
const create = require("../providers/gamenest-remote");
const registry = require("../providers/registry");
const origin = "https://games.invalid";
const local = "http://127.0.0.1:" + Number(process.env.PORT);
const provider = create(
  { url: origin, token: process.env.GAMENEST_TOKEN },
  (url, options) => fetch(url.replace(origin, local), options),
);
async function join(session, gameId, i, sockets) {
  const { url } = await provider.issueLaunch({
    ...session,
    gameId,
    userId: "@player" + i + ":test",
  });
  const params = new URLSearchParams(new URL(url).hash.slice(1));
  const ws = new WebSocket(local.replace("http:", "ws:"));
  sockets.push(ws);
  const msg = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("join timeout")), 4000);
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          type: "join_room",
          data: {
            roomId: session.externalId,
            matrixTicket: params.get("matrixTicket"),
          },
        }),
      );
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (["room_joined", "error"].includes(m.type)) {
        clearTimeout(timer);
        resolve(m);
      }
    };
    ws.onerror = reject;
  });
  assert.equal(msg.type, "room_joined");
  assert.equal(msg.roomId, session.externalId);
  assert.equal(msg.game, session.meta.remoteGame);
  assert.equal(msg.isPrivate, true);
  assert.equal(msg.playerIndex, i);
}
function receive(ws, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(type + " timeout")), 5000);
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === type || m.type === "error") {
        clearTimeout(timer);
        if (m.type === "error") reject(Error(m.message));
        else resolve(m);
      }
    };
  });
}
async function run() {
  const reg = registry([provider]);
  await reg.refresh();
  assert.ok(reg.catalog.length);
  let passed = 0;
  for (const { id: gameId, min, max } of reg.catalog) {
    const sockets = [];
    let session;
    try {
      session = await provider.createSession({
        gameId,
        hostUser: "@player0:test",
      });
      for (let i = 0; i < Math.min(max, Math.max(min, 2)); i++)
        await join(session, gameId, i, sockets);
      for (const ws of sockets.slice(1)) {
        const ready = receive(sockets[0], "room_update");
        ws.send(JSON.stringify({ type: "player_ready" }));
        await ready;
      }
      const views = Promise.all(
        sockets.map((ws) => receive(ws, "game_started")),
      );
      sockets[0].send(JSON.stringify({ type: "start_game" }));
      for (const view of await views) assert.ok(view.state);
      passed++;
    } catch (e) {
      console.error(gameId, e.message);
    } finally {
      if (session) await provider.closeSession(session);
      for (const ws of sockets) ws.close();
    }
  }
  console.log(
    passed,
    "of",
    reg.catalog.length,
    "private games started with player views",
  );
  assert.equal(passed, reg.catalog.length);
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
