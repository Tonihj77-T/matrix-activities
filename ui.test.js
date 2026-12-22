const test = require("node:test"),
  assert = require("node:assert/strict"),
  { execFileSync } = require("node:child_process"),
  { chromium } = require("playwright-core"),
  gateway = require("./server");

function findBrowser() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  for (const bin of ["google-chrome", "chromium", "chromium-browser"]) {
    try {
      const out = execFileSync("which", [bin], { encoding: "utf8" }).trim();
      if (out) return out;
    } catch {
      // try next
    }
  }
  return null;
}

const executablePath = findBrowser();

test(
  "Call-Integrated Activities View keeps live call iframe uninterrupted across multi-table & remote provider flows",
  { skip: !executablePath && "Chromium not available" },
  async (t) => {
    const room = "!calltest:local";
    const alice = "@alice:local";
    const bot = "@bot:local";
    const origin = "https://activities.local";
    const callUrl = "https://call.local/room";

    const server = gateway(
      {
        BOT_ID: bot,
        BOT_TOKEN: "test",
        ORIGIN: origin,
        HOMESERVER: "https://local",
        ISSUERS: '{"local":"https://local"}',
        FRAMES: "https://client.local",
        ROOMS: room,
        VTT_UPSTREAM: "http://vtt.internal",
        VTT_URL: "https://vtt.local",
        CALL_URL: callUrl,
        CALL_ORIGINS: "https://call.local",
        DB: ":memory:",
      },
      async (url) => {
        if (url.includes("userinfo")) return Response.json({ sub: alice });
        return Response.json({
          chunk: [alice, bot].map((u) => ({
            type: "m.room.member",
            content: { membership: "join" },
            event_id: "$" + u,
            state_key: u,
          })),
        });
      },
      { accessEphemeral: true },
    );
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const localOrigin = "http://127.0.0.1:" + server.address().port;
    const browser = await chromium.launch({
      executablePath,
      args: ["--no-sandbox"],
    });
    t.after(async () => {
      await browser.close();
      server.close();
    });

    const context = await browser.newContext();
    let callLoads = 0;
    let vttLoads = 0;

    await context.route("https://activities.local/**", async (route) => {
      const req = route.request();
      const target = req.url().replace(origin, localOrigin);
      const headers = { ...req.headers() };
      if (headers.origin === origin) headers.origin = origin;
      const res = await fetch(target, {
        method: req.method(),
        headers,
        body: req.postData() || undefined,
      });
      const body = Buffer.from(await res.arrayBuffer());
      const resHeaders = Object.fromEntries(res.headers.entries());
      await route.fulfill({
        status: res.status,
        headers: resHeaders,
        body,
      });
    });

    await context.route("https://call.local/**", async (route) => {
      callLoads++;
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><body><div id='call-live'>LIVE_CALL</div></body>",
      });
    });

    await context.route("https://vtt.local/**", async (route) => {
      vttLoads++;
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><body><div id='vtt-live'>VTT_BOARD</div></body>",
      });
    });

    // Obtain a real session token via OpenID and handoff code to enter /call directly.
    const authRes = await fetch(localOrigin + "/api/v1/openid", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
      },
      body: JSON.stringify({ user: alice, room, access_token: "tok" }),
    });
    const { token } = await authRes.json();

    const page = await context.newPage();
    await page.addInitScript(
      ({ storeKey, tok }) => {
        window.sessionStorage.setItem(storeKey, tok);
      },
      {
        storeKey: "session" + JSON.stringify([room, alice]),
        tok: token,
      },
    );

    await page.goto(
      `${origin}/call?roomId=${encodeURIComponent(room)}&userId=${encodeURIComponent(alice)}`,
    );

    // 1. Lobby loads and Call iframe is mounted live side-by-side.
    await page.getByText("Spiel auswählen").waitFor();
    await page.locator("iframe.call-frame").waitFor();
    assert.equal(callLoads, 1);

    const search = page.getByRole("searchbox");
    const desktop = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await search.fill("gamenest chinese chess");
    assert.equal(await page.locator(".catalog button:visible").count(), 1);
    await page.getByText("Xiangqi").waitFor({ timeout: 2000 });
    await search.fill("doesnotexist");
    await page
      .getByText("Keine Treffer in dieser Kategorie.")
      .waitFor({ timeout: 2000 });
    await search.fill("");
    await page.setViewportSize(desktop);
    assert.equal(callLoads, 1);

    // Verify Call iframe has media permissions and layout toggles work.
    const callAllow = await page
      .locator("iframe.call-frame")
      .getAttribute("allow");
    assert.ok(callAllow.includes("camera"));
    assert.ok(callAllow.includes("microphone"));
    await page.getByRole("button", { name: "Spiel", exact: true }).click();
    assert.ok(
      (await page.locator("#workspace").getAttribute("class")).includes(
        "layout-activity",
      ),
    );
    await page.getByRole("button", { name: "Geteilt", exact: true }).click();

    // 2. Create and start a VirtualTabletop remote activity inside the Call View.
    await page.getByText("VirtualTabletop: Freier Tisch").click();
    await page.getByRole("button", { name: "Starten" }).click();
    await page.locator("iframe.activity-frame").waitFor();
    assert.equal(vttLoads, 1);

    // Verify game iframe is sandboxed and does NOT have media allow attribute.
    const actAllow = await page
      .locator("iframe.activity-frame")
      .getAttribute("allow");
    assert.equal(actAllow, null);
    const actSandbox = await page
      .locator("iframe.activity-frame")
      .getAttribute("sandbox");
    assert.ok(actSandbox.includes("allow-scripts"));

    // 3. Switch back to lobby, create a second concurrent game (Tic-Tac-Toe), verify 2 active tables.
    await page.getByRole("button", { name: /Zur Lobby/ }).click();
    await page.getByText("Aktive Tische im Raum (1)").waitFor();
    await page.getByText("Tic-Tac-Toe").click();
    await page.getByRole("button", { name: /Zur Lobby \(2\)/ }).click();
    await page.getByText("Aktive Tische im Raum (2)").waitFor();

    // 4. Throughout all table switches & remote launches, the Call iframe NEVER reloaded!
    assert.equal(callLoads, 1);
  },
);

test(
  "external game seats enforce every ancestor in nested Matrix clients",
  { skip: !executablePath && "Chromium not available", timeout: 30000 },
  async (t) => {
    const http = require("node:http"),
      https = require("node:https"),
      fs = require("node:fs"),
      { once } = require("node:events");
    const { loadProviders } = require("./providers/loader");
    const dir = fs.mkdtempSync(
      require("node:path").join(require("node:os").tmpdir(), "seat-tls-"),
    );
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const key = dir + "/key",
      cert = dir + "/cert";
    execFileSync(
      "openssl",
      [
        "req",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-x509",
        "-days",
        "1",
        "-subj",
        "/CN=games.test",
        "-keyout",
        key,
        "-out",
        cert,
      ],
      { stdio: "ignore" },
    );
    const listen = async (s) => {
      s.listen(0, "127.0.0.1");
      await once(s, "listening");
      t.after(() => {
        s.closeAllConnections();
        s.close();
      });
      return s.address().port;
    };
    const backend = http.createServer((req, res) => {
      if (req.url === "/v1/lobby") {
        res.setHeader("Content-Type", "application/json");
        return res.end('{"lobbyId":"abc"}');
      }
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'self'; img-src 'self'",
      );
      res.setHeader("Content-Type", "text/html");
      res.end("<strong>Game ready</strong>");
    });
    const upstream = "http://127.0.0.1:" + (await listen(backend));
    const browser = await chromium.launch({
      executablePath,
      args: [
        "--no-sandbox",
        "--no-proxy-server",
        "--host-resolver-rules=MAP *.test 127.0.0.1",
      ],
    });
    t.after(() => browser.close());
    const tls = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
    let target;
    const hosts = https.createServer(tls, (req, res) => {
      res.setHeader("Content-Type", "text/html");
      if (req.headers.host.startsWith("activities.test:"))
        res.end(
          '<iframe sandbox="allow-scripts allow-same-origin allow-forms allow-popups" src="' +
            target +
            '"></iframe>',
        );
      else res.end('<iframe src="' + activities + '/widget"></iframe>');
    });
    const port = await listen(hosts);
    const activities = "https://activities.test:" + port,
      clients = ["https://sable.test:" + port, "https://element.test:" + port];
    for (const type of ["vtt", "scribbl"]) {
      const server = https.createServer({
        key: fs.readFileSync(key),
        cert: fs.readFileSync(cert),
      });
      const url = "https://games.test:" + (await listen(server));
      const realPort = Number(
        process.env[type === "vtt" ? "VTT_TEST_PORT" : "SCRIBBL_TEST_PORT"],
      );
      const p = loadProviders({
        ORIGIN: activities,
        FRAMES: clients.join(" ") + " vector://vector",
        PROVIDERS: JSON.stringify([
          {
            type,
            url,
            upstream: realPort ? "http://127.0.0.1:" + realPort : upstream,
          },
        ]),
      }).at(-1);
      server.on("request", (req, res) => p.listener.emit("request", req, res));
      t.after(() => p.shutdown());
      const session = await p.createSession({
        gameId: p.listGames()[0].id,
        hostUser: "@a:test",
      });
      if (realPort) {
        server.on("upgrade", (req, socket, head) =>
          p.listener.emit("upgrade", req, socket, head),
        );
        await playAtTable(
          browser,
          p,
          session,
          clients,
          type,
          (value) => (target = value),
        );
        continue;
      }
      for (const client of [...clients, "https://unknown.test:" + port]) {
        const page = await browser.newPage({ ignoreHTTPSErrors: true });
        const launch = await p.issueLaunch({
          ...session,
          userId: "@player:test",
        });
        target = launch.url;
        const blocked = clients.includes(client)
          ? null
          : page.waitForEvent("console", {
              predicate: (m) => m.text().includes("frame-ancestors"),
              timeout: 5000,
            });
        await page.goto(client);
        const game = page
          .frameLocator("iframe")
          .frameLocator("iframe")
          .getByText("Game ready");
        if (blocked) {
          await blocked;
          assert.equal(await game.count(), 0);
        } else await game.waitFor({ timeout: 4000 });
        await page.close();
      }
    }
  },
);

async function playAtTable(browser, p, session, clients, type, setTarget) {
  const pages = [],
    sockets = [],
    events = [[], []];
  async function until(predicate) {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail(
      type +
        " event timeout " +
        JSON.stringify(events.map((list) => list.map((m) => m.func || m.type))),
    );
  }
  for (const [i, client] of clients.entries()) {
    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    pages.push(page);
    setTarget(
      (await p.issueLaunch({ ...session, userId: i ? "@b:test" : "@a:test" }))
        .url,
    );
    page.on("websocket", (ws) => {
      sockets[i] = ws;
      ws.on("framereceived", ({ payload }) =>
        events[i].push(JSON.parse(payload)),
      );
    });
    await page.goto(client);
    await until(() =>
      events[i].some((m) => m.type === "ready" || m.func === "state"),
    );
  }
  if (type === "scribbl") {
    const button = (page) =>
      page
        .frameLocator("iframe")
        .frameLocator("iframe")
        .locator("#force-start-button");
    assert.equal(await button(pages[1]).isVisible(), false);
    await button(pages[0]).click({ timeout: 4000 });
    await until(() =>
      events.every((list) => list.some((m) => m.type === "next-turn")),
    );
  } else {
    await until(() =>
      events.every((list) =>
        list.some(
          (m) =>
            m.func === "meta" &&
            m.args.activePlayers?.slice().sort().join(",") === "a,b",
        ),
      ),
    );
  }
  const closed = sockets[1].waitForEvent("close", { timeout: 5000 });
  await p.revokeParticipant({ ...session, userId: "@b:test" });
  await closed;
  assert.equal(sockets[0].isClosed(), false);
  await p.closeSession(session);
  for (const page of pages) await page.close();
}
