const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const create = require("../providers/gamenest-remote");
const registry = require("../providers/registry");
const origin = "https://games.invalid";
const local = "http://127.0.0.1:" + Number(process.env.PORT);
const provider = create(
  { url: origin, token: process.env.GAMENEST_TOKEN },
  (url, options) => fetch(url.replace(origin, local), options),
);
async function run() {
  const reg = registry([provider]);
  await reg.refresh();
  console.log(reg.catalog.length, "games");
  assert.ok(reg.get("gn-chess"));
  const gameId = "gn-connect4";
  assert.ok(reg.get(gameId));
  const session = await provider.createSession({ gameId, hostUser: "@a:test" });
  assert.ok(session.meta.matrixSeats);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const pages = [],
      moves = [];
    const verifyRevoked = async (url) => {
      const ws = new WebSocket(local.replace("http:", "ws:"));
      try {
        const params = new URLSearchParams(new URL(url).hash.slice(1));
        const response = await new Promise((resolve, reject) => {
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
          ws.onmessage = (e) => resolve(JSON.parse(e.data));
          ws.onerror = reject;
          setTimeout(() => reject(Error("socket timeout")), 5000).unref();
        });
        assert.equal(response.type, "error");
      } finally {
        ws.close();
      }
    };
    for (const [i, userId] of ["@a:test", "@b:test"].entries()) {
      const { url } = await provider.issueLaunch({
        ...session,
        gameId,
        userId,
      });
      const page = await browser.newPage();
      pages.push(page);
      page.on("pageerror", (e) => console.error(e.message));
      moves.push(
        new Promise((resolve) =>
          page.on("websocket", (ws) =>
            ws.on("framereceived", ({ payload }) => {
              const m = JSON.parse(payload);
              if (m.type === "game_state" && m.state?.board?.flat().includes(0))
                resolve(m.state.board);
            }),
          ),
        ),
      );
      const joined = new Promise((resolve) =>
        page.on("websocket", (ws) =>
          ws.on("framereceived", ({ payload }) => {
            const m = JSON.parse(payload);
            if (m.type === "room_joined") resolve(m);
          }),
        ),
      );
      await page.goto(url.replace(origin, local));
      const msg = await Promise.race([
        joined,
        new Promise((_, reject) =>
          setTimeout(() => reject(Error("join timeout")), 6000).unref(),
        ),
      ]);
      assert.equal(msg.roomId, session.externalId);
      assert.equal(msg.playerIndex, i);
      assert.equal(msg.game, "connect4");
      assert.equal(msg.isPrivate, true);
      await verifyRevoked(url);
    }
    console.log("Two separate seats joined");
    await pages[1].locator("#readyBtn").click({ timeout: 3000 });
    await pages[0].locator("#startGameBtn").click({ timeout: 3000 });
    for (const p of pages)
      await p
        .locator("#gameStage")
        .waitFor({ state: "visible", timeout: 7000 });
    await pages[0]
      .locator("#boardArea canvas")
      .first()
      .click({ timeout: 5000 });
    const [a, b] = await Promise.race([
      Promise.all(moves),
      new Promise((_, reject) =>
        setTimeout(() => reject(Error("move timeout")), 5000).unref(),
      ),
    ]);
    assert.deepEqual(a, b);
    const pending = await provider.issueLaunch({
      ...session,
      gameId,
      userId: "@b:test",
    });
    const disconnected = pages[1].waitForEvent("websocket", { timeout: 8000 });
    await provider.renewParticipants({ ...session, users: ["@a:test"] });
    await verifyRevoked(pending.url);
    await disconnected;
    await verifyRevoked(pages[1].url());
    await provider.closeSession(session);
    await assert.rejects(
      provider.issueLaunch({ ...session, gameId, userId: "@a:test" }),
    );
    console.log("Move synchronized, ticket revoked and room closed");
  } finally {
    await browser.close();
    await provider.closeSession(session);
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
