const path = require("node:path");
module.exports = async function element(p, { mx, room, u, origin, local }) {
  const host = "https://host.test";
  const root = path.resolve(process.env.ELEMENT_DIR);
  const hs = "https://matrix.test";
  await p.route(hs + "/**", async (route) => {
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
  await mx(
    "rooms/" +
      encodeURIComponent(room) +
      "/state/im.vector.modular.widgets/activities",
    {
      type: "m.custom",
      name: "Matrix Activities",
      id: "activities",
      url:
        origin +
        "/widget?widgetId=$matrix_widget_id&roomId=$matrix_room_id&userId=$matrix_user_id",
      data: {},
    },
    u,
    "PUT",
  );
  await p.route(host + "/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith("/config"))
      return route.fulfill({
        json: {
          default_server_config: {
            "m.homeserver": { base_url: hs, server_name: "test.local" },
          },
          disable_guests: true,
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
  await p.goto(host + "/#/room/" + room);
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
  console.log("Element Web widget OpenID passed");
  return w;
};
