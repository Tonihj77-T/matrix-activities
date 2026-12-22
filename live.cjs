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
  const peer = process.env.MATRIX_TEST_PEER;
  if (peer && !/^@[^:]+:matrix\.org$/.test(peer))
    throw Error("Expected a matrix.org test user");
  const lines = input[Symbol.asyncIterator]();
  const password =
    process.env.MATRIX_TEST_PASSWORD || (await lines.next()).value;
  const peerToken = peer
    ? process.env.MATRIX_TEST_PEER_TOKEN || (await lines.next()).value
    : null;
  if (!password || (peer && !peerToken))
    throw Error("Missing test credentials");
  input.close();
  delete process.env.MATRIX_TEST_PASSWORD;
  delete process.env.MATRIX_TEST_PEER_TOKEN;
  let token, server, room, media, peerDevice;
  const departed = [];
  async function request(label, url, body, headers = {}, method) {
    const response = await fetch(url, {
      method: method || (body ? "POST" : "GET"),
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
  const remote = (label, path, body) =>
    request(
      label,
      "https://matrix-client.matrix.org/_matrix/client/v3/" + path,
      body,
      { Authorization: "Bearer " + peerToken },
    );
  let invited = false;
  try {
    if (peer) {
      const identity = await remote("Peer identity", "account/whoami");
      if (identity.user_id !== peer) throw Error("Wrong matrix.org user");
      peerDevice = identity.device_id;
    }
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
        creation_content: { "m.federate": !!peer },
        ...(rtc && peer
          ? {
              power_level_content_override: {
                events: {
                  "org.matrix.msc3401.call.member": 0,
                  "m.call.member": 0,
                },
              },
            }
          : {}),
      })
    ).room_id;
    if (!room) throw Error("No room ID");
    if (peer) {
      const encoded = encodeURIComponent(room);
      await mx("Invite test peer", "rooms/" + encoded + "/invite", {
        user_id: peer,
      });
      invited = true;
      await remote(
        "Federated join",
        "join/" +
          encoded +
          "?via=" +
          encodeURIComponent(user.split(":").slice(1).join(":")),
        {},
      );
      for (let n = 0; n < 12; n++) {
        const members = await mx(
          "Federated membership",
          "rooms/" + encoded + "/joined_members",
        );
        if (members.joined[peer]) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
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
      ISSUERS: JSON.stringify({
        [user.slice(user.indexOf(":") + 1)]: issuer,
        ...(peer
          ? { "matrix.org": "https://matrix-federation.matrix.org" }
          : {}),
      }),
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
    if (peer) {
      const host = session;
      const peerProof = await remote(
        "Peer OpenID",
        "user/" + encodeURIComponent(peer) + "/openid/request_token",
        {},
      );
      const guest = (
        await api("openid", {
          room,
          user: peer,
          access_token: peerProof.access_token,
        })
      ).token;
      const advance = async (key, action, t, options = {}) => {
        session = key;
        return (
          await api(action, { id: t.id, revision: t.revision, ...options })
        ).table;
      };
      let t = await advance(guest, "join", table);
      t = await advance(host, "start", t);
      session = guest;
      const other = (await api("status", {})).table;
      if (
        !other.state.hand.length ||
        !t.state.hand.length ||
        other.state.hand.some((c) => t.state.hand.some((d) => d.id === c.id)) ||
        [t, other].some((x) => x.state.deck || x.state.hands || x.state.game)
      )
        throw Error("Private view check failed");
      console.log("Separate private hands OK");
      await advance(host, "close", t);
      t = (await api("create", { game: "connect4" })).table;
      t = await advance(guest, "join", t);
      t = await advance(host, "start", t);
      if (rtc) {
        const clients = [
          [user, login.device_id, base, token],
          [peer, peerDevice, "https://matrix-client.matrix.org", peerToken],
        ];
        const grants = [];
        for (const [id, device, hs, access] of clients) {
          if (!device) throw Error("Missing Matrix device");
          const headers = { Authorization: "Bearer " + access };
          const root = hs + "/_matrix/client/v3/";
          const proof = await request(
            "RTC proof",
            root + "user/" + encodeURIComponent(id) + "/openid/request_token",
            {},
            headers,
          );
          grants.push(
            await request("RTC grant", rtc + "/sfu/get", {
              room,
              openid_token: proof,
              device_id: device,
            }),
          );
          const state =
            root +
            "rooms/" +
            encodeURIComponent(room) +
            "/state/org.matrix.msc3401.call.member/" +
            encodeURIComponent("_" + id + "_" + device + "_m.call");
          const focus = {
            type: "livekit",
            livekit_service_url: rtc,
            livekit_alias: room,
          };
          await request(
            "Publish call membership",
            state,
            {
              application: "m.call",
              call_id: "",
              scope: "m.room",
              device_id: device,
              expires: 300000,
              focus_active: {
                type: "livekit",
                focus_selection: "oldest_membership",
              },
              foci_preferred: [focus],
            },
            headers,
            "PUT",
          );
          departed.push(() =>
            request("Clear call membership", state, {}, headers, "PUT"),
          );
        }
        let visible = false;
        for (let i = 0; i < 8; i++) {
          const { rtc: state } = await api("status", { id: t.id });
          if ([user, peer].every((id) => state?.participants.includes(id))) {
            visible = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 1000));
        }
        if (!visible) throw Error("Federated call memberships not visible");
        console.log("Both federated memberships visible");
        const startMedia = require("./federated-rtc.cjs");
        const params = {
          grants,
          room,
          identities: clients.map(([id, d]) => id + ":" + d),
        };
        try {
          media = await startMedia(params);
        } catch (e) {
          if (!process.env.QA_LIVEKIT_SECRET) throw e;
          process.exitCode = 1;
          console.log(
            "External media unavailable. Testing loopback SFU separately.",
          );
          media = await startMedia({
            ...params,
            loopbackSecret: process.env.QA_LIVEKIT_SECRET,
          });
        }
      }
      for (let n = 0; n < 7; n++) {
        t = await advance(n % 2 ? guest : host, "move", t, { col: n % 2 });
        if (n === 3) await media?.check("Mid-game");
      }
      await media?.check("Game finished");
      session = guest;
      if (
        t.state.winner !== 0 ||
        (await api("status", {})).table.state.winner !== 0
      )
        throw Error("Federated result differs");
      console.log("Federated win confirmed on both seats");
      await api("logout", {});
      await advance(host, "close", t);
    } else await api("close", { id: table.id, revision: table.revision });
    await api("logout", {});
    if (rtc && !peer) {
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
    await media?.close().catch(() => {});
    for (const clear of departed)
      await clear().catch(() => {
        process.exitCode = 1;
      });
    server?.close();
    if (invited)
      for (const action of ["leave", "forget"])
        await remote(
          "Peer " + action,
          "rooms/" + encodeURIComponent(room) + "/" + action,
          {},
        ).catch((e) => {
          console.error(e.message);
          process.exitCode = 1;
        });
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
