const path = require("node:path");
module.exports = async function element(p, { room, u, local, desktop, call }) {
  const host = desktop ? "vector://vector" : "https://host.test";
  const root = path.resolve(process.env.ELEMENT_DIR || ".");
  const hs = "https://matrix.test";
  await p.route(hs + "/**", async (route) => {
    if (call && route.request().url().includes("/rtc/transports"))
      return route.fulfill({
        json: {
          rtc_transports: [
            { type: "livekit", livekit_service_url: "https://rtc.test" },
          ],
        },
        headers: { "access-control-allow-origin": "*" },
      });
    if (call && route.request().url().includes(".well-known"))
      return route.fulfill({
        json: {
          "m.homeserver": { base_url: hs },
          "org.matrix.msc4143.rtc_foci": [
            { type: "livekit", livekit_service_url: "https://rtc.test" },
          ],
        },
        headers: { "access-control-allow-origin": "*" },
      });
    try {
      const response = await route.fetch({
        url: route.request().url().replace(hs, local),
        timeout: 65000,
      });
      await route.fulfill({ response });
    } catch {
      await route.abort().catch(() => {});
    }
  });
  if (!desktop)
    await p.route(host + "/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (call && pathname === "/widgets/element-call/config.json")
        return route.fulfill({
          json: { livekit: { livekit_service_url: "https://rtc.test" } },
        });
      if (pathname === "/widgets/element-call/")
        return route.fulfill({ path: path.join(root, pathname, "index.html") });
      if (pathname.startsWith("/config"))
        return route.fulfill({
          json: {
            default_server_config: {
              "m.homeserver": { base_url: hs, server_name: "test.local" },
            },
            disable_guests: true,
            ...(call
              ? {
                  element_call: {
                    use_exclusively: true,
                    url: host + "/widgets/element-call/",
                  },
                }
              : {}),
            disable_custom_urls: true,
            default_country_code: "DE",
            integrations_ui_url: "",
            integrations_rest_url: "",
            integrations_widgets_urls: [],
            show_labs_settings: false,
          },
        });
      const file = path.resolve(
        root,
        "." + (pathname === "/" ? "/index.html" : pathname),
      );
      if (!file.startsWith(root + path.sep)) return route.abort();
      try {
        await route.fulfill({ path: file });
      } catch {
        await route.fulfill({ status: 404 });
      }
    });
  await p.addInitScript(
    ({ host, hs, u }) => {
      if (location.origin === host) {
        Object.assign(localStorage, {
          mx_hs_url: hs,
          mx_user_id: u.user_id,
          mx_access_token: u.access_token,
          mx_device_id: u.device_id,
          mx_has_access_token: "true",
          mx_has_pickle_key: "false",
          mx_is_guest: "false",
          mx_local_settings: JSON.stringify({ language: "en" }),
        });
      }
    },
    { host, hs, u },
  );
  if (desktop) {
    await p.reload();
    await p.evaluate((room) => (location.hash = "/room/" + room), room);
  } else await p.goto(host + "/#/room/" + room);
  if (call) return;
  await p
    .getByText(/Matrix Activities widget added/)
    .first()
    .waitFor();
  await p.locator('[aria-label="Room info"]').last().click();
  await p.getByText("Extensions", { exact: true }).last().click();
  await p.getByText("Matrix Activities", { exact: true }).last().click();
  await p.getByText("Continue", { exact: true }).last().click();
  const w = p.frameLocator("iframe[src*=activities]");
  await w.getByText("Mit Matrix anmelden").click();
  await p.getByText("Continue", { exact: true }).last().click();
  await w.getByText("Spiel auswählen").waitFor();
  console.log("Element widget OpenID passed");
  return w;
};
