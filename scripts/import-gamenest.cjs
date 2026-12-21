// Read only pinned Git objects. Do not execute code from the upstream checkout.
const { execFileSync } = require("node:child_process"),
  fs = require("node:fs"),
  path = require("node:path");
const { revision, games } = require("../providers/approved.json");
if (!process.argv[2] || !/^\w{40}$/.test(revision))
  throw Error("Pass the local GameNest Git checkout");
const read = (file) =>
  execFileSync(
    "git",
    ["-C", path.resolve(process.argv[2]), "show", revision + ":" + file],
    { encoding: "utf8" },
  );
if (!read("LICENSE").includes("Apache License"))
  throw Error("Review upstream licensing");
const source = read("public/js/lang/catalog-en.js");
const write = (name, body) => {
  const file = path.resolve(__dirname, "..", name);
  if (process.argv.includes("--check")) {
    if (fs.readFileSync(file, "utf8") !== body) throw Error("Stale " + name);
  } else fs.writeFileSync(file, body);
};
const catalog = Object.entries(games).map(
  ([id, { de, en, patched, category = "board", ...settings }]) => {
    if (!/^[a-z][a-z0-9]+$/.test(id)) throw Error("Invalid id");
    const meta = source.match(
      new RegExp("^    " + id + ": \\{([\\s\\S]*?)^    \\}", "m"),
    )?.[1];
    const field = (k) =>
      meta?.match(new RegExp("^      " + k + ": '([^']+)'", "m"))?.[1];
    if (!field("name") || !field("duration"))
      throw Error("Review metadata for " + id);
    const code = read("games/" + id + ".js");
    if (!code.includes("exports.name = '" + id + "'"))
      throw Error("Unexpected module " + id);
    if (!patched) write("vendor/" + id + ".js", code);
    return {
      id,
      title: { de, en: en || field("name") },
      duration: field("duration"),
      category,
      ...settings,
    };
  },
);
write("providers/gamenest.json", JSON.stringify(catalog, null, 2) + "\n");
console.log(catalog.length + " approved GameNest games at " + revision);
