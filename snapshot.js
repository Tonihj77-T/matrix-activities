const { DatabaseSync, backup } = require("node:sqlite");
const { mkdtempSync, rmSync, linkSync, existsSync } = require("node:fs");
const { dirname, join } = require("node:path");

async function snapshot(source, target) {
  if (!source || !target) throw Error("Usage: node snapshot.js SOURCE TARGET");
  if (["", "-wal", "-shm", "-journal"].some((ext) => existsSync(target + ext)))
    throw Error("Destination must be new");
  const temp = mkdtempSync(join(dirname(target), ".snapshot-"));
  try {
    const path = join(temp, "copy.db");
    const input = new DatabaseSync(source, { readOnly: true });
    try {
      await backup(input, path);
    } finally {
      input.close();
    }
    const db = new DatabaseSync(path);
    try {
      db.exec(
        "PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; DELETE FROM keys WHERE kind NOT IN ('used', 'notice');",
      );
      for (const table of ["keys", "sessions", "rooms"]) {
        const exists = db
          .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
          .get(table);
        if (exists) {
          db.prepare("DELETE FROM " + table + " WHERE expiry<=?").run(
            Date.now(),
          );
        }
      }
      db.exec("VACUUM");
      if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
        throw Error("SQLite integrity check failed");
    } finally {
      db.close();
    }
    linkSync(path, target);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = snapshot;
if (require.main === module) {
  process.umask(0o077);
  snapshot(process.argv[2], process.argv[3]).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
