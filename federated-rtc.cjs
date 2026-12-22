const { chromium } = require("playwright-core");
const { AccessToken } = require("livekit-server-sdk");
module.exports = async function startMedia({
  grants,
  room,
  identities,
  loopbackSecret,
}) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    ...(process.env.HTTPS_PROXY && !loopbackSecret
      ? { proxy: { server: process.env.HTTPS_PROXY } }
      : {}),
    args: [
      "--no-sandbox",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      "--use-fake-ui-for-media-stream",
    ],
  });
  const pages = [];
  try {
    for (const [index, grant] of grants.entries()) {
      if (!grant.jwt || !grant.url?.startsWith("wss://"))
        throw Error("Invalid SFU grant");
      const page = await browser.newPage();
      pages.push(page);
      await page.route("https://media.test/", (r) =>
        r.fulfill({
          contentType: "text/html",
          body: "<title>Media QA</title>",
        }),
      );
      await page.goto("https://media.test/");
      await page
        .context()
        .grantPermissions(["camera", "microphone", "local-network-access"], {
          origin: "https://media.test",
        });
      await page.addScriptTag({ path: require.resolve("livekit-client") });
      let { url, jwt } = grant;
      if (loopbackSecret) {
        const token = new AccessToken("localtest", loopbackSecret, {
          identity: identities[index],
          ttl: 600,
        });
        token.addGrant({
          room,
          roomJoin: true,
          canPublish: true,
          canSubscribe: true,
        });
        url = "ws://127.0.0.1:17880";
        jwt = await token.toJwt();
      }
      const result = await page.evaluate(
        async ({ url, jwt }) => {
          const ice = new Set();
          const Base = window.RTCPeerConnection;
          window.RTCPeerConnection = class extends Base {
            constructor(...args) {
              super(...args);
              this.addEventListener("iceconnectionstatechange", () =>
                ice.add(this.iceConnectionState),
              );
            }
          };
          try {
            const call = (window.call = new LivekitClient.Room());
            await call.connect(url, jwt, {
              maxRetries: 0,
              websocketTimeout: 10000,
              peerConnectionTimeout: 18000,
            });
            await call.localParticipant.enableCameraAndMicrophone();
            call.on(LivekitClient.RoomEvent.TrackSubscribed, (t) =>
              document.body.append(t.attach()),
            );
            for (const p of call.remoteParticipants.values())
              for (const pub of p.trackPublications.values())
                if (pub.track) document.body.append(pub.track.attach());
            return "connected";
          } catch {
            return "connection failed, ICE states " + [...ice].join(",");
          }
        },
        { url, jwt },
      );
      console.log("Media seat", index + 1, result);
      if (result !== "connected") throw Error("SFU connection failed");
    }
    let previous = [
      [0, 0],
      [0, 0],
    ];
    async function check(stage) {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const current = await Promise.all(
          pages.map((page) =>
            page.evaluate(async () => {
              const counts = [0, 0];
              for (const p of window.call.remoteParticipants.values())
                for (const pub of p.trackPublications.values()) {
                  if (!pub.track?.receiver) continue;
                  for (const s of (
                    await pub.track.receiver.getStats()
                  ).values())
                    if (s.type === "inbound-rtp") {
                      counts[0] += s.framesDecoded || 0;
                      counts[1] += s.totalSamplesReceived || 0;
                    }
                }
              return counts;
            }),
          ),
        );
        if (
          current.every((stats, i) => stats.every((n, j) => n > previous[i][j]))
        ) {
          console.log(stage, "decoded frames and audio samples", current);
          previous = current;
          return;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      throw Error("Missing bidirectional media at " + stage);
    }
    await check("Connected");
    return { check, close: () => browser.close() };
  } catch (e) {
    await browser.close();
    throw e;
  }
};
