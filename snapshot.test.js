const test = require("node:test"),
  assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs"),
  { tmpdir } = require("node:os"),
  { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite"),
  gateway = require("./server"),
  snapshot = require("./snapshot");
test("online backup restores live tables without reviving sessions or pending logins", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "activities-")),
    DB = join(dir, "live.db"),
    file = join(dir, "backup.db"),
    target = join(dir, "restored.db");
  const env = {
    DB,
    BOT_ID: "@bot:local",
    BOT_TOKEN: "test",
    ORIGIN: "https://app.test",
    FRAMES: "https://client.test",
    ISSUERS: "{}",
    HOMESERVER: "https://local",
    ROOMS: "!room:local",
  };
  const server = gateway(env);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const live = new DatabaseSync(DB);
  t.after(async () => {
    live.close();
    await new Promise((r) => server.close(r));
    rmSync(dir, { recursive: true });
  });
  for (const kind of ["session", "proof", "handoff", "used"])
    live
      .prepare("INSERT INTO keys VALUES(?,?,?,?)")
      .run(kind, kind, "{}", Date.now() + 60000);
  live
    .prepare(
      "INSERT INTO sessions(id, room, data, revision, expiry) VALUES(?,?,?,?,?)",
    )
    .run(
      "table-1",
      "!room:local",
      '{"id":"table-1","revision":7}',
      7,
      Date.now() + 60000,
    );
  live.exec(
    "INSERT INTO sessions(id, room, data, revision, expiry) VALUES('expired','!room:local','{}',0,0)",
  );
  await snapshot(DB, file);
  await assert.rejects(snapshot(DB, file), /new/);
  assert.equal(live.prepare("SELECT count(*) n FROM keys").get().n, 4);
  live.exec("DELETE FROM sessions");
  await snapshot(file, target);
  const restored = new DatabaseSync(target);
  try {
    assert.deepEqual(
      restored
        .prepare("SELECT kind FROM keys")
        .all()
        .map((row) => row.kind),
      ["used"],
    );
    assert.deepEqual(
      restored
        .prepare("SELECT data FROM sessions")
        .all()
        .map((row) => JSON.parse(row.data)),
      [{ id: "table-1", revision: 7 }],
    );
  } finally {
    restored.close();
  }
});
