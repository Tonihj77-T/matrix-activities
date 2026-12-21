const { AccessToken } = require("livekit-server-sdk");
module.exports = async ({ browser, local, room, a, b }) => {
  const secret = process.env.QA_LIVEKIT_SECRET;
  if (!secret || !process.env.ELEMENT_DIR)
    throw Error("RTC test requires the local LiveKit fixture and Element Web");
  const focus = { type: "livekit", livekit_service_url: "https://rtc.test" };
  async function make(u) {
    const context = await browser.newContext({
      viewport: { width: 1300, height: 840 },
    });
    const p = await context.newPage();
    await p.context().grantPermissions(["local-network-access"], {
      origin: "https://host.test",
    });
    p.setDefaultTimeout(40000);
    await p.route("**/*", (route) => route.abort());
    await p.route("https://test.local/.well-known/matrix/client", (route) =>
      route.fulfill({
        json: {
          "m.homeserver": { base_url: "https://matrix.test" },
          "org.matrix.msc4143.rtc_foci": [focus],
        },
        headers: { "access-control-allow-origin": "*" },
      }),
    );
    await p.route("https://rtc.test/**", async (route) => {
      const r = route.request();
      const headers = { "access-control-allow-origin": "*" };

      if (!r.url().endsWith("/sfu/get"))
        return route.fulfill({ status: 404, headers, json: {} });
      const body = r.postDataJSON();
      const proof = await fetch(
        local +
          "/_matrix/federation/v1/openid/userinfo?access_token=" +
          encodeURIComponent(body.openid_token.access_token),
      );
      if (
        (await proof.json()).sub !== u.user_id ||
        body.room !== room ||
        body.device_id !== u.device_id
      )
        return route.fulfill({ status: 403, headers, json: {} });
      const auth = new AccessToken("localtest", secret, {
        identity: u.user_id + ":" + u.device_id,
        ttl: 600,
      });
      auth.addGrant({
        room,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
      });
      return route.fulfill({
        json: { url: "ws://127.0.0.1:17880", jwt: await auth.toJwt() },
        headers,
      });
    });
    await p.addInitScript(() => {
      window.pcs = [];
      const PC = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends PC {
        constructor(...args) {
          super(...args);
          pcs.push(this);
        }
      };
    });

    await require("./element.cjs")(p, { room, u, local, call: true });
    return p;
  }
  const [p, q] = await Promise.all([make(a), make(b)]);
  await p
    .getByRole("button", { name: "Video call", exact: true })
    .first()
    .click();
  await p
    .frameLocator("iframe[src*=element-call]")
    .getByText("Join call", { exact: true })
    .click();
  await q
    .getByRole("button", { name: "Join video call", exact: true })
    .first()
    .click();
  await q
    .frameLocator("iframe[src*=element-call]")
    .getByText("Join call", { exact: true })
    .click();
  const pages = [p, q];
  async function read(page) {
    const frame = page
      .frames()
      .find((f) => f.url().includes("/widgets/element-call/"));
    if (!frame) throw Error("Call frame closed");
    return frame.evaluate(async () => {
      const reports = await Promise.all(
        window.pcs
          .filter((pc) => pc.connectionState === "connected")
          .map((pc) => pc.getStats()),
      );
      const inbound = reports
        .flatMap((r) => [...r.values()])
        .filter((s) => s.type === "inbound-rtp");
      const sum = (field) => inbound.reduce((n, r) => n + (r[field] || 0), 0);
      return {
        frames: sum("framesDecoded"),
        samples: sum("totalSamplesReceived"),
        energy: sum("totalAudioEnergy"),
      };
    });
  }
  let previous = pages.map(() => ({ frames: 0, samples: 0, energy: 0 }));
  async function check(stage) {
    const deadline = Date.now() + 25000;
    while (true) {
      const current = await Promise.all(pages.map(read));
      if (
        current.every((stats, i) =>
          Object.keys(stats).every((key) => stats[key] > previous[i][key]),
        )
      ) {
        console.log(stage, current);
        previous = current;
        return;
      }
      if (Date.now() > deadline)
        throw Error(
          "No bidirectional media at " + stage + " " + JSON.stringify(current),
        );
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  await check("call connected");
  return { contexts: pages.map((v) => v.context()), check };
};
