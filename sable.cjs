// Sable's worker performs discovery outside page routing. Serve the release
// and proxy only the disposable local Synapse on a loopback TLS listener.
const fs = require("node:fs"),
  path = require("node:path"),
  https = require("node:https"),
  http = require("node:http");
const { execFileSync } = require("node:child_process"),
  { X509Certificate, createHash } = require("node:crypto");
async function serve(local) {
  const root = path.resolve(process.env.SABLE_DIR);
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "sable-"));
  let key, cert;
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        dir + "/key",
        "-out",
        dir + "/cert",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=DNS:localhost",
      ],
      { stdio: "ignore" },
    );
    key = fs.readFileSync(dir + "/key");
    cert = fs.readFileSync(dir + "/cert");
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
  const pin = createHash("sha256")
    .update(
      new X509Certificate(cert).publicKey.export({
        format: "der",
        type: "spki",
      }),
    )
    .digest("base64");
  const server = https.createServer({ key, cert }, (req, res) => {
    const { pathname } = new URL(req.url, host);
    if (req.headers.host !== new URL(host).host)
      return res.writeHead(403).end();
    if (req.url.startsWith("/_matrix/")) {
      const upstream = http.request(
        local + req.url,
        { headers: req.headers, method: req.method },
        (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        },
      );
      upstream.on("error", () => res.destroy());
      res.on("close", () => upstream.destroy());
      return req.pipe(upstream);
    }
    function json(value) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(value));
    }
    if (pathname === "/config.json")
      return json({
        homeserverList: [new URL(host).host],
        defaultHomeserver: 0,
        allowCustomHomeservers: true,
      });
    if (pathname === "/.well-known/matrix/client")
      return json({ "m.homeserver": { base_url: host } });
    const file = path.resolve(
      root,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    const types = {
      ".js": "text/javascript",
      ".css": "text/css",
      ".html": "text/html",
      ".wasm": "application/wasm",
      ".svg": "image/svg+xml",
      ".json": "application/json",
    };
    res.setHeader(
      "Content-Type",
      types[path.extname(file)] || "application/octet-stream",
    );
    fs.createReadStream(file)
      .on("error", () => res.writeHead(404).end())
      .pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const host = "https://localhost:" + server.address().port;
  return {
    host,
    pin,
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
async function signIn(p, { host, user, password }) {
  await p.route(host + "/**", (r) => r.continue());
  await p.goto(host);
  await p
    .locator("input")
    .nth(1)
    .fill(user.slice(1, user.indexOf(":")));
  await p.locator("input").nth(2).fill(password);
  const click = (label) => p.getByText(label, { exact: true }).first().click();
  await click("Sign in with password");
  const skip = p.getByText("Skip for now", { exact: true });
  await skip.waitFor();
  for (let i = 0; i < 6 && (await skip.isVisible()); i++) {
    await skip.click();
    await p.waitForTimeout(500);
  }
  if (await p.getByText("No thanks", { exact: true }).isVisible())
    await click("No thanks");
  if (await p.getByText("Go to your chats", { exact: true }).isVisible())
    await click("Go to your chats");
  await p
    .getByText(/^u[a-f0-9]+, u/)
    .first()
    .click();
  await p.getByRole("button", { name: "Widgets", exact: true }).first().click();
  await click("Matrix Activities");
  const w = p.frameLocator("iframe[src*=activities]");
  await w.getByText("Mit Matrix anmelden").click();
  await w.getByText("Spiel auswählen").waitFor();
  console.log("Sable OpenID passed");
  return w;
}
module.exports = { serve, signIn };
