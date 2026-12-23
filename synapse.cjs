const gateway = require("./server"),
  { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
const local = "http://127.0.0.1:" + (process.env.SYNAPSE_PORT || 18008),
  origin = "https://activities.test";
async function mx(path, body, account, method = "POST") {
  const r = await fetch(local + "/_matrix/client/v3/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(account ? { Authorization: "Bearer " + account.access_token } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error(path + " " + (await r.text()));
  return r.json();
}
let step = "init";
async function main() {
  step = "register-users";
  const password = crypto.randomUUID();
  const register = () =>
    mx("register", {
      auth: { type: "m.login.dummy" },
      username: "u" + crypto.randomUUID().slice(0, 8),
      password,
    });
  const [a, b, bot] = await Promise.all([register(), register(), register()]);
  const { room_id: room } = await mx(
    "createRoom",
    { invite: [b.user_id, bot.user_id] },
    a,
  );
  for (const u of [b, bot]) await mx("join/" + encodeURIComponent(room), {}, u);
  {
    const path =
      "rooms/" + encodeURIComponent(room) + "/state/m.room.power_levels";
    const powers = await mx(path, undefined, a, "GET");
    if (process.env.RTC_QA) powers.users[b.user_id] = 50;
    powers.events = { ...powers.events, "im.vector.modular.widgets": 0 };
    await mx(path, powers, a, "PUT");
  }
  const sable = process.env.SABLE_DIR
    ? await require("./sable.cjs").serve(local)
    : null;
  let desktop;
  if (process.env.QA_DESKTOP_PORT) {
    const port = Number(process.env.QA_DESKTOP_PORT);
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
    desktop = await chromium.connectOverCDP("http://127.0.0.1:" + port);
  }
  const real = !!(desktop || sable || process.env.ELEMENT_DIR);
  const server = gateway(
    {
      BOT_ID: bot.user_id,
      BOT_TOKEN: bot.access_token,
      ORIGIN: origin,
      HOMESERVER: "https://test.local",
      ISSUERS: '{"test.local":"https://test.local"}',
      FRAMES: desktop ? "vector://vector" : sable?.host || "https://host.test",
      ROOMS: room,
      ROOM_NOTICES: "true",
      AUTO_WIDGET: "true",
      DB: ":memory:",
    },
    (url, o) => fetch(url.replace("https://test.local", local), o),
  );
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let browser;
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    const widgetPath =
      "rooms/" +
      encodeURIComponent(room) +
      "/state/im.vector.modular.widgets/activities";
    let installed;
    for (let i = 0; i < 60 && !installed; i++) {
      installed = await mx(widgetPath, undefined, a, "GET").catch(() => null);
      if (!installed) await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(
      installed?.url,
      origin +
        "/widget?widgetId=$matrix_widget_id&roomId=$matrix_room_id&userId=$matrix_user_id",
    );
    console.log("Automatic widget installation verified");
    const proof = await mx(
      "user/" + encodeURIComponent(a.user_id) + "/openid/request_token",
      {},
      a,
    );
    const res = await fetch(base + "/api/v1/openid", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ ...proof, room, user: a.user_id }),
    });
    assert.equal(res.status, 200, "Synapse OpenID");
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
      args: [
        "--no-sandbox",
        ...(process.env.RTC_QA
          ? [
              "--use-fake-device-for-media-stream",
              "--use-fake-ui-for-media-stream",
              "--autoplay-policy=no-user-gesture-required",
            ]
          : []),
        ...(sable
          ? ["--ignore-certificate-errors-spki-list=" + sable.pin]
          : []),
      ],
    });
    async function signIn(u, width, widget = false, context) {
      const p =
        widget && desktop
          ? desktop.contexts()[0].pages()[0]
          : context
            ? await context.newPage()
            : await browser.newPage({ viewport: { width, height: 800 } });
      if (widget && desktop) {
        assert.ok(
          p &&
            (await p.evaluate(
              () =>
                location.origin === "vector://vector" &&
                !localStorage.getItem("mx_user_id") &&
                !localStorage.getItem("mx_access_token"),
            )),
          "Use an isolated, signed-out Element Desktop test profile",
        );
      }
      if (real)
        await p.route("**/*", (route) =>
          desktop && route.request().url().startsWith("vector://vector/")
            ? route.continue()
            : route.abort(),
        );
      p.setDefaultTimeout(real ? 20000 : 9000);
      p.on("pageerror", (e) => console.error(e.message));
      await p.route(origin + "/**", async (route) => {
        const r = route.request();
        const resp = await fetch(r.url().replace(origin, base), {
          method: r.method(),
          headers: r.headers(),
          body: r.postData(),
        });
        if (!resp.ok) console.error(r.url(), resp.status);
        await route.fulfill({
          status: resp.status,
          headers: Object.fromEntries(resp.headers),
          body: Buffer.from(await resp.arrayBuffer()),
        });
      });
      if (widget && real) {
        if (sable)
          return require("./sable.cjs").signIn(p, {
            host: sable.host,
            user: u.user_id,
            password,
          });
        return require("./element.cjs")(p, {
          mx,
          room,
          u,
          origin,
          local,
          desktop,
        });
      }
      if (widget) {
        const credentials = await mx(
          "user/" + encodeURIComponent(u.user_id) + "/openid/request_token",
          {},
          u,
        );
        const url =
          origin +
          "/widget?" +
          new URLSearchParams({
            widgetId: "test",
            roomId: room,
            userId: u.user_id,
          });
        await p.route("https://host.test/", (route) =>
          route.fulfill({
            contentType: "text/html",
            body: `<script>
window.onmessage=({data,source,origin})=>{
if(origin!=="https://activities.test"||data.api!=="fromWidget")return
const response=data.action==="get_openid"?{state:"allowed",...${JSON.stringify(credentials)}}:{supported_versions:[]}
source.postMessage({...data,response},origin)
if(data.action==="supported_api_versions"&&!window.started){
window.started=true
source.postMessage({api:"toWidget",action:"capabilities",requestId:"req",widgetId:"test",data:{}},origin)
}
}
</script><iframe src="${url}"></iframe>`,
          }),
        );
        await p.goto("https://host.test/");
        const frame = p.frameLocator("iframe");
        await frame.getByText("Mit Matrix anmelden").click();
        await frame.getByText("Spiel auswählen").waitFor();
        await frame.getByText("Im Browser fortsetzen").click();
        await frame.getByText(/Jetzt öffnen/).waitFor();
        await p.close();
        return;
      }
      await p.goto(
        origin +
          "/?roomId=" +
          encodeURIComponent(room) +
          "&userId=" +
          encodeURIComponent(u.user_id),
      );
      await p.getByText("Bestätigungscode anfordern").click();
      await mx(
        "rooms/" +
          encodeURIComponent(room) +
          "/send/m.room.message/" +
          crypto.randomUUID(),
        { msgtype: "m.text", body: await p.locator("code").innerText() },
        u,
        "PUT",
      );
      await p.getByText("Gesendet, anmelden").click();
      await p.getByText("Spiel auswählen").waitFor();
      return p;
    }

    const call = process.env.RTC_QA
      ? await require("./rtc.cjs")({ browser, local, room, a, b })
      : null;
    if (call) {
      const { token } = await res.json();
      const status = await fetch(base + "/api/v1/status", {
        method: "POST",
        headers: {
          origin,
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        body: "{}",
      });
      const { rtc } = await status.json();
      assert.deepEqual(
        [...rtc.participants].sort(),
        [a.user_id, b.user_id].sort(),
        "both call members via filtered sync",
      );
      console.log("Both live MatrixRTC memberships confirmed");
    }
    step = "widget-api-test";
    if (!real) {
      await signIn(a, 700, true);
      console.log("Cross-origin Widget API passed");
    }
    step = "browser-signin";
    const [one, two] = await Promise.all([
      call
        ? signIn(a, 1280, false, call.contexts[0])
        : real
          ? signIn(a, 1280, true)
          : signIn(a, 390),
      signIn(b, 980, false, call?.contexts[1]),
    ]);
    step = "create-table";
    await one.getByText("Vier in einer Reihe").click();
    if (!real) {
      step = "announce-click";
      await one.getByText("Im Raum ankündigen").click();
      step = "announce-confirm";
      await one.getByRole("button", { name: "Jetzt senden" }).click();
      step = "announce-detached";
      await one.getByText("Im Raum ankündigen").waitFor({ state: "detached" });
      const history = await mx(
        "rooms/" + encodeURIComponent(room) + "/messages?dir=b&limit=10",
        undefined,
        b,
        "GET",
      );
      const notices = history.chunk.filter(
        (e) => e.sender === bot.user_id && e.content?.msgtype === "m.notice",
      );
      assert.equal(notices.length, 1);
      assert.ok(
        notices[0].content.body.includes(
          origin + "/?" + new URLSearchParams({ roomId: room }) + "&tableId=",
        ),
      );
      console.log("Room announcement verified");
    }
    step = "join-and-start";
    await two.getByRole("button", { name: "Beitreten", exact: true }).click();
    await one.getByRole("button", { name: "Starten", exact: true }).click();
    await call?.check("game started");
    for (let n = 0; n < 7; n++) {
      step = "move-" + n;
      const p = n % 2 ? two : one;
      await p.getByText("Du bist dran").waitFor();
      if (n === (real ? 3 : 2)) {
        step = "reload-mid-turn-" + n;
        await p.reload();
        await p.getByText("Du bist dran").waitFor();
        await call?.check("mid-turn reload");
      }
      await p
        .locator(".c4-grid button.c4-cell")
        .nth(n % 2)
        .click();
    }
    step = "verify-winner";
    const winnerShort = a.user_id.slice(1, a.user_id.indexOf(":"));
    await two.getByText("Gewonnen hat " + winnerShort).waitFor();
    await call?.check("game won");
    step = "close-table";
    await one
      .getByRole("button", { name: "Tisch schließen", exact: true })
      .click();
    await two.getByText("Spiel auswählen").waitFor();
    await call?.check("table closed");
    console.log(
      "Synapse OpenID, two Chromium sessions, reconnect and win passed",
    );
  } finally {
    await browser?.close();
    await desktop?.close();
    server.close();
    sable?.close();
  }
}
main().catch((e) => {
  console.error("Failed at step:", step, e);
  if (process.env.GITHUB_ACTIONS === "true") {
    const first = String(e?.message || e)
      .replace(/[\r\n]+/g, " ")
      .slice(0, 300);
    console.log(`::error::synapse.cjs failed at [${step}]: ${first}`);
  }
  process.exitCode = 1;
});
