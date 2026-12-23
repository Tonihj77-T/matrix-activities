import { WidgetApi } from "matrix-widget-api";
import { gameIconSvg } from "./ui-art";
import { makeNameFormatter, renderGameSurface, shortName } from "./ui-games";

const $ = (s) => document.querySelector(s),
  root = $("main"),
  notice = $("aside"),
  workspace = $("#workspace"),
  externalStage = $("#external-stage"),
  callPane = $("#call-pane"),
  layoutControls = $("#layout-controls");

const params = new URLSearchParams(location.search),
  requestedCallUrl = params.get("callUrl") || "",
  callModeParam =
    params.get("mode") === "call" || location.pathname === "/call";
let room = params.get("roomId") || "",
  user = params.get("userId") || "",
  requestedTableId = /^[a-zA-Z0-9-]{1,80}$/.test(params.get("tableId") || "")
    ? params.get("tableId")
    : "";

const VALID_LAYOUTS = new Set(["split", "activity", "call"]);

function storage(key) {
  try {
    const value = window[key];
    value.setItem("activity-probe", "1");
    value.removeItem("activity-probe");
    return value;
  } catch {
    const values = new Map();
    return {
      getItem: (k) => values.get(k),
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
      memory: true,
    };
  }
}

const prefs = storage("localStorage"),
  sessions = storage("sessionStorage");

let de = (params.get("lang") || prefs.getItem("lang")) !== "en",
  T = (a, b) => (de ? a : b);

$("#lang").textContent = de ? "EN" : "DE";
document.documentElement.lang = de ? "de" : "en";
$("#lang").onclick = () => {
  de = !de;
  T = (a, b) => (de ? a : b);
  prefs.setItem("lang", de ? "de" : "en");
  $("#lang").textContent = de ? "EN" : "DE";
  document.documentElement.lang = de ? "de" : "en";
  if (prefs.memory || params.has("lang")) {
    const url = new URL(location.href);
    url.searchParams.set("lang", de ? "de" : "en");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  notice.textContent = noticePair ? T(noticePair[0], noticePair[1]) : "";
  last = "";
  if (current) {
    updateCallPane();
    updateExternalStageCopy();
    withSearchRestore(draw);
  } else if (pendingChallenge) {
    renderChallenge();
  } else {
    login();
  }
};

const savedLayout = prefs.getItem("callLayout");
if (room && !user) {
  const savedUser = sessions.getItem("lastUser:" + room);
  if (savedUser && /^@[^:\s]+:[^\s]+$/.test(savedUser)) user = savedUser;
}
let store = "session" + JSON.stringify([room, user]);
let token = sessions.getItem(store),
  widget,
  ready = false,
  current,
  selected,
  pendingPromotion = null,
  pendingSuitCard = null,
  pendingUno = false,
  scribblOptions = { rounds: 4, drawingTime: 80 },
  pendingConfirm = null,
  pendingChallenge = null,
  pendingHandoff = null,
  handoffTimer = null,
  noticePair = null,
  rulesOpen = false,
  busy = false,
  polling = false,
  waitAbort = null,
  waitAbortReason = null,
  waitRestartNeeded = false,
  waitReplaced = false,
  waitTimer = null,
  waitRunning = false,
  syncSeq = 0,
  confirmTriggerKey = null,
  shouldFocusConfirm = false,
  pendingReturnFocusKey = null,
  pendingOverlayTriggerKey = null,
  last = "",
  lastTurnKey = "",
  activeTableId = null,
  inLobby = false,
  categoryFilter = "all",
  catalogSearch = "",
  flipOverrides = new Map(),
  mountedExternal = {
    tableId: null,
    url: null,
    embeddable: false,
    failed: false,
  },
  failedExternalTableId = null,
  pendingExternalTableId = null,
  externalReqId = 0,
  sessionEpoch = 0,
  providerHealth = new Map(),
  providerHealthAt = 0,
  providerHealthBusy = false,
  mountedCallUrl = null,
  callVisible = callModeParam || Boolean(requestedCallUrl),
  callLayout = VALID_LAYOUTS.has(savedLayout) ? savedLayout : "split";

function setNotice(deText, enText) {
  if (deText === null || deText === undefined || deText === "") {
    noticePair = null;
    notice.textContent = "";
    return;
  }
  noticePair = [deText, enText ?? deText];
  notice.textContent = T(noticePair[0], noticePair[1]);
}

function withSearchRestore(renderFn) {
  const activeEl = document.activeElement;
  const restoreSearch = activeEl?.classList?.contains("catalog-search")
    ? {
        start: activeEl.selectionStart,
        end: activeEl.selectionEnd,
      }
    : null;
  const restoreKey =
    !restoreSearch &&
    activeEl &&
    activeEl !== document.body &&
    (root.contains(activeEl) || activeEl.id === "lang")
      ? activeEl.dataset?.focusKey || (activeEl.id === "lang" ? "lang" : null)
      : null;
  renderFn();
  if (pendingReturnFocusKey) {
    const key = pendingReturnFocusKey;
    pendingReturnFocusKey = null;
    const target = root.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);
    if (target && !target.disabled) {
      target.focus();
      return;
    }
  }
  if (restoreSearch) {
    const box = root.querySelector(".catalog-search");
    if (box) {
      box.focus();
      try {
        box.setSelectionRange(restoreSearch.start, restoreSearch.end);
      } catch {
        // ignore
      }
    }
  } else if (restoreKey) {
    const target =
      restoreKey === "lang"
        ? $("#lang")
        : root.querySelector(`[data-focus-key="${CSS.escape(restoreKey)}"]`);
    if (target && !target.disabled) target.focus();
  }
}

function el(tag, text, parent = root, cls = "") {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  parent.append(e);
  return e;
}

function btn(label, fn, p = root, cls = "") {
  const b = el("button", label, p, cls);
  b.type = "button";
  b.onclick = () => run(fn);
  return b;
}

async function run(fn) {
  if (busy) return false;
  busy = true;
  setNotice("");
  try {
    await fn();
    return true;
  } catch (e) {
    const pair = (e.code === "occupied" && [
      "Dieser Spielserver wird gerade in einem anderen Raum genutzt. Bitte später erneut versuchen.",
      "This game server is currently busy in another room. Try again later.",
    ]) ||
      (e.code === "room_full" && [
        "Maximale Anzahl gleichzeitiger Tische in diesem Raum erreicht.",
        "Maximum number of active tables reached in this room.",
      ]) ||
      (e.code === "popup_blocked" && [
        "Popup blockiert. Bitte Popups für diese Seite erlauben.",
        "Popup blocked. Please allow popups for this site.",
      ]) ||
      (e.code === "challenge_missing" && [
        "Bestätigungsbefehl im Raum noch nicht gefunden. Bitte erneut prüfen.",
        "Confirmation command not found in room yet. Please try again.",
      ]) ||
      {
        401: [
          "Anmeldung abgelaufen oder ungültig.",
          "Expired or invalid sign-in.",
        ],
        403: [
          "Zugriff verweigert. Mitgliedschaft und Bot prüfen.",
          "Access denied. Check membership and bot.",
        ],
        409: [
          "Noch nicht bestätigt oder Tisch geändert. Erneut versuchen.",
          "Pending confirmation or table changed. Retry.",
        ],
        412: [
          "Verschlüsselter Raum. Bitte im Widget anmelden.",
          "Encrypted room. Sign in via widget.",
        ],
        413: ["Anfrage zu groß.", "Request too large."],
        422: [
          "Aktion nicht möglich. Rechte und Raumeinstellungen prüfen.",
          "Action unavailable. Check permissions and room settings.",
        ],
        429: [
          "Zu viele Anfragen. Kurz warten.",
          "Too many requests. Please wait.",
        ],
        400: ["Ungültiger Zug.", "Invalid move."],
        502: [
          "Externer Spiele-Provider nicht erreichbar.",
          "External game provider unreachable.",
        ],
        503: [
          "Dienst vorübergehend nicht verfügbar.",
          "Service temporarily unavailable.",
        ],
      }[e.status] || [
        "Verbindung fehlgeschlagen. Matrix und Netzwerk prüfen.",
        "Connection failed. Check Matrix and network.",
      ];
    setNotice(pair[0], pair[1]);
    if (token && (e.status === 401 || (e.status === 403 && e.auth))) reset();
    else if (
      token &&
      e.status === 409 &&
      e.code !== "challenge_missing" &&
      !polling
    ) {
      setTimeout(() => {
        if (token && !busy && !polling) {
          polling = true;
          sync("status", {}, { background: true })
            .catch((err) => {
              if (
                token &&
                (err?.status === 401 || (err?.status === 403 && err?.auth))
              ) {
                reset();
              }
            })
            .finally(() => {
              polling = false;
            });
        }
      }, 0);
    }
    return false;
  } finally {
    busy = false;
  }
}

async function api(action, data = {}, signal = null) {
  const fetchSignal = signal || AbortSignal.timeout(12000);
  const r = await fetch("/api/v1/" + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (token || ""),
    },
    body: JSON.stringify(data),
    signal: fetchSignal,
  });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw {
      status: r.status,
      auth: body?.error === "auth",
      code: body?.error || "",
    };
  }
  return r.json();
}

function clearExternalStage() {
  externalReqId++;
  pendingExternalTableId = null;
  failedExternalTableId = null;
  mountedExternal = {
    tableId: null,
    url: null,
    embeddable: false,
    failed: false,
  };
  externalStage.replaceChildren();
  externalStage.hidden = true;
}

function updateExternalStageCopy() {
  if (externalStage.hidden) return;
  const barLabel = externalStage.querySelector(".external-stage-bar > span");
  if (barLabel) {
    barLabel.textContent = T(
      "Externe Aktivität läuft",
      "External activity running",
    );
  }
  const openEl = externalStage.querySelector("[data-ext-role='open']");
  if (openEl) {
    openEl.textContent = T("In neuem Tab öffnen", "Open in new tab");
  }
  const fsEl = externalStage.querySelector("[data-ext-role='fs']");
  if (fsEl) {
    fsEl.textContent = T("Vollbild", "Fullscreen");
  }
  const tabHint = externalStage.querySelector("[data-ext-role='tab-hint']");
  if (tabHint) {
    tabHint.textContent = T(
      "Dieser Provider öffnet sich in einem eigenen Browser-Tab. Dein Anruf bleibt hier aktiv.",
      "This provider opens in its own browser tab. Your call stays active here.",
    );
  }
  const errMsg = externalStage.querySelector(".external-error > p");
  if (errMsg) {
    errMsg.textContent = T(
      "Start-Link konnte nicht abgerufen werden.",
      "Could not fetch activity launch link.",
    );
  }
  const retryBtn = externalStage.querySelector(".external-error > button");
  if (retryBtn) {
    retryBtn.textContent = T("Erneut versuchen", "Retry");
  }
  const detachedHint = externalStage.querySelector(
    "[data-ext-role='detached-hint']",
  );
  if (detachedHint) {
    detachedHint.textContent = T(
      "Das Spiel wurde in einem neuen Tab geöffnet und dort fortgesetzt.",
      "This game was opened in a new tab and continued there.",
    );
  }
  const reopenBtn = externalStage.querySelector("[data-ext-role='reopen']");
  if (reopenBtn) {
    reopenBtn.textContent = T("Hier wieder öffnen", "Reopen here");
  }
  const actFrame = externalStage.querySelector("iframe.activity-frame");
  if (actFrame) {
    actFrame.title = T("Aktivität", "Activity");
  }
}

function resolveTrustedCallUrl() {
  const allowedOrigins = current?.config?.callOrigins || [];
  const candidate = requestedCallUrl || current?.config?.callUrl || "";
  if (!candidate || !allowedOrigins.length) return null;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === "https:" &&
      allowedOrigins.includes(parsed.origin)
    ) {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function updateCallPane() {
  callPane.setAttribute("aria-label", T("Anruf", "Call"));
  const trustedUrl = resolveTrustedCallUrl();
  layoutControls.replaceChildren();
  if (!trustedUrl) {
    layoutControls.hidden = true;
    callPane.hidden = true;
    mountedCallUrl = null;
    callPane.replaceChildren();
    workspace.className = "workspace";
    document.body.classList.remove("has-call");
    return;
  }

  layoutControls.hidden = false;
  const toggleBtn = el(
    "button",
    callVisible
      ? T("Anruf ausblenden", "Hide call")
      : T("Anruf einblenden", "Show call"),
    layoutControls,
    "compact" + (callVisible ? " active" : ""),
  );
  toggleBtn.type = "button";
  toggleBtn.setAttribute("aria-pressed", String(Boolean(callVisible)));
  toggleBtn.onclick = () => {
    callVisible = !callVisible;
    updateCallPane();
  };

  if (callVisible) {
    for (const [mode, label] of [
      ["split", T("Geteilt", "Split")],
      ["activity", T("Spiel", "Activity")],
      ["call", T("Anruf", "Call")],
    ]) {
      const b = el(
        "button",
        label,
        layoutControls,
        "compact" + (callLayout === mode ? " active" : ""),
      );
      b.type = "button";
      b.setAttribute("aria-pressed", String(callLayout === mode));
      b.onclick = () => {
        if (!VALID_LAYOUTS.has(mode)) return;
        callLayout = mode;
        prefs.setItem("callLayout", mode);
        updateCallPane();
      };
    }

    document.body.classList.add("has-call");
    workspace.className = "workspace call-active layout-" + callLayout;
    callPane.hidden = false;

    // Mount the call iframe ONCE so switching games/tables NEVER drops the call!
    if (mountedCallUrl !== trustedUrl) {
      mountedCallUrl = trustedUrl;
      callPane.replaceChildren();
      const bar = el("div", "", callPane, "call-pane-bar");
      el("span", T("Matrix-Anruf (aktiv)", "Matrix Call (live)"), bar);
      const pop = el("a", T("Neuer Tab", "New tab"), bar, "compact");
      pop.href = trustedUrl;
      pop.target = "_blank";
      pop.rel = "noopener";
      const iframe = document.createElement("iframe");
      iframe.className = "call-frame";
      iframe.src = trustedUrl;
      iframe.allow = "camera; microphone; display-capture; fullscreen";
      iframe.referrerPolicy = "no-referrer";
      iframe.title = "Matrix Call";
      callPane.append(iframe);
    } else {
      const barLabel = callPane.querySelector(".call-pane-bar > span");
      if (barLabel) {
        barLabel.textContent = T("Matrix-Anruf (aktiv)", "Matrix Call (live)");
      }
      const pop = callPane.querySelector(".call-pane-bar > a");
      if (pop) {
        pop.textContent = T("Neuer Tab", "New tab");
      }
    }
  } else {
    document.body.classList.remove("has-call");
    workspace.className = "workspace";
    callPane.hidden = true;
  }
}

async function ensureExternalStage(t, { retry = false } = {}) {
  if (!t?.remote?.started || !t.remote.canLaunch) {
    clearExternalStage();
    return;
  }
  if (mountedExternal.tableId === t.id && mountedExternal.url) {
    externalStage.hidden = false;
    updateExternalStageCopy();
    return;
  }
  if (!retry && failedExternalTableId === t.id) {
    externalStage.hidden = false;
    updateExternalStageCopy();
    return;
  }
  if (pendingExternalTableId === t.id) return;
  const reqId = ++externalReqId;
  pendingExternalTableId = t.id;
  failedExternalTableId = null;
  try {
    const launch = await api("launch", { id: t.id });
    if (reqId !== externalReqId || inLobby || activeTableId !== t.id) return;
    const parsedUrl = new URL(launch.url);
    if (parsedUrl.protocol !== "https:") throw Error("Invalid launch URL");

    mountedExternal = {
      tableId: t.id,
      url: parsedUrl.href,
      embeddable: Boolean(launch.embeddable),
      failed: false,
    };
    pendingExternalTableId = null;
    failedExternalTableId = null;
    externalStage.replaceChildren();
    externalStage.hidden = false;
    const bar = el("div", "", externalStage, "external-stage-bar");
    el("span", T("Externe Aktivität läuft", "External activity running"), bar);
    const actions = el("div", "", bar, "btn-group");
    const openLink = el(
      "a",
      T("In neuem Tab öffnen", "Open in new tab"),
      actions,
      "compact primary",
    );
    openLink.dataset.extRole = "open";
    openLink.href = parsedUrl.href;
    openLink.target = "_blank";
    openLink.rel = "noopener";
    if (launch.expiresAt) {
      // A one-use launch URL may already have been consumed by the iframe.
      openLink.removeAttribute("href");
      openLink.remove();
      const openBtn = btn(
        T("In neuem Tab öffnen", "Open in new tab"),
        async () => {
          const tab = window.open("about:blank", "_blank");
          if (!tab)
            throw Object.assign(new Error("Popup blocked"), {
              code: "popup_blocked",
            });
          tab.opener = null;
          try {
            const next = await api("launch", { id: t.id });
            const target = new URL(next.url);
            if (
              target.origin !== parsedUrl.origin ||
              target.protocol !== "https:"
            )
              throw Error("Invalid launch URL");
            tab.location.replace(target.href);
            if (launch.embeddable) {
              externalStage.querySelector("iframe.activity-frame")?.remove();
              externalStage.querySelector("[data-ext-role='fs']")?.remove();
              externalStage
                .querySelector("[data-ext-role='detached-box']")
                ?.remove();
              mountedExternal.embeddable = false;
              const box = el("div", "", externalStage, "external-error");
              box.dataset.extRole = "detached-box";
              const hint = el(
                "p",
                T(
                  "Das Spiel wurde in einem neuen Tab geöffnet und dort fortgesetzt.",
                  "This game was opened in a new tab and continued there.",
                ),
                box,
              );
              hint.dataset.extRole = "detached-hint";
              const reopen = el(
                "button",
                T("Hier wieder öffnen", "Reopen here"),
                box,
                "compact primary",
              );
              reopen.type = "button";
              reopen.dataset.extRole = "reopen";
              reopen.onclick = () => {
                mountedExternal.tableId = null;
                void ensureExternalStage(t, { retry: true });
              };
            }
          } catch (e) {
            tab.close();
            throw e;
          }
        },
        actions,
        "compact primary",
      );
      openBtn.dataset.extRole = "open";
    }
    if (launch.embeddable) {
      const iframe = document.createElement("iframe");
      iframe.className = "activity-frame";
      iframe.src = parsedUrl.href;
      iframe.sandbox =
        "allow-scripts allow-same-origin allow-forms allow-popups";
      iframe.allow = "fullscreen";
      iframe.referrerPolicy = "no-referrer";
      iframe.title = T("Aktivität", "Activity");
      const fsBtn = el(
        "button",
        T("Vollbild", "Fullscreen"),
        actions,
        "compact",
      );
      fsBtn.type = "button";
      fsBtn.dataset.extRole = "fs";
      fsBtn.onclick = () => iframe.requestFullscreen?.().catch(() => null);
      externalStage.append(iframe);
    } else {
      const tabHint = el(
        "p",
        T(
          "Dieser Provider öffnet sich in einem eigenen Browser-Tab. Dein Anruf bleibt hier aktiv.",
          "This provider opens in its own browser tab. Your call stays active here.",
        ),
        externalStage,
      );
      tabHint.dataset.extRole = "tab-hint";
    }
  } catch (e) {
    if (reqId !== externalReqId) return;
    pendingExternalTableId = null;
    if (token && (e.status === 401 || (e.status === 403 && e.auth))) {
      setNotice(
        "Anmeldung abgelaufen oder ungültig.",
        "Expired or invalid sign-in.",
      );
      reset();
      return;
    }
    failedExternalTableId = t.id;
    mountedExternal = {
      tableId: t.id,
      url: null,
      embeddable: false,
      failed: true,
    };
    externalStage.replaceChildren();
    externalStage.hidden = false;
    const errBox = el("div", "", externalStage, "external-error");
    el(
      "p",
      T(
        "Start-Link konnte nicht abgerufen werden.",
        "Could not fetch activity launch link.",
      ),
      errBox,
    );
    const retry = el(
      "button",
      T("Erneut versuchen", "Retry"),
      errBox,
      "compact primary",
    );
    retry.type = "button";
    retry.onclick = () => ensureExternalStage(t, { retry: true });
    setNotice(
      "Start-Link konnte nicht abgerufen werden.",
      "Could not fetch activity launch link.",
    );
  }
}

function reset() {
  token = null;
  sessions.removeItem(store);
  if (room) sessions.removeItem("lastUser:" + room);
  current = null;
  activeTableId = null;
  inLobby = false;
  last = "";
  lastTurnKey = "";
  selected = null;
  pendingPromotion = null;
  pendingSuitCard = null;
  pendingUno = false;
  scribblOptions = { rounds: 4, drawingTime: 80 };
  pendingConfirm = null;
  confirmTriggerKey = null;
  shouldFocusConfirm = false;
  pendingReturnFocusKey = null;
  pendingOverlayTriggerKey = null;
  pendingChallenge = null;
  pendingHandoff = null;
  abortWait("reset");
  waitRestartNeeded = false;
  waitReplaced = false;
  waitRunning = false;
  if (handoffTimer) {
    clearTimeout(handoffTimer);
    handoffTimer = null;
  }
  rulesOpen = false;
  document.title = "Matrix Activities";
  sessionEpoch++;
  providerHealth.clear();
  providerHealthAt = 0;
  providerHealthBusy = false;
  flipOverrides.clear();
  clearExternalStage();
  updateCallPane();
  login();
}

async function enter(data) {
  token = data.token;
  waitReplaced = false;
  pendingChallenge = null;
  const oldStore = store;
  const prevRoom = room;
  if (typeof data.room === "string" && data.room) room = data.room;
  if (typeof data.user === "string" && data.user) user = data.user;
  if (
    typeof data.tableId === "string" &&
    /^[a-zA-Z0-9-]{1,80}$/.test(data.tableId)
  ) {
    requestedTableId = data.tableId;
  } else if (prevRoom && room !== prevRoom) {
    requestedTableId = "";
  }
  store = "session" + JSON.stringify([room, user]);
  if (oldStore !== store) sessions.removeItem(oldStore);
  sessions.setItem(store, token);
  if (room && user) sessions.setItem("lastUser:" + room, user);
  if (!widget && room && user) {
    const u = new URL(location.href);
    u.searchParams.set("roomId", room);
    u.searchParams.set("userId", user);
    if (requestedTableId) u.searchParams.set("tableId", requestedTableId);
    else u.searchParams.delete("tableId");
    history.replaceState(null, "", u.pathname + u.search);
  }
  try {
    await sync();
  } finally {
    if (token) scheduleWait();
  }
}

function renderChallenge() {
  if (!pendingChallenge) return login();
  document.title = "Matrix Activities";
  root.replaceChildren();
  const confirmCard = el("div", "", root, "auth-card");
  el("h1", T("Im Raum bestätigen", "Confirm in room"), confirmCard);
  el(
    "p",
    T(
      "Sende diesen Befehl innerhalb von zwei Minuten in den angegebenen Raum. Bestätige nur eigene Anfragen.",
      "Send this command in the room within two minutes. Only confirm your own requests.",
    ),
    confirmCard,
  );
  el("p", pendingChallenge.room, confirmCard, "auth-room");
  el("code", pendingChallenge.command, confirmCard, "auth-code");
  const actions = el("div", "", confirmCard, "auth-actions");
  btn(
    T("Gesendet, anmelden", "Sent, sign in"),
    async () => enter(await api("confirm", { proof: pendingChallenge.proof })),
    actions,
    "primary",
  );
  btn(
    T("Zurück", "Back"),
    () => {
      pendingChallenge = null;
      login();
    },
    actions,
    "ghost-btn",
  );
}

function login() {
  pendingChallenge = null;
  document.title = "Matrix Activities";
  root.replaceChildren();
  const card = el("div", "", root, "auth-card");
  el("h1", T("Gemeinsam spielen", "Play together"), card);
  el(
    "p",
    T(
      "Dein Anruf läuft in Matrix weiter. Für den Spieltisch muss der Bot im Raum sein.",
      "Your call stays in Matrix. The bot must be in the room.",
    ),
    card,
  );
  if (widget) {
    const widgetRow = el("div", "", card, "auth-actions");
    const w = btn(
      T("Mit Matrix anmelden", "Sign in with Matrix"),
      async () => {
        const { access_token } = await widget.requestOpenIDConnectToken();
        await enter(await api("openid", { room, user, access_token }));
      },
      widgetRow,
      "primary",
    );
    w.disabled = !ready;
    if (!ready)
      widget.once("ready", () => {
        ready = true;
        w.disabled = false;
      });
    const browserParams = new URLSearchParams({ roomId: room });
    if (user) browserParams.set("userId", user);
    if (requestedTableId) browserParams.set("tableId", requestedTableId);
    browserParams.set("lang", de ? "de" : "en");
    if (requestedCallUrl) browserParams.set("callUrl", requestedCallUrl);
    const a = el("a", T("Browser öffnen", "Open browser"), widgetRow);
    a.href = "/?" + browserParams.toString();
    a.target = "_blank";
    a.rel = "noopener";
  }
  function field(name, value) {
    const label = el("label", name, card, "auth-field"),
      input = el("input", "", label);
    input.value = value;
    return input;
  }
  const r = field(T("Raum-ID", "Room ID"), room),
    u = field(T("Matrix-Benutzer-ID", "Matrix user ID"), user);
  const submitRow = el("div", "", card, "auth-actions");
  btn(
    T("Bestätigungscode anfordern", "Request confirmation code"),
    async () => {
      const roomTrimmed = r.value.trim();
      const { command, proof } = await api("challenge", {
        room: roomTrimmed,
        user: u.value.trim(),
      });
      pendingChallenge = { room: roomTrimmed, command, proof };
      renderChallenge();
    },
    submitRow,
    widget ? "" : "primary",
  );
}

async function sync(
  action = "status",
  extra = {},
  { background = false } = {},
) {
  const seq = ++syncSeq;
  const t = current?.table;
  const targetLobby = extra.lobby === true || (inLobby && !extra.id);
  const targetId =
    extra.id ??
    (targetLobby
      ? undefined
      : activeTableId ||
        t?.id ||
        (action === "status" ? requestedTableId : ""));
  const payload = {
    id: targetId || undefined,
    revision: extra.revision ?? t?.revision,
    ...(targetLobby && action === "status" ? { lobby: true } : {}),
    ...extra,
  };
  const result = await api(action, payload);
  // Discard stale background poll response if a newer user action already ran.
  if (background && seq !== syncSeq) return;
  if (!background && token && !document.hidden && waitReplaced) {
    waitReplaced = false;
    scheduleWait(200);
  }
  if (
    action === "create" ||
    action === "join" ||
    action === "close" ||
    action === "leave" ||
    extra.lobby === true ||
    (action === "status" && targetId && targetId === requestedTableId)
  ) {
    requestedTableId = "";
    if (!widget) {
      const u = new URL(location.href);
      if (u.searchParams.has("tableId")) {
        u.searchParams.delete("tableId");
        history.replaceState(null, "", u.pathname + u.search + u.hash);
      }
    }
  }

  if (action === "create" || action === "join") {
    inLobby = false;
    activeTableId = result.table?.id || null;
    if (mountedExternal.tableId !== activeTableId) clearExternalStage();
  } else if (action === "rematch") {
    if (result.table?.id) flipOverrides.delete(result.table.id);
    activeTableId = result.table?.id || null;
  } else if (action === "close" || action === "leave") {
    inLobby = true;
    activeTableId = null;
    clearExternalStage();
  } else if (action === "status") {
    if (extra.lobby === true || !result.table) {
      inLobby = true;
      activeTableId = null;
      clearExternalStage();
    } else if (extra.id || (targetId && targetId === result.table.id)) {
      inLobby = false;
      activeTableId = result.table.id;
    } else if (!inLobby) {
      activeTableId = result.table.id;
    }
  } else if (result.table && !inLobby) {
    activeTableId = result.table.id;
  }

  const key = JSON.stringify({
    result: { ...result, roomVersion: undefined },
    inLobby,
    categoryFilter,
  });
  if (last !== key) {
    const prevTable = current?.table;
    const nextTable = result.table;
    if (
      prevTable &&
      nextTable &&
      prevTable.id === nextTable.id &&
      (prevTable.players.indexOf(result.user) !==
        nextTable.players.indexOf(result.user) ||
        (prevTable.state?.winner !== null && nextTable.state?.winner === null))
    ) {
      flipOverrides.delete(nextTable.id);
    }
    const nextTurnKey = nextTable
      ? JSON.stringify([
          nextTable.id,
          nextTable.players.indexOf(result.user),
          nextTable.state?.currentPlayer ?? null,
          nextTable.state?.winner ?? null,
          nextTable.state?.phase ?? null,
          nextTable.state?.drawnCardId ?? null,
          nextTable.state?.hand?.length ?? null,
          nextTable.state?.moveCount ?? null,
          nextTable.state?.lastMove ?? null,
        ])
      : "lobby";
    const turnChanged = nextTurnKey !== lastTurnKey;
    if (turnChanged || (action === "move" && extra.catchUno !== true)) {
      selected = null;
      pendingPromotion = null;
      pendingSuitCard = null;
      pendingUno = false;
      lastTurnKey = nextTurnKey;
    }
    if (pendingConfirm) {
      const canCloseNext =
        result.canClose ??
        (nextTable
          ? (nextTable.host || nextTable.players[0]) === result.user
          : false);
      const isActiveNext = nextTable
        ? nextTable.players.includes(result.user) &&
          !(nextTable.left || []).includes(result.user)
        : false;
      if (
        !nextTable ||
        nextTable.id !== prevTable?.id ||
        (pendingConfirm.id === "announce" &&
          (nextTable.started || !result.canAnnounce)) ||
        (pendingConfirm.id === "close" && !canCloseNext) ||
        (pendingConfirm.id === "leave" && !isActiveNext)
      ) {
        pendingConfirm = null;
        confirmTriggerKey = null;
      }
    }
    if (!nextTable || nextTable.id !== prevTable?.id) {
      rulesOpen = false;
      scribblOptions = { rounds: 4, drawingTime: 80 };
    }
    // Preserve focus & search cursor when a background update refreshes the view
    current = result;
    last = key;
    withSearchRestore(() => {
      updateCallPane();
      draw();
    });
  } else if (current) {
    current.roomVersion = result.roomVersion;
  }
}

function categoryLabel(cat) {
  return (
    {
      all: T("Alle", "All"),
      board: T("Brettspiel", "Board"),
      cards: T("Karten", "Cards"),
      tabletop: T("Tabletop", "Tabletop"),
      drawing: T("Zeichnen", "Drawing"),
      party: T("Party", "Party"),
      sandbox: T("Sandbox", "Sandbox"),
    }[cat] || cat
  );
}

function seatSwatchClass(gameId, seatIdx) {
  if (gameId === "connect4") return "swatch-c4-" + (seatIdx % 2);
  if (gameId === "chess") return "swatch-chess-" + (seatIdx % 2);
  if (gameId === "reversi") return "swatch-reversi-" + (seatIdx % 2);
  if (gameId === "checkers") return "swatch-checker-" + (seatIdx % 2);
  if (gameId === "chinesechess") return "swatch-xq-" + (seatIdx % 2);
  if (gameId === "gomoku") return "swatch-gomoku-" + (seatIdx % 2);
  if (gameId === "tictactoe") return "swatch-ttt-" + (seatIdx % 2);
  return null;
}

function refreshProviderHealth(catalog, { force = false } = {}) {
  if (
    !token ||
    providerHealthBusy ||
    !Array.isArray(catalog) ||
    !catalog.some((g) => g.kind === "remote") ||
    (!force && Date.now() - providerHealthAt < 30000)
  )
    return;
  const epoch = sessionEpoch;
  providerHealthBusy = true;
  providerHealthAt = Date.now();
  api("providers", { refresh: force })
    .then((data) => {
      if (epoch !== sessionEpoch || !Array.isArray(data?.providers)) return;
      let changed = false;
      for (const p of data.providers) {
        if (!p || typeof p.id !== "string") continue;
        const ready = Boolean(p.ready);
        if (providerHealth.get(p.id) !== ready) {
          providerHealth.set(p.id, ready);
          changed = true;
        }
      }
      if (
        Array.isArray(data.catalog) &&
        current &&
        JSON.stringify(current.catalog) !== JSON.stringify(data.catalog)
      ) {
        current.catalog = data.catalog;
        changed = true;
      }
      if (changed && current && (!current.table || inLobby)) {
        withSearchRestore(draw);
      }
    })
    .catch(() => null)
    .finally(() => {
      if (epoch === sessionEpoch) providerHealthBusy = false;
    });
}

function addCopyRoomLinkBtn(parent, tableId = null) {
  const targetRoom = current?.room || room;
  const link = new URL("/", location.origin);
  if (targetRoom) link.searchParams.set("roomId", targetRoom);
  if (tableId) link.searchParams.set("tableId", tableId);
  const label = tableId
    ? T("Tischlink kopieren", "Copy table link")
    : T("Raumlink kopieren", "Copy room link");
  btn(
    label,
    async () => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(link.href);
          setNotice("Link kopiert", "Link copied");
          return;
        }
      } catch {
        // Fall back below when widget iframe blocks clipboard API
      }
      const ta = document.createElement("textarea");
      ta.value = link.href;
      ta.setAttribute("readonly", "");
      ta.className = "sr-copy";
      document.body.append(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      ta.remove();
      if (ok) setNotice("Link kopiert", "Link copied");
      else setNotice("Link: " + link.href, "Link: " + link.href);
    },
    parent,
  );
}

function draw() {
  root.replaceChildren();
  const { user, room, catalog, tables = [], table: t, rtc } = current;
  const rtcUsers = new Set(rtc?.participants || []);

  // Compact session context strip
  const ctxBar = el("div", "", root, "context-bar");
  const ctxIds = el("div", "", ctxBar, "context-ids");
  const userTag = el("span", shortName(user), ctxIds, "ctx-pill ctx-user");
  userTag.title = user;
  const roomTag = el("span", room, ctxIds, "ctx-pill ctx-room");
  roomTag.title = room;
  const ctxActions = el("div", "", ctxBar, "context-actions");
  if (widget) {
    btn(
      T("Im Browser fortsetzen", "Continue in browser"),
      async () => {
        const handoffBody =
          activeTableId && !inLobby ? { tableId: activeTableId } : {};
        const { code } = await api("handoff", handoffBody);
        pendingHandoff = { code, expiresAt: Date.now() + 60000 };
        if (handoffTimer) clearTimeout(handoffTimer);
        handoffTimer = setTimeout(() => {
          handoffTimer = null;
          if (pendingHandoff && pendingHandoff.expiresAt <= Date.now()) {
            pendingHandoff = null;
            if (current) draw();
          }
        }, 60050);
        draw();
      },
      ctxActions,
      "compact ghost-btn",
    );
    if (pendingHandoff && pendingHandoff.expiresAt > Date.now()) {
      const a = el(
        "a",
        T("Jetzt öffnen (60 s)", "Open now (60 s)"),
        ctxActions,
        "compact primary handoff-link",
      );
      const handoffUrl = new URL("/", location.origin);
      handoffUrl.searchParams.set("lang", de ? "de" : "en");
      if (requestedCallUrl) {
        const safeCall = resolveTrustedCallUrl();
        if (safeCall) handoffUrl.searchParams.set("callUrl", safeCall);
      }
      a.href =
        handoffUrl.pathname + handoffUrl.search + "#" + pendingHandoff.code;
      a.target = "_blank";
      a.rel = "noopener";
      a.onclick = () => {
        pendingHandoff = null;
        if (handoffTimer) {
          clearTimeout(handoffTimer);
          handoffTimer = null;
        }
        setTimeout(() => {
          if (current) draw();
        }, 0);
      };
    } else {
      pendingHandoff = null;
      if (handoffTimer) {
        clearTimeout(handoffTimer);
        handoffTimer = null;
      }
    }
  }
  btn(
    T("Abmelden", "Sign out"),
    async () => {
      try {
        await api("logout");
      } finally {
        reset();
      }
    },
    ctxActions,
    "compact ghost-btn",
  );

  if (rtc?.active) {
    const rtcFormatName = makeNameFormatter(rtc.participants || []);
    const bar = el("div", "", root, "rtc-bar");
    const rtcLeft = el("div", "", bar, "rtc-head");
    el("span", "", rtcLeft, "live-dot");
    el(
      "strong",
      T("MatrixRTC-Call aktiv", "MatrixRTC call active") +
        " (" +
        rtc.callCount +
        ")",
      rtcLeft,
    );
    const names = el("span", "", bar, "rtc-names");
    for (const p of rtc.participants.slice(0, 8)) {
      el(
        "span",
        p === user ? T("du", "you") : rtcFormatName(p),
        names,
        "badge live",
      );
    }
    if (rtc.participants.length > 8) {
      el("span", "+" + (rtc.participants.length - 8), names, "badge");
    }
  }

  const meta = t ? catalog.find((g) => g.id === t.game) : null;

  if (t && t.unavailable && !inLobby) {
    document.title = "Matrix Activities";
    clearExternalStage();
    const isHost = (t.host || t.players[0]) === user;
    const canClose = Boolean(current.canClose ?? isHost);
    const panel = el("div", "", root, "waiting-panel");
    el("h1", t.game, panel);
    el(
      "p",
      T(
        "Dieses Spiel ist auf dem Server nicht mehr verfügbar. Du kannst den Tisch schließen oder zur Lobby zurückkehren.",
        "This game is no longer available on this server. You can close this table or return to the lobby.",
      ),
      panel,
      "waiting-status",
    );
    const actions = el("div", "", panel, "btn-group");
    const backBtn = btn(
      T("Zur Lobby", "Back to lobby"),
      () => sync("status", { lobby: true }),
      actions,
      "compact",
    );
    backBtn.dataset.focusKey = "back-to-lobby";
    if (canClose) {
      const closeBtn = btn(
        T("Tisch schließen", "Close table"),
        () => sync("close"),
        actions,
        "danger-btn compact",
      );
      closeBtn.dataset.focusKey = "table-close";
    }
  } else if (!t || inLobby || !meta) {
    document.title = "Matrix Activities";
    clearExternalStage();
    refreshProviderHealth(catalog);
    const hero = el("div", "", root, "lobby-hero");
    el("h1", T("Spiel auswählen", "Pick a game"), hero);
    el(
      "p",
      T(
        "Starte einen Tisch im Raum oder tritt einer laufenden Partie bei.",
        "Start a table in this room or join an active match.",
      ),
      hero,
      "hero-sub",
    );

    if (tables.length > 0) {
      const lobbyFormatName = makeNameFormatter([
        ...tables.flatMap((item) => [item.host, ...(item.players || [])]),
        user,
      ]);
      const sortedTables = [...tables].sort((a, b) => {
        const rank = (item) =>
          item.yourTurn || item.unoAlert
            ? 0
            : item.joined && !item.finished
              ? 1
              : !item.started
                ? 2
                : !item.finished
                  ? 3
                  : 4;
        return rank(a) - rank(b);
      });
      const sec = el("section", "", root, "lobby-section");
      el(
        "h2",
        T("Aktive Tische im Raum", "Active tables in this room") +
          " (" +
          tables.length +
          ")",
        sec,
      );
      const list = el("div", "", sec, "tables-list");
      for (const item of sortedTables) {
        const itemMeta = catalog.find((g) => g.id === item.game);
        const card = el(
          "div",
          "",
          list,
          "table-card" +
            (item.joined ? " joined" : "") +
            (item.yourTurn || item.unoAlert ? " is-your-turn" : ""),
        );
        const lead = el("div", "", card, "table-card-lead");
        const iconWrap = el("span", "", lead, "game-icon-box");
        iconWrap.append(gameIconSvg(item.game, itemMeta?.category || "board"));
        const info = el("div", "", lead, "table-card-info");
        const titleRow = el("div", "", info, "table-card-title");
        el(
          "strong",
          itemMeta ? T(itemMeta.title.de, itemMeta.title.en) : item.game,
          titleRow,
        );
        if (item.yourTurn) {
          el(
            "span",
            T("Du bist dran", "Your turn"),
            titleRow,
            "badge turn-badge",
          );
        } else if (item.unoAlert) {
          el("span", "UNO!", titleRow, "badge uno-badge");
        }
        el(
          "span",
          item.finished
            ? T("Beendet", "Finished")
            : item.started
              ? T("Läuft", "Live")
              : T("Offen", "Open"),
          titleRow,
          "badge" + (item.started && !item.finished ? " live" : ""),
        );
        const hostShort = lobbyFormatName(item.host);
        const sub = el(
          "small",
          item.activePlayers.length +
            (itemMeta ? " / " + itemMeta.max : "") +
            T(" aktiv", " active") +
            " · Host: " +
            hostShort,
          info,
        );
        sub.title = item.host;
        const actions = el("div", "", card, "btn-group");
        const openBtn = btn(
          item.joined ? T("Öffnen", "Open") : T("Ansehen", "View"),
          () => sync("status", { id: item.id }),
          actions,
          item.joined ? "primary compact" : "compact",
        );
        openBtn.dataset.focusKey = "table-open-" + item.id;
        if (
          !item.joined &&
          (!item.started ||
            (itemMeta?.kind === "remote" && itemMeta?.lateJoin)) &&
          (!itemMeta || item.players.length < itemMeta.max)
        ) {
          const joinBtn = btn(
            T("Beitreten", "Join"),
            () =>
              sync("join", {
                id: item.id,
                revision: item.revision,
              }),
            actions,
            "primary compact",
          );
          joinBtn.dataset.focusKey = "table-join-" + item.id;
        }
      }
    }

    const catSec = el("section", "", root, "lobby-section");
    const catHead = el("div", "", catSec, "catalog-head");
    el("h2", T("Neues Spiel starten", "Start a new activity"), catHead);
    const cats = ["all", ...new Set(catalog.map((g) => g.category))];
    if (cats.length > 2) {
      const bar = el("div", "", catHead, "filters");
      for (const c of cats) {
        const fb = el(
          "button",
          categoryLabel(c),
          bar,
          "compact" + (categoryFilter === c ? " active" : ""),
        );
        fb.type = "button";
        fb.dataset.focusKey = "filter-" + c;
        fb.setAttribute("aria-pressed", String(categoryFilter === c));
        fb.onclick = () => {
          categoryFilter = c;
          last = JSON.stringify({
            result: { ...current, roomVersion: undefined },
            inLobby,
            categoryFilter,
          });
          withSearchRestore(draw);
        };
      }
    }

    const search = el("input", "", catSec, "catalog-search");
    search.type = "search";
    search.placeholder = T(
      "Spiel oder Anbieter suchen",
      "Search games or providers",
    );
    search.setAttribute("aria-label", search.placeholder);
    search.value = catalogSearch;

    if ([...providerHealth.values()].some((ready) => ready === false)) {
      const retryRow = el("div", "", catSec, "provider-retry");
      el(
        "small",
        T(
          "Ein oder mehrere externe Anbieter sind gerade nicht erreichbar.",
          "One or more external providers are currently unreachable.",
        ),
        retryRow,
      );
      btn(
        T("Erneut prüfen", "Retry check"),
        () => refreshProviderHealth(catalog, { force: true }),
        retryRow,
        "compact ghost-btn",
      );
    }

    const grid = el("section", "", catSec, "catalog");
    for (const g of catalog) {
      if (categoryFilter !== "all" && g.category !== categoryFilter) continue;
      const b = btn(
        "",
        () => sync("create", { game: g.id }),
        grid,
        "game-card",
      );
      b.dataset.focusKey = "game-" + g.id;
      b.dataset.search = [g.id, g.title.de, g.title.en, g.provider]
        .join(" ")
        .toLowerCase();
      const iconBox = el("span", "", b, "game-icon-box");
      iconBox.append(gameIconSvg(g.id, g.category));
      const body = el("span", "", b, "game-card-body");
      const titleLine = el("span", "", body, "game-card-title");
      el("strong", T(g.title.de, g.title.en), titleLine);
      if (g.kind === "remote") {
        el("span", T("Extern", "Remote"), titleLine, "badge");
        if (providerHealth.get(g.provider) === false) {
          el("span", T("Offline", "Offline"), titleLine, "badge left");
        }
      }
      const playersText =
        (g.min === g.max ? String(g.min) : g.min + "–" + g.max) +
        T(" Pers.", " pl.");
      const cleanDuration = g.duration
        ? g.duration.replace(/^~\s*/, "").replace(/ /g, "\u00a0")
        : "";
      el(
        "small",
        playersText +
          " · " +
          categoryLabel(g.category) +
          (cleanDuration ? " · " + cleanDuration : ""),
        body,
      );
    }
    const empty = el(
      "p",
      categoryFilter === "all"
        ? T("Keine passenden Spiele gefunden.", "No matching games found.")
        : T(
            "Keine Treffer in dieser Kategorie.",
            "No matches in this category.",
          ),
      catSec,
      "empty-state",
    );
    empty.setAttribute("role", "status");
    search.oninput = () => {
      catalogSearch = search.value;
      const terms = catalogSearch.trim().toLowerCase().split(/\s+/);
      for (const entry of grid.children)
        entry.hidden = !terms.every((term) =>
          entry.dataset.search.includes(term),
        );
      empty.hidden = !!grid.querySelector("button:not([hidden])");
    };
    search.oninput();
  } else {
    const leftSet = new Set(t.left || []);
    const nameOf = makeNameFormatter(t.players || []);
    const i = t.players.indexOf(user),
      activeSeat = i >= 0 && !leftSet.has(user),
      s = t.state,
      { max, min, title, renderer, kind, lateJoin } = meta,
      isHost = (t.host || t.players[0]) === user,
      activeCount = t.players.filter((p) => !leftSet.has(p)).length;

    const topRow = el("div", "", root, "table-header");
    const titleGroup = el("div", "", topRow, "table-title-group");
    const iconBox = el("span", "", titleGroup, "game-icon-box");
    iconBox.append(gameIconSvg(t.game, meta.category));
    el("h1", T(title.de, title.en), titleGroup);
    const backBtn = btn(
      T("Zur Lobby", "Back to lobby") +
        (tables.length > 1 ? " (" + tables.length + ")" : ""),
      () => sync("status", { lobby: true }),
      topRow,
      "compact",
    );
    backBtn.dataset.focusKey = "back-to-lobby";

    // Seat cards strip
    const seats = el("div", "", root, "seats-strip");
    t.players.forEach((p, j) => {
      const hasLeft = leftSet.has(p);
      const isTurn = Boolean(s && s.winner === null && s.currentPlayer === j);
      const isWinner = Boolean(s && s.winner === j);
      const chip = el(
        "div",
        "",
        seats,
        "seat-chip" +
          (isTurn ? " is-turn" : "") +
          (isWinner ? " is-winner" : "") +
          (hasLeft ? " is-left" : ""),
      );
      const swatchCls = seatSwatchClass(t.game, j);
      if (swatchCls) el("span", "", chip, "seat-swatch " + swatchCls);
      const nameEl = el(
        "span",
        nameOf(p) + (j === i ? T(" (du)", " (you)") : ""),
        chip,
        "seat-name",
      );
      nameEl.title = p;
      if (p === (t.host || t.players[0])) el("span", "Host", chip, "badge");
      if (rtcUsers.has(p)) el("span", "Call", chip, "badge live");
      if (hasLeft) el("span", T("verlassen", "left"), chip, "badge left");
      if (s?.handSizes && s.handSizes[j] !== undefined)
        el(
          "span",
          String(s.handSizes[j]) + T(" K.", " c."),
          chip,
          "badge count-badge",
        );
      else if (s?.scores && s.scores[j] !== undefined)
        el("span", String(s.scores[j]), chip, "badge count-badge");
    });

    const canClose = Boolean(current.canClose ?? isHost);
    const askConfirm = (
      id,
      message,
      confirmLabel,
      danger,
      onConfirm,
      triggerKey = null,
    ) => {
      confirmTriggerKey = triggerKey;
      shouldFocusConfirm = true;
      pendingConfirm = { id, message, confirmLabel, danger, onConfirm };
      draw();
    };

    if (kind === "remote" && t.remote?.started) {
      document.title = "Matrix Activities";
      if (activeSeat) {
        ensureExternalStage(t);
        if (lateJoin && t.players.length < max) {
          const shareRow = el("div", "", root, "btn-group");
          addCopyRoomLinkBtn(shareRow, t.id);
        }
      } else {
        clearExternalStage();
        el("p", T("Externe Partie läuft.", "External activity is live."));
        if (lateJoin && t.players.length < max) {
          const joinExt = btn(
            T("Beitreten", "Join"),
            () => sync("join"),
            root,
            "primary",
          );
          joinExt.dataset.focusKey = "table-join";
        }
      }
    } else if (!s) {
      document.title = "Matrix Activities";
      clearExternalStage();
      const waitBox = el("div", "", root, "waiting-panel");
      el(
        "div",
        t.started
          ? T("Partie läuft.", "Game in progress.")
          : T("Plätze belegt: ", "Seats filled: ") +
              t.players.length +
              " / " +
              max +
              (t.players.length < min
                ? T(
                    " (mindestens " + min + " erforderlich)",
                    " (at least " + min + " required)",
                  )
                : T(" · Bereit zum Starten", " · Ready to start")),
        waitBox,
        "waiting-status",
      );
      const isScribbl =
        isHost &&
        !t.started &&
        kind === "remote" &&
        t.game.startsWith("scribbl-");
      if (isScribbl) {
        const optsBox = el("div", "", waitBox, "scribbl-options");
        const roundGroup = el("div", "", optsBox, "option-group");
        el("small", T("Runden", "Rounds"), roundGroup);
        const roundRow = el("div", "", roundGroup, "option-row");
        for (const rVal of [2, 4, 6]) {
          const rb = el(
            "button",
            String(rVal),
            roundRow,
            "compact" + (scribblOptions.rounds === rVal ? " active" : ""),
          );
          rb.type = "button";
          rb.dataset.focusKey = "scribbl-rounds-" + rVal;
          rb.setAttribute(
            "aria-pressed",
            String(scribblOptions.rounds === rVal),
          );
          rb.onclick = () => {
            scribblOptions.rounds = rVal;
            withSearchRestore(draw);
          };
        }
        const timeGroup = el("div", "", optsBox, "option-group");
        el("small", T("Zeichenzeit", "Draw time"), timeGroup);
        const timeRow = el("div", "", timeGroup, "option-row");
        for (const tVal of [60, 80, 120]) {
          const tb = el(
            "button",
            tVal + " s",
            timeRow,
            "compact" + (scribblOptions.drawingTime === tVal ? " active" : ""),
          );
          tb.type = "button";
          tb.dataset.focusKey = "scribbl-time-" + tVal;
          tb.setAttribute(
            "aria-pressed",
            String(scribblOptions.drawingTime === tVal),
          );
          tb.onclick = () => {
            scribblOptions.drawingTime = tVal;
            withSearchRestore(draw);
          };
        }
      }
      const waitActions = el("div", "", waitBox, "btn-group");
      if (i < 0 && !t.started && t.players.length < max) {
        const joinBtn = btn(
          T("Beitreten", "Join"),
          () => sync("join"),
          waitActions,
          "primary",
        );
        joinBtn.dataset.focusKey = "table-join";
      }
      if (isHost && !t.started && t.players.length >= min) {
        const startBtn = btn(
          T("Starten", "Start"),
          () =>
            sync("start", isScribbl ? { options: { ...scribblOptions } } : {}),
          waitActions,
          "primary",
        );
        startBtn.dataset.focusKey = "table-start";
      }
      if (current.canAnnounce) {
        const annBtn = btn(
          T("Im Raum ankündigen", "Announce in room"),
          () =>
            askConfirm(
              "announce",
              [
                "Der Bot veröffentlicht Spielname und Raumlink im Matrix-Raum.",
                "The bot will post the game title and room link in this Matrix room.",
              ],
              ["Jetzt senden", "Send now"],
              false,
              async () => {
                try {
                  await api("announce", { id: t.id, revision: t.revision });
                  await sync();
                  setNotice("Ankündigung gesendet.", "Announcement sent.");
                } catch (e) {
                  if (e.status === 412)
                    setNotice(
                      "Keine Ankündigungen in verschlüsselten Räumen.",
                      "Announcements are disabled in encrypted rooms.",
                    );
                  else if (e.status === 422)
                    setNotice(
                      "Du und der Bot brauchen Schreibrechte.",
                      "You and the bot need permission to send messages.",
                    );
                  else throw e;
                }
              },
              "table-announce",
            ),
          waitActions,
        );
        annBtn.dataset.focusKey = "table-announce";
      }
      if (activeSeat) {
        addCopyRoomLinkBtn(waitActions, t.id);
      }
    } else {
      clearExternalStage();
      const isSpectator = Boolean(s.spectator);
      const turn =
        !isSpectator &&
        activeSeat &&
        s.currentPlayer === i &&
        s.winner === null;
      const finished = s.winner !== null;
      const vulnPlayer =
        Number.isInteger(s.unoVulnerable) &&
        s.unoVulnerable >= 0 &&
        s.unoVulnerable < t.players.length
          ? t.players[s.unoVulnerable]
          : null;
      const catchReady = Boolean(
        !isSpectator &&
        activeSeat &&
        !finished &&
        renderer === "uno" &&
        s.legalActions?.canCatchUno &&
        vulnPlayer &&
        !leftSet.has(vulnPlayer),
      );
      const statusText = finished
        ? s.forfeit
          ? T("Gewonnen durch Aufgabe: ", "Won by forfeit: ") +
            nameOf(t.players[s.winner])
          : s.loser != null
            ? T("Joker bei ", "Joker held by ") + nameOf(t.players[s.loser])
            : s.winner === -1
              ? T("Unentschieden", "Draw")
              : T("Gewonnen hat ", "Winner: ") + nameOf(t.players[s.winner])
        : turn
          ? T("Du bist dran", "Your turn")
          : T("Am Zug: ", "Turn: ") + nameOf(t.players[s.currentPlayer]);

      const banner = el(
        "div",
        "",
        root,
        "turn-banner" +
          (finished ? " is-finished" : turn ? " is-your-turn" : ""),
      );
      banner.setAttribute("role", "status");
      document.title = turn
        ? "• " + T("Du bist dran", "Your turn") + " - Matrix Activities"
        : catchReady
          ? "• UNO! - Matrix Activities"
          : "Matrix Activities";
      el("strong", statusText, banner);
      if (isSpectator) {
        el("span", T("Zuschauermodus", "Spectator mode"), banner, "badge");
      }
      if (
        !isSpectator &&
        finished &&
        activeSeat &&
        kind === "local" &&
        activeCount >= min
      ) {
        const rematchBtn = btn(
          T("Nochmal spielen", "Play again"),
          () => sync("rematch"),
          banner,
          "primary compact",
        );
        rematchBtn.dataset.focusKey = "table-rematch";
      }

      const defaultFlipped =
        (t.game === "chess" ||
          t.game === "chinesechess" ||
          t.game === "checkers") &&
        i === 1;
      const flipped = flipOverrides.has(t.id)
        ? flipOverrides.get(t.id)
        : defaultFlipped;

      const surface = el("div", "", root, "game-surface");
      renderGameSurface({
        container: surface,
        gameId: t.game,
        renderer,
        s,
        t,
        seat: i,
        nameOf,
        turn,
        selected,
        setSelected: (next) => {
          selected = next;
          withSearchRestore(draw);
        },
        pendingPromotion,
        setPendingPromotion: (next) => {
          if (next && !pendingPromotion) {
            pendingOverlayTriggerKey =
              document.activeElement?.dataset?.focusKey || null;
          } else if (!next && pendingOverlayTriggerKey) {
            pendingReturnFocusKey = pendingOverlayTriggerKey;
            pendingOverlayTriggerKey = null;
          }
          pendingPromotion = next;
          withSearchRestore(draw);
        },
        pendingSuitCard,
        setPendingSuitCard: (next) => {
          if (next && !pendingSuitCard) {
            pendingOverlayTriggerKey =
              document.activeElement?.dataset?.focusKey || null;
          } else if (!next && pendingOverlayTriggerKey) {
            pendingReturnFocusKey = pendingOverlayTriggerKey;
            pendingOverlayTriggerKey = null;
          }
          pendingSuitCard = next;
          withSearchRestore(draw);
        },
        pendingUno,
        setPendingUno: (next) => {
          pendingUno = Boolean(next);
          withSearchRestore(draw);
        },
        rulesOpen,
        setRulesOpen: (next) => {
          rulesOpen = Boolean(next);
        },
        flipped,
        toggleFlip: () => {
          flipOverrides.set(t.id, !flipped);
          withSearchRestore(draw);
        },
        T,
        de,
        onMove: (payload) => run(() => sync("move", payload)),
      });
    }

    // Inline confirmation bar (works inside sandboxed Matrix widget iframes without window.confirm)
    if (pendingConfirm) {
      const bar = el("div", "", root, "confirm-bar");
      const msgText = T(pendingConfirm.message[0], pendingConfirm.message[1]);
      bar.setAttribute("role", "alertdialog");
      bar.setAttribute("aria-label", msgText);
      el("span", msgText, bar, "confirm-msg");
      const actions = el("div", "", bar, "btn-group");
      const handler = pendingConfirm.onConfirm;
      const confirmBtn = btn(
        T(pendingConfirm.confirmLabel[0], pendingConfirm.confirmLabel[1]),
        async () => {
          pendingConfirm = null;
          confirmTriggerKey = null;
          draw();
          await handler();
        },
        actions,
        pendingConfirm.danger ? "danger-btn compact" : "primary compact",
      );
      confirmBtn.dataset.focusKey = "confirm-accept";
      const cancelBtn = btn(
        T("Abbrechen", "Cancel"),
        () => {
          pendingConfirm = null;
          pendingReturnFocusKey = confirmTriggerKey;
          confirmTriggerKey = null;
          withSearchRestore(draw);
        },
        actions,
        "ghost-btn compact",
      );
      cancelBtn.dataset.focusKey = "confirm-cancel";
      if (shouldFocusConfirm) {
        shouldFocusConfirm = false;
        (pendingConfirm.danger ? cancelBtn : confirmBtn).focus();
      }
    }

    const ctrlRow = el("div", "", root, "table-controls");
    const isLive = Boolean((s && s.winner === null) || t.remote?.started);
    if (activeSeat) {
      const leaveBtn = btn(
        T("Verlassen", "Leave"),
        () => {
          if (!isLive) return sync("leave");
          const isTwoPlayerLive =
            kind === "local" && s && s.winner === null && activeCount === 2;
          const msg = isTwoPlayerLive
            ? [
                "Wenn du verlässt, gewinnt die Gegenseite durch Aufgabe.",
                "Leaving forfeits the match to your opponent.",
              ]
            : [
                "Tisch verlassen? Andere Teilnehmer können weiterspielen.",
                "Leave this table? Other participants can continue playing.",
              ];
          askConfirm(
            "leave",
            msg,
            ["Jetzt verlassen", "Leave now"],
            true,
            () => sync("leave"),
            "table-leave",
          );
        },
        ctrlRow,
        "ghost-btn",
      );
      leaveBtn.dataset.focusKey = "table-leave";
    }
    if (canClose) {
      const closeBtn = btn(
        T("Tisch schließen", "Close table"),
        () => {
          if (!isLive) return sync("close");
          askConfirm(
            "close",
            [
              "Tisch für alle schließen? Laufende Partie wird beendet.",
              "Close table for everyone? The active game will end.",
            ],
            ["Tisch schließen", "Close table"],
            true,
            () => sync("close"),
            "table-close",
          );
        },
        ctrlRow,
        "danger-btn",
      );
      closeBtn.dataset.focusKey = "table-close";
    }
  }
}

if (window.parent !== window && params.get("widgetId")) {
  document.body.classList.add("widget-mode");
  let parentOrigin = location.origin;
  for (const candidate of [
    location.ancestorOrigins?.[0],
    document.referrer,
    params.get("parentUrl"),
    location.origin,
  ]) {
    if (!candidate || candidate === "null") continue;
    try {
      const host = new URL(candidate);
      if (host.protocol === "vector:" && host.host === "vector") {
        parentOrigin = "vector://vector";
        break;
      }
      if (host.protocol === "https:") {
        parentOrigin = host.origin;
        break;
      }
    } catch {
      // try next candidate
    }
  }
  widget = new WidgetApi(params.get("widgetId"), parentOrigin);
  widget.start();
}

async function pollNow() {
  if (!token || document.hidden || busy || polling) return true;
  polling = true;
  try {
    await sync("status", {}, { background: true });
    return true;
  } catch (e) {
    if (token && (e.status === 401 || (e.status === 403 && e.auth))) {
      reset();
      return true;
    }
    return false;
  } finally {
    polling = false;
  }
}

function abortWait(reason) {
  if (waitTimer) {
    clearTimeout(waitTimer);
    waitTimer = null;
  }
  if (waitAbort) {
    waitAbortReason = reason;
    const ctrl = waitAbort;
    waitAbort = null;
    ctrl.abort();
  }
}

function scheduleWait(delayMs = 0) {
  if (waitTimer) {
    clearTimeout(waitTimer);
    waitTimer = null;
  }
  if (!token || document.hidden || waitRunning || waitReplaced) return;
  waitTimer = setTimeout(() => {
    waitTimer = null;
    void runWaitLoop();
  }, delayMs);
}

async function runWaitLoop() {
  if (!token || document.hidden || waitRunning || waitReplaced) return;
  waitRunning = true;
  const epoch = sessionEpoch;
  let retryDelay = 0;
  try {
    while (token && !document.hidden && epoch === sessionEpoch) {
      const controller = new AbortController();
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        if (waitAbort === controller) waitAbortReason = "timeout";
        controller.abort();
      }, 11000);
      waitAbort = controller;
      waitAbortReason = null;
      try {
        const version = Number.isInteger(current?.roomVersion)
          ? current.roomVersion
          : -1;
        const res = await api("wait", { version }, controller.signal);
        clearTimeout(timeout);
        if (epoch !== sessionEpoch || !token || document.hidden) break;
        if (res?.replaced) {
          waitReplaced = true;
          break;
        }
        if (busy || polling) {
          await new Promise((r) => setTimeout(r, 150));
        } else {
          const ok = await pollNow();
          if (!ok) {
            retryDelay = 2500;
            break;
          }
          if (res?.changed && current?.roomVersion === version) {
            await new Promise((r) => setTimeout(r, 150));
          }
        }
        retryDelay = 0;
      } catch (e) {
        clearTimeout(timeout);
        if (epoch !== sessionEpoch || !token || document.hidden) break;
        if (e.status === 401 || (e.status === 403 && e.auth)) {
          reset();
          break;
        }
        if (e?.name === "AbortError") {
          const reason = timedOut ? "timeout" : waitAbortReason;
          if (reason === "timeout") {
            retryDelay = 250;
            break;
          }
          if (waitRestartNeeded) retryDelay = 200;
          break;
        }
        await pollNow();
        retryDelay = 2500;
        break;
      } finally {
        if (waitAbort === controller) {
          waitAbort = null;
          waitAbortReason = null;
        }
      }
    }
  } finally {
    if (epoch === sessionEpoch) {
      waitRunning = false;
      const restart = waitRestartNeeded;
      waitRestartNeeded = false;
      if (token && !document.hidden && !waitReplaced) {
        if (retryDelay > 0) scheduleWait(retryDelay);
        else if (restart) scheduleWait(200);
      }
    }
  }
}

if (location.hash) {
  const code = location.hash.slice(1);
  history.replaceState(null, "", location.pathname + location.search);
  login();
  run(async () => enter(await api("redeem", { code })));
} else if (token) {
  run(async () => {
    try {
      await sync();
    } finally {
      if (token) scheduleWait();
    }
  });
} else login();

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !current) return;
  if (pendingConfirm) {
    pendingConfirm = null;
    pendingReturnFocusKey = confirmTriggerKey;
    confirmTriggerKey = null;
    withSearchRestore(draw);
  } else if (pendingPromotion) {
    pendingPromotion = null;
    pendingReturnFocusKey = pendingOverlayTriggerKey;
    pendingOverlayTriggerKey = null;
    withSearchRestore(draw);
  } else if (pendingSuitCard) {
    pendingSuitCard = null;
    pendingReturnFocusKey = pendingOverlayTriggerKey;
    pendingOverlayTriggerKey = null;
    withSearchRestore(draw);
  } else if (selected) {
    selected = null;
    withSearchRestore(draw);
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    waitRestartNeeded = false;
    abortWait("hidden");
  } else if (token) {
    waitReplaced = false;
    waitRestartNeeded = true;
    void pollNow();
    if (!waitRunning) scheduleWait(200);
  }
});

window.addEventListener("focus", () => {
  if (!token || document.hidden) return;
  waitReplaced = false;
  void pollNow();
  if (!waitRunning) scheduleWait(200);
});
