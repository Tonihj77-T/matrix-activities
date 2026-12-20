// Explicit, isolated test with a dedicated account. Never log response bodies.
const gateway = require("./server");
const { once } = require("node:events");
const { createInterface } = require("node:readline");
const user = process.env.MATRIX_TEST_USER,
  base = process.env.MATRIX_TEST_HS,
  issuer = process.env.MATRIX_TEST_ISSUER || base,
  rtc = process.env.MATRIX_TEST_RTC;
const origin = "https://launcher.test";
async function main() {
  for (const url of [base, issuer, rtc].filter(Boolean))
    if (!url.startsWith("https://") || new URL(url).origin !== url)
      throw Error("Use HTTPS origins");
  if (!user?.startsWith("@") || !base)
    throw Error("Set MATRIX_TEST_USER and MATRIX_TEST_HS");
  const input = createInterface({ input: process.stdin, terminal: false });
  const [password] = await once(input, "line");
  input.close();
  let token, server, room;
  async function request(label, url, body, headers = {}) {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...headers },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok)
      throw Error(
        label +
          " HTTP " +
          response.status +
          " " +
          (/^M_[A-Z_]+$/.test(data.errcode) ? data.errcode : ""),
      );
    console.log(label, "OK");
    return data;
  }
  const mx = (label, path, body) =>
    request(
      label,
      base + "/_matrix/client/v3/" + path,
      body,
      token ? { Authorization: "Bearer " + token } : {},
    );
  try {
    const login = await mx("Login", "login", {
      type: "m.login.password",
      identifier: { type: "m.id.user", user },
      password,
      initial_device_display_name: "Matrix Activities QA",
    });
    token = login.access_token;
    if (login.user_id !== user || !token) throw Error("Identity mismatch");
    room = (
      await mx("Private test room", "createRoom", {
        preset: "private_chat",
        visibility: "private",
        creation_content: { "m.federate": false },
      })
    ).room_id;
    if (!room) throw Error("No room ID");
    const openid = () =>
      mx(
        "OpenID",
        "user/" + encodeURIComponent(user) + "/openid/request_token",
        {},
      );
    server = gateway({
      BOT_ID: user,
      BOT_TOKEN: token,
      ORIGIN: origin,
      HOMESERVER: base,
      ISSUERS: JSON.stringify({ [user.slice(user.indexOf(":") + 1)]: issuer }),
      FRAMES: "https://client.test",
      ROOMS: room,
      DB: ":memory:",
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    let session;
    const api = (action, body) =>
      request(
        "Gateway " + action,
        "http://127.0.0.1:" + server.address().port + "/api/v1/" + action,
        body,
        { origin, ...(session ? { Authorization: "Bearer " + session } : {}) },
      );
    const auth = { room, user, access_token: (await openid()).access_token };
    session = (await api("openid", auth)).token;
    const { table } = await api("create", { game: "eights" });
    const handoff = await api("handoff", {});
    const browser = await api("redeem", handoff);
    await api("logout", {});
    session = browser.token;
    const status = await api("status", {});
    if (status.table?.id !== table.id || status.user !== user)
      throw Error("Unexpected lobby");
    await api("close", { id: table.id, revision: table.revision });
    await api("logout", {});
    if (rtc) {
      const proof = await openid();
      const grant = await request("RTC grant", rtc + "/sfu/get", {
        room,
        openid_token: proof,
        device_id: login.device_id,
      });
      if (!grant.jwt || !grant.url?.startsWith("wss://"))
        throw Error("No LiveKit grant");
      console.log("LiveKit token and WSS endpoint present");
    }
  } finally {
    server?.close();
    if (room)
      for (const action of ["leave", "forget"])
        await mx(
          action,
          "rooms/" + encodeURIComponent(room) + "/" + action,
          {},
        ).catch((e) => {
          console.error(e.message);
          process.exitCode = 1;
        });
    if (token) await mx("Device logout", "logout", {});
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
