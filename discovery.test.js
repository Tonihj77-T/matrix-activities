const test = require("node:test"),
  assert = require("node:assert/strict");
const { createDiscovery, isPublicIp, parseServerName } = require("./discovery");

test("isPublicIp blocks loopback, RFC1918, CGNAT, link-local, metadata, and private IPv6", () => {
  for (const blocked of [
    "127.0.0.1",
    "127.255.255.254",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "240.0.0.1",
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:10.0.0.5",
    "2001:db8::1",
    "2001:db8::1%lo",
    "3fff::1",
    "fe80::1%eth0",
    "192.88.99.1",
    "2002:7f00:1::1",
    "2001:0::1",
    "2001:2::1",
    "2001:10::1",
    "2001:20::1",
  ]) {
    assert.equal(isPublicIp(blocked), false, "should block " + blocked);
  }
  for (const allowed of [
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    "2606:2800:220:1:248:1893:25c8:1946",
    "::ffff:93.184.216.34",
  ]) {
    assert.equal(isPublicIp(allowed), true, "should allow " + allowed);
  }
});

test("parseServerName validates hostnames and ports and rejects IP literals", () => {
  assert.deepEqual(parseServerName("matrix.org"), {
    host: "matrix.org",
    port: null,
  });
  assert.deepEqual(parseServerName("Example.ORG:8448"), {
    host: "example.org",
    port: 8448,
  });
  for (const bad of [
    "127.0.0.1",
    "127.0.0.1:8448",
    "localhost",
    "example.org:0",
    "example.org:99999",
    "bad/host.org",
    "user@example.org",
    "",
  ]) {
    assert.equal(parseServerName(bad), null, "should reject " + bad);
  }
});

test("automatic discovery supports .well-known delegation, SRV, explicit port, caching and SSRF blocks", async () => {
  let wellKnownCalls = 0;
  const dnsMap = {
    "matrix.org": [{ address: "104.18.2.1" }],
    "matrix-federation.matrix.org": [{ address: "104.18.2.2" }],
    "srv.example.org": [{ address: "93.184.216.34" }],
    "fed.srv.example.org": [{ address: "93.184.216.35" }],
    "direct.example.org": [{ address: "93.184.216.36" }],
    "evil-delegation.example.org": [{ address: "93.184.216.37" }],
    "internal.corp.example": [{ address: "10.0.0.10" }],
    "ssrf.example.org": [{ address: "169.254.169.254" }],
  };

  const discovery = createDiscovery(
    {
      ISSUERS: '{"pinned.local":"https://pinned.local"}',
    },
    {
      lookup: async (host) => {
        if (!dnsMap[host]) throw Error("ENOTFOUND");
        return dnsMap[host];
      },
      resolveSrv: async (name) => {
        if (name === "_matrix-fed._tcp.srv.example.org")
          return [
            { name: "fed.srv.example.org", port: 443, priority: 10, weight: 5 },
          ];
        throw Error("ENODATA");
      },
      request: async (url, opts) => {
        assert.equal(opts.redirect, "error");
        wellKnownCalls++;
        if (url === "https://matrix.org/.well-known/matrix/server") {
          return Response.json({
            "m.server": "matrix-federation.matrix.org:443",
          });
        }
        if (
          url ===
          "https://evil-delegation.example.org/.well-known/matrix/server"
        ) {
          return Response.json({ "m.server": "internal.corp.example:443" });
        }
        return new Response("not found", { status: 404 });
      },
    },
  );

  // Static pin works even for non-public .local hosts
  assert.equal(await discovery.resolve("pinned.local"), "https://pinned.local");

  // .well-known delegation with port 443
  assert.equal(
    await discovery.resolve("matrix.org"),
    "https://matrix-federation.matrix.org",
  );
  // Cached on second call
  const callsBefore = wellKnownCalls;
  assert.equal(
    await discovery.resolve("matrix.org"),
    "https://matrix-federation.matrix.org",
  );
  assert.equal(wellKnownCalls, callsBefore);

  // SRV record resolution
  assert.equal(
    await discovery.resolve("srv.example.org"),
    "https://fed.srv.example.org",
  );

  // Direct fallback to :8448
  assert.equal(
    await discovery.resolve("direct.example.org"),
    "https://direct.example.org:8448",
  );

  // Explicit port
  assert.equal(
    await discovery.resolve("direct.example.org:8449"),
    "https://direct.example.org:8449",
  );

  // SSRF blocked: direct private IP and malicious .well-known delegating to RFC1918
  assert.equal(await discovery.resolve("ssrf.example.org"), null);
  assert.equal(await discovery.resolve("evil-delegation.example.org"), null);
  assert.equal(await discovery.resolve("169.254.169.254"), null);
});

test("static mode and ALLOWED_SERVERS / DENIED_SERVERS enforce policy", async () => {
  const staticOnly = createDiscovery({
    ISSUERS: '{"local":"https://local"}',
    DISCOVERY: "static",
  });
  assert.equal(await staticOnly.resolve("local"), "https://local");
  assert.equal(await staticOnly.resolve("matrix.org"), null);

  const filtered = createDiscovery(
    {
      ALLOWED_SERVERS: "matrix.org *.trusted.org",
      DENIED_SERVERS: "bad.trusted.org",
    },
    {
      lookup: async () => [{ address: "93.184.216.34" }],
      resolveSrv: async () => {
        throw Error("ENODATA");
      },
      request: async () => new Response("", { status: 404 }),
    },
  );
  assert.equal(
    await filtered.resolve("sub.trusted.org"),
    "https://sub.trusted.org:8448",
  );
  assert.equal(await filtered.resolve("bad.trusted.org"), null);
  assert.equal(await filtered.resolve("other.org"), null);
});
