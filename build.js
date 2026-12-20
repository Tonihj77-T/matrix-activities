const fs = require("node:fs"),
  { buildSync } = require("esbuild");
const original = fs.readFileSync(
  "node_modules/miaoda-game-crazy-eights-rules/dist/rules.js",
  "utf8",
);
const options =
  '{random:{next:()=>require("node:crypto").randomInt(2**32)/2**32}}';
let source = original;
for (const [before, after] of [
  ["deck.shuffle('draw')", "deck.shuffle('draw'," + options + ")"],
  [
    "deck.reshuffleDiscardIntoDraw()",
    "deck.reshuffleDiscardIntoDraw(" + options + ")",
  ],
]) {
  if (source.split(before).length !== 2) throw Error("Review upstream shuffle");
  source = source.replace(before, after);
}
buildSync({
  stdin: {
    contents: source,
    resolveDir:
      process.cwd() + "/node_modules/miaoda-game-crazy-eights-rules/dist",
  },
  bundle: true,
  platform: "node",
  outfile: "rules.cjs",
});
buildSync({
  entryPoints: ["client.js"],
  drop: ["console"], // Widget SDK debug messages can contain OpenID credentials.
  bundle: true,
  outfile: "public/app.js",
});
