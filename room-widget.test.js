const test = require("node:test");
const assert = require("node:assert/strict");
const install = require("./providers/room-widget");
const env = {
  HOMESERVER: "https://hs.test",
  BOT_TOKEN: "test",
  ORIGIN: "https://activity.test",
};
test("room setup preserves existing widgets, tombstones and ambiguous failures", async () => {
  for (const [status, body] of [
    [200, {}],
    [200, { url: "other" }],
    [403, {}],
    [404, { errcode: "M_UNKNOWN" }],
    [500, {}],
  ]) {
    const calls = [];
    const result = install(env, "!room:test", async (url, options) => {
      calls.push(options.method);
      assert.equal(options.redirect, "error");
      return Response.json(body, { status });
    });
    if (status === 200) assert.equal(await result, "existing");
    else await assert.rejects(result);
    assert.deepEqual(calls, ["GET"]);
  }
});
