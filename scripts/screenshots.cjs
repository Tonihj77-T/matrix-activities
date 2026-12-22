const gateway = require("../server"),
  { chromium } = require("playwright-core");
const origin = "https://activities.local",
  room = "!spieleabend:local",
  alice = "@alice:local",
  bob = "@bob:local",
  bot = "@bot:local";
const server = gateway(
  {
    BOT_ID: bot,
    BOT_TOKEN: "test",
    ORIGIN: origin,
    HOMESERVER: "https://local",
    ISSUERS: '{"local":"https://local"}',
    FRAMES: "https://client.local",
    ROOMS: room,
    DB: ":memory:",
  },
  async (url) =>
    url.includes("userinfo")
      ? Response.json({ sub: url.endsWith("alice") ? alice : bob })
      : Response.json({
          chunk: [alice, bob, bot].map((u) => ({
            type: "m.room.member",
            content: { membership: "join" },
            event_id: "$" + u,
            state_key: u,
          })),
        }),
);
async function capture() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const local = "http://127.0.0.1:" + server.address().port;
    async function post(action, body, token) {
      const res = await fetch(local + "/api/v1/" + action, {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw Error(action + " " + res.status);
      return res.json();
    }
    const login = async (user) =>
      (
        await post(
          "openid",
          { room, user, access_token: user.slice(1, -6) },
          "",
        )
      ).token;
    const A = await login(alice),
      B = await login(bob);
    const desktop = { width: 1152, height: 800 },
      mobile = { width: 390, height: 844 };
    const page = await browser.newPage({ viewport: desktop, locale: "de-DE" });
    page.setDefaultTimeout(5000);
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (!req.url().startsWith(origin + "/")) return route.abort();
      await route.fulfill({
        response: await route.fetch({ url: req.url().replace(origin, local) }),
      });
    });
    await page.addInitScript(
      ([key, value]) => sessionStorage.setItem(key, value),
      ["session" + JSON.stringify([room, alice]), A],
    );
    const open = () =>
      page.goto(
        origin +
          "/widget?" +
          new URLSearchParams({ roomId: room, userId: alice }),
      );
    async function shot(name, size = desktop) {
      await page.setViewportSize(size);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: "docs/screenshots/" + name + ".png",
        animations: "disabled",
        fullPage: true,
      });
    }
    await open();
    await page.getByText("Spiel auswählen").waitFor();
    await shot("katalog");
    async function play(game, moves = []) {
      let { table } = await post("create", { game }, A);
      async function step(action, token, data = {}) {
        table = (
          await post(
            action,
            { id: table.id, revision: table.revision, ...data },
            token,
          )
        ).table;
      }
      await step("join", B);
      if (game === "connect4") {
        await open();
        await page.getByText("Starten", { exact: true }).waitFor();
        await shot("tisch");
      }
      await step("start", A);
      for (const [i, col] of moves.entries()) {
        await step("move", i % 2 ? B : A, { col });
      }
      await open();
      await page.getByText(/Zur Lobby/).waitFor();
      if (game !== "connect4") {
        await page.getByText(/Zur Lobby/).click();
        await page
          .locator(".table-card")
          .filter({ hasText: game === "eights" ? "Wilde Acht" : "Schach" })
          .getByText("Öffnen")
          .click();
        await page.getByText(/Zur Lobby/).waitFor();
      }
      await shot(game);
      await shot(game + "-mobil", mobile);
      await page.getByText(/Zur Lobby/).click();
    }
    await play("connect4", [3, 2, 2, 4, 3, 3, 4, 1, 5, 2, 2, 4]);
    await play("eights");
    await page.getByText("Aktive Tische im Raum (2)").waitFor();
    await shot("lobby");
    await page.setViewportSize(mobile);
    await page.getByRole("searchbox").fill("schach");
    await page
      .locator(".catalog button:visible")
      .nth(1)
      .waitFor({ state: "hidden" });
    await shot("suche-mobil", mobile);
    await play("chess");
  } finally {
    await browser.close();
    server.close();
  }
}
capture();
