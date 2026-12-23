const { readBoundedJson } = require("./bounded-read");

// Provision only the configured state key. A tombstone counts as an admin decision.
async function installWidget(
  { HOMESERVER, BOT_TOKEN, ORIGIN },
  room,
  request = fetch,
) {
  const url =
    HOMESERVER +
    "/_matrix/client/v3/rooms/" +
    encodeURIComponent(room) +
    "/state/im.vector.modular.widgets/activities";
  const call = (method, content) =>
    request(url, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      headers: {
        Authorization: "Bearer " + BOT_TOKEN,
        "Content-Type": "application/json",
      },
      body: content && JSON.stringify(content),
    });
  const current = await call("GET");
  if (current.ok) {
    await current.body?.cancel?.().catch(() => null);
    return "existing";
  }
  if (current.status !== 404) {
    await current.body?.cancel?.().catch(() => null);
    throw Error("Widget state unavailable");
  }
  if ((await readBoundedJson(current, 65536)).errcode !== "M_NOT_FOUND")
    throw Error("Widget state unavailable");
  const result = await call("PUT", {
    type: "m.custom",
    name: "Matrix Activities",
    id: "activities",
    url:
      ORIGIN +
      "/widget?widgetId=$matrix_widget_id&roomId=$matrix_room_id&userId=$matrix_user_id",
    data: {},
  });
  if (!result.ok) {
    await result.body?.cancel?.().catch(() => null);
    throw Error("Widget creation rejected");
  }
  if (!(await readBoundedJson(result, 65536)).event_id)
    throw Error("Widget creation rejected");
  return "created";
}
module.exports = installWidget;
