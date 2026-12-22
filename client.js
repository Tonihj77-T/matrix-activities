import { WidgetApi } from "matrix-widget-api";

const $ = (s) => document.querySelector(s),
  root = $("main"),
  notice = $("aside"),
  workspace = $("#workspace"),
  externalStage = $("#external-stage"),
  callPane = $("#call-pane"),
  layoutControls = $("#layout-controls");

const params = new URLSearchParams(location.search),
  room = params.get("roomId") || "",
  user = params.get("userId") || "",
  requestedCallUrl = params.get("callUrl") || "",
  callModeParam =
    params.get("mode") === "call" || location.pathname === "/call";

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
  prefs.setItem("lang", de ? "en" : "de");
  if (prefs.memory || params.has("lang")) {
    const url = new URL(location.href);
    url.searchParams.set("lang", de ? "en" : "de");
    location.replace(url);
  } else location.reload();
};

const savedLayout = prefs.getItem("callLayout");
const store = "session" + JSON.stringify([room, user]);
let token = sessions.getItem(store),
  widget,
  ready = false,
  current,
  selected,
  busy = false,
  polling = false,
  syncSeq = 0,
  last = "",
  activeTableId = null,
  inLobby = false,
  categoryFilter = "all",
  catalogSearch = "",
  mountedExternal = { tableId: null, url: null, embeddable: false },
  pendingExternalTableId = null,
  externalReqId = 0,
  mountedCallUrl = null,
  callVisible = callModeParam || Boolean(requestedCallUrl),
  callLayout = VALID_LAYOUTS.has(savedLayout) ? savedLayout : "split";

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
  if (busy) return;
  busy = true;
  notice.textContent = "";
  try {
    await fn();
  } catch (e) {
    notice.textContent =
      (e.code === "occupied" &&
        T(
          "Dieser Spielserver wird gerade in einem anderen Raum genutzt. Bitte später erneut versuchen.",
          "This game server is currently busy in another room. Try again later.",
        )) ||
      {
        401: T(
          "Anmeldung abgelaufen oder ungültig.",
          "Expired or invalid sign-in.",
        ),
        403: T(
          "Zugriff verweigert. Mitgliedschaft und Bot prüfen.",
          "Access denied. Check membership and bot.",
        ),
        409: T(
          "Noch nicht bestätigt oder Tisch geändert. Erneut versuchen.",
          "Pending confirmation or table changed. Retry.",
        ),
        412: T(
          "Verschlüsselter Raum. Bitte im Widget anmelden.",
          "Encrypted room. Sign in via widget.",
        ),
        429: T(
          "Zu viele Anfragen. Kurz warten.",
          "Too many requests. Please wait.",
        ),
        400: T("Ungültiger Zug.", "Invalid move."),
        502: T(
          "Externer Spiele-Provider nicht erreichbar.",
          "External game provider unreachable.",
        ),
      }[e.status] ||
      T(
        "Verbindung fehlgeschlagen. Matrix und Netzwerk prüfen.",
        "Connection failed. Check Matrix and network.",
      );
    if (token && (e.status === 401 || (e.status === 403 && e.auth))) reset();
  } finally {
    busy = false;
  }
}

async function api(action, data = {}) {
  const r = await fetch("/api/v1/" + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (token || ""),
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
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
  mountedExternal = { tableId: null, url: null, embeddable: false };
  externalStage.replaceChildren();
  externalStage.hidden = true;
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
    }
  } else {
    document.body.classList.remove("has-call");
    workspace.className = "workspace";
    callPane.hidden = true;
  }
}

async function ensureExternalStage(t) {
  if (!t?.remote?.started || !t.remote.canLaunch) {
    clearExternalStage();
    return;
  }
  if (mountedExternal.tableId === t.id && mountedExternal.url) {
    externalStage.hidden = false;
    return;
  }
  if (pendingExternalTableId === t.id) return;
  const reqId = ++externalReqId;
  pendingExternalTableId = t.id;
  try {
    const launch = await api("launch", { id: t.id });
    if (reqId !== externalReqId || inLobby || activeTableId !== t.id) return;
    const parsedUrl = new URL(launch.url);
    if (parsedUrl.protocol !== "https:") throw Error("Invalid launch URL");

    mountedExternal = {
      tableId: t.id,
      url: parsedUrl.href,
      embeddable: Boolean(launch.embeddable),
    };
    pendingExternalTableId = null;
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
    openLink.href = parsedUrl.href;
    openLink.target = "_blank";
    openLink.rel = "noopener";
    if (launch.expiresAt) {
      // A one-use launch URL may already have been consumed by the iframe.
      openLink.removeAttribute("href");
      openLink.remove();
      btn(
        T("In neuem Tab öffnen", "Open in new tab"),
        async () => {
          const tab = window.open("about:blank", "_blank");
          if (!tab) throw Error("Popup blocked");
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
          } catch (e) {
            tab.close();
            throw e;
          }
        },
        actions,
        "compact primary",
      );
    }
    if (launch.embeddable) {
      const iframe = document.createElement("iframe");
      iframe.className = "activity-frame";
      iframe.src = parsedUrl.href;
      iframe.sandbox =
        "allow-scripts allow-same-origin allow-forms allow-popups";
      iframe.referrerPolicy = "no-referrer";
      iframe.title = "Activity";
      const fsBtn = el(
        "button",
        T("Vollbild", "Fullscreen"),
        actions,
        "compact",
      );
      fsBtn.type = "button";
      fsBtn.onclick = () => iframe.requestFullscreen?.().catch(() => null);
      externalStage.append(iframe);
    } else {
      el(
        "p",
        T(
          "Dieser Provider öffnet sich in einem eigenen Browser-Tab. Dein Anruf bleibt hier aktiv.",
          "This provider opens in its own browser tab. Your call stays active here.",
        ),
        externalStage,
      );
    }
  } catch {
    if (reqId !== externalReqId) return;
    clearExternalStage();
    notice.textContent = T(
      "Start-Link konnte nicht abgerufen werden.",
      "Could not fetch activity launch link.",
    );
  }
}

function reset() {
  token = null;
  sessions.removeItem(store);
  current = null;
  activeTableId = null;
  inLobby = false;
  last = "";
  clearExternalStage();
  updateCallPane();
  login();
}

async function enter(data) {
  token = data.token;
  sessions.setItem(store, token);
  await sync();
}

function login() {
  root.replaceChildren();
  el("h1", T("Gemeinsam spielen", "Play together"));
  el(
    "p",
    T(
      "Dein Anruf läuft in Matrix weiter. Für den Spieltisch muss der Bot im Raum sein.",
      "Your call stays in Matrix. The bot must be in the room.",
    ),
  );
  if (widget) {
    const w = btn(
      T("Mit Matrix anmelden", "Sign in with Matrix"),
      async () => {
        const { access_token } = await widget.requestOpenIDConnectToken();
        await enter(await api("openid", { room, user, access_token }));
      },
      root,
      "primary",
    );
    w.disabled = !ready;
    if (!ready)
      widget.once("ready", () => {
        ready = true;
        w.disabled = false;
      });
    const a = el("a", T("Browser öffnen", "Open browser"));
    a.href = "/?roomId=" + encodeURIComponent(room);
    a.target = "_blank";
    a.rel = "noopener";
  }
  function field(name, value) {
    const label = el("label", name),
      input = el("input", "", label);
    input.value = value;
    return input;
  }
  const r = field(T("Raum-ID", "Room ID"), room),
    u = field(T("Matrix-Benutzer-ID", "Matrix user ID"), user);
  btn(
    T("Bestätigungscode anfordern", "Request confirmation code"),
    async () => {
      const { command, proof } = await api("challenge", {
        room: r.value.trim(),
        user: u.value.trim(),
      });
      root.replaceChildren();
      el("h1", T("Im Raum bestätigen", "Confirm in room"));
      el(
        "p",
        T(
          "Sende diesen Befehl innerhalb von zwei Minuten in den angegebenen Raum. Bestätige nur eigene Anfragen.",
          "Send this command in the room within two minutes. Only confirm your own requests.",
        ),
      );
      el("p", r.value);
      el("code", command);
      el("p", "");
      btn(
        T("Gesendet, anmelden", "Sent, sign in"),
        async () => enter(await api("confirm", { proof })),
        root,
        "primary",
      );
      btn(T("Zurück", "Back"), login);
    },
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
  const payload = {
    id: extra.id ?? (targetLobby ? undefined : activeTableId || t?.id),
    revision: extra.revision ?? t?.revision,
    ...(targetLobby && action === "status" ? { lobby: true } : {}),
    ...extra,
  };
  const result = await api(action, payload);
  // Discard stale background poll response if a newer user action already ran.
  if (background && seq !== syncSeq) return;

  if (action === "create" || action === "join") {
    inLobby = false;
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
    } else if (extra.id) {
      inLobby = false;
      activeTableId = result.table.id;
    } else if (!inLobby) {
      activeTableId = result.table.id;
    }
  } else if (result.table && !inLobby) {
    activeTableId = result.table.id;
  }

  const key = JSON.stringify({ result, inLobby, categoryFilter });
  if (last !== key) {
    selected = null;
    current = result;
    last = key;
    updateCallPane();
    draw();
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

function draw() {
  root.replaceChildren();
  const { user, room, catalog, tables = [], table: t, rtc } = current;
  const rtcUsers = new Set(rtc?.participants || []);
  el("small", user + " · " + room);

  if (rtc?.active) {
    const bar = el("div", "", root, "rtc-bar");
    el(
      "strong",
      T("MatrixRTC-Call aktiv", "MatrixRTC call active") +
        " (" +
        rtc.callCount +
        ")",
      bar,
    );
    const names = el("span", "", bar, "rtc-names");
    for (const p of rtc.participants.slice(0, 8)) {
      el(
        "span",
        p === user ? T("du", "you") : p.split(":")[0].slice(1),
        names,
        "badge live",
      );
    }
    if (rtc.participants.length > 8) {
      el("span", "+" + (rtc.participants.length - 8), names, "badge");
    }
  }

  const meta = t ? catalog.find((g) => g.id === t.game) : null;

  if (!t || inLobby || !meta) {
    clearExternalStage();
    el("h1", T("Spiel auswählen", "Pick a game"));

    if (tables.length > 0) {
      el(
        "h2",
        T("Aktive Tische im Raum", "Active tables in this room") +
          " (" +
          tables.length +
          ")",
      );
      const list = el("div", "", root, "tables-list");
      for (const item of tables) {
        const itemMeta = catalog.find((g) => g.id === item.game);
        const card = el(
          "div",
          "",
          list,
          "table-card" + (item.joined ? " joined" : ""),
        );
        const info = el("div", "", card);
        const titleEl = el(
          "strong",
          itemMeta ? T(itemMeta.title.de, itemMeta.title.en) : item.game,
          info,
        );
        el(
          "span",
          item.finished
            ? T("Beendet", "Finished")
            : item.started
              ? T("Läuft", "Live")
              : T("Offen", "Open"),
          titleEl,
          "badge" + (item.started && !item.finished ? " live" : ""),
        );
        el(
          "small",
          item.activePlayers.length +
            (itemMeta ? " / " + itemMeta.max : "") +
            T(" aktiv", " active") +
            " · Host: " +
            item.host,
          info,
        );
        const actions = el("div", "", card, "btn-group");
        btn(
          item.joined ? T("Öffnen", "Open") : T("Ansehen", "View"),
          () => sync("status", { id: item.id }),
          actions,
          item.joined ? "primary compact" : "compact",
        );
        if (
          !item.joined &&
          (!item.started ||
            (itemMeta?.kind === "remote" && itemMeta?.lateJoin)) &&
          (!itemMeta || item.players.length < itemMeta.max)
        ) {
          btn(
            T("Beitreten", "Join"),
            () =>
              sync("join", {
                id: item.id,
                revision: item.revision,
              }),
            actions,
            "primary compact",
          );
        }
      }
    }

    el("h2", T("Neues Spiel starten", "Start a new activity"));
    const cats = ["all", ...new Set(catalog.map((g) => g.category))];
    if (cats.length > 2) {
      const bar = el("div", "", root, "filters");
      for (const c of cats) {
        const fb = el(
          "button",
          categoryLabel(c),
          bar,
          "compact" + (categoryFilter === c ? " active" : ""),
        );
        fb.type = "button";
        fb.onclick = () => {
          categoryFilter = c;
          last = "";
          draw();
        };
      }
    }

    const search = el("input");
    search.type = "search";
    search.placeholder = T(
      "Spiel oder Anbieter suchen",
      "Search games or providers",
    );
    search.setAttribute("aria-label", search.placeholder);
    search.value = catalogSearch;
    const grid = el("section", "", root, "catalog");
    for (const g of catalog) {
      if (categoryFilter !== "all" && g.category !== categoryFilter) continue;
      const b = btn(
        T(g.title.de, g.title.en),
        () => sync("create", { game: g.id }),
        grid,
      );
      b.dataset.search = [g.id, g.title.de, g.title.en, g.provider]
        .join(" ")
        .toLowerCase();
      el(
        "small",
        (g.min === g.max ? String(g.min) : g.min + "–" + g.max) +
          T(" Personen", " players") +
          " · " +
          categoryLabel(g.category) +
          " · " +
          g.provider +
          (g.duration ? " · " + g.duration : ""),
        b,
      );
    }
    const empty = el(
      "p",
      T("Keine Treffer in dieser Kategorie.", "No matches in this category."),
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
    const i = t.players.indexOf(user),
      activeSeat = i >= 0 && !leftSet.has(user),
      s = t.state,
      { max, min, title, renderer, kind, lateJoin } = meta,
      isHost = (t.host || t.players[0]) === user;

    const topRow = el("div", "", root, "row");
    el("h1", T(title.de, title.en), topRow);
    btn(
      T("Zur Lobby", "Back to lobby") +
        (tables.length > 1 ? " (" + tables.length + ")" : ""),
      () => sync("status", { lobby: true }),
      topRow,
      "compact",
    );

    t.players.forEach((p, j) => {
      const hasLeft = leftSet.has(p);
      const line = el(
        "div",
        j + 1 + ". " + p + (j === i ? T(" (du)", " (you)") : ""),
        root,
        "p" + (j % 4),
      );
      if (p === (t.host || t.players[0])) el("span", "Host", line, "badge");
      if (hasLeft) el("span", T("verlassen", "left"), line, "badge left");
      if (s?.handSizes && s.handSizes[j] !== undefined)
        el("span", String(s.handSizes[j]), line, "badge");
    });

    if (kind === "remote" && t.remote?.started) {
      if (activeSeat) {
        ensureExternalStage(t);
      } else {
        clearExternalStage();
        el("p", T("Externe Partie läuft.", "External activity is live."));
        if (lateJoin && t.players.length < max) {
          btn(T("Beitreten", "Join"), () => sync("join"), root, "primary");
        }
      }
    } else if (!s) {
      clearExternalStage();
      el(
        "p",
        t.started
          ? T("Partie läuft.", "Game in progress.")
          : t.players.length + " / " + max,
      );
      if (i < 0 && !t.started && t.players.length < max)
        btn(T("Beitreten", "Join"), () => sync("join"), root, "primary");
      if (isHost && !t.started && t.players.length >= min)
        btn(T("Starten", "Start"), () => sync("start"), root, "primary");
      if (current.canAnnounce)
        btn(T("Im Raum ankündigen", "Announce in room"), async () => {
          if (
            !confirm(
              T(
                "Der Bot veröffentlicht Spielname und Raumlink im Matrix-Raum. Senden?",
                "The bot will post the game title and room link in this Matrix room. Send?",
              ),
            )
          )
            return;
          try {
            await api("announce", { id: t.id, revision: t.revision });
            await sync();
            notice.textContent = T(
              "Ankündigung gesendet.",
              "Announcement sent.",
            );
          } catch (e) {
            if (e.status === 412)
              notice.textContent = T(
                "Keine Ankündigungen in verschlüsselten Räumen.",
                "Announcements are disabled in encrypted rooms.",
              );
            else if (e.status === 422)
              notice.textContent = T(
                "Du und der Bot brauchen Schreibrechte.",
                "You and the bot need permission to send messages.",
              );
            else throw e;
          }
        });
      if (activeSeat) {
        const link = new URL("/", location.origin);
        link.searchParams.set("roomId", room);
        btn(T("Raumlink kopieren", "Copy room link"), async () => {
          await navigator.clipboard.writeText(link.href);
          notice.textContent = T("Link kopiert", "Link copied");
        });
      }
    } else {
      clearExternalStage();
      const turn = activeSeat && s.currentPlayer === i && s.winner === null;
      el(
        "h3",
        s.winner !== null
          ? s.forfeit
            ? T("Gewonnen durch Aufgabe: ", "Won by forfeit: ") +
              t.players[s.winner]
            : s.loser != null
              ? T("Joker bei ", "Joker held by ") + t.players[s.loser]
              : s.winner === -1
                ? T("Unentschieden", "Draw")
                : T("Gewonnen hat ", "Winner ") + t.players[s.winner]
          : turn
            ? T("Du bist dran", "Your turn")
            : T("Am Zug – ", "Turn – ") + t.players[s.currentPlayer],
      );
      if (renderer === "shedding") {
        const suits = { clubs: "♣", spades: "♠", hearts: "♥", diamonds: "♦" };
        const face = (c) =>
          (({ 1: "A", 11: "J", 12: "Q", 13: "K" })[c.rank] || c.rank) +
          suits[c.suit];
        el(
          "p",
          T(
            "Lege dieselbe Farbe oder denselben Wert. Mit einer Acht wählst du die Farbe. Die letzte Karte wird automatisch angesagt.",
            "Match suit or rank. Eights change the suit. Last card is called automatically.",
          ),
        );
        el(
          "h3",
          T("Ablage ", "Top ") +
            face(s.discardTop) +
            " · " +
            T("Farbe ", "Suit ") +
            (suits[s.currentSuit] || "?") +
            " · " +
            T("Stapel ", "Stock ") +
            s.stockCount,
        );
        const hand = el("div", ""),
          pick = el("div", "");
        function choose(list, cardId) {
          pick.replaceChildren();
          el("p", T("Farbe wählen", "Choose suit"), pick);
          for (const suit of list)
            btn(suits[suit], () => sync("move", { cardId, suit }), pick);
        }
        for (const c of s.hand) {
          const opt = s.legalActions.playOptions.find((m) => m.cardId === c.id);
          const b = btn(
            face(c),
            () =>
              opt.calledSuits.length
                ? choose(opt.calledSuits, c.id)
                : sync("move", { cardId: c.id }),
            hand,
            "card " + c.suit,
          );
          b.disabled = !turn || !opt;
        }
        if (turn && s.legalActions.initialSuitChoices.length)
          choose(s.legalActions.initialSuitChoices);
        if (turn && s.legalActions.canDraw)
          btn(T("Ziehen", "Draw card"), () => sync("move", { draw: true }));
      } else if (renderer === "pairs") {
        el(
          "p",
          T(
            "Gleiche Werte bilden Paare und verschwinden. Wer zuletzt den Joker hält, verliert.",
            "Matching ranks disappear. The last player holding the Joker loses.",
          ),
        );
        for (const c of s.hand)
          el(
            "span",
            c.rank + ({ s: "♠", h: "♥", d: "♦", c: "♣" }[c.suit] || ""),
            root,
            "card " + (["h", "d"].includes(c.suit) ? "red" : ""),
          );
        if (turn && s.target >= 0) {
          el("p", T("Ziehe bei ", "Draw from ") + t.players[s.target]);
          for (
            let cardIndex = 0;
            cardIndex < s.handSizes[s.target];
            cardIndex++
          )
            btn("? " + (cardIndex + 1), () => sync("move", { cardIndex }));
        }
      } else {
        const cols = s.board[0].length;
        const grid = el("div", "", root, "board " + renderer + " cols-" + cols);
        grid.style.setProperty("--cols", String(cols));
        const match = (a, b) => a && b && a.row === b.row && a.col === b.col;
        s.board.forEach((line, row) =>
          line.forEach((v, col) => {
            const pos = { row, col },
              ch = renderer === "chess" || renderer === "draughts",
              drop = renderer === "drop",
              side = ch ? v?.side : v;
            const choices = s.legalMoves.filter((m) =>
              ch
                ? match(m.from, selected) && match(m.to, pos)
                : drop
                  ? m === col
                  : match(m, pos),
            );
            const legal = choices.length > 0;
            const pieceSymbol =
              v == null
                ? ""
                : renderer === "draughts"
                  ? (meta.pieces?.[v.type] ?? (v.type === "K" ? "♛" : "●"))
                  : ch
                    ? { P: "♟", K: "♚", Q: "♛", N: "♞", R: "♜", B: "♝" }[v.type]
                    : "●";
            const b = btn(
              pieceSymbol,
              () => {
                if (ch && !legal) {
                  selected = match(selected, pos) ? null : pos;
                  draw();
                  return;
                }
                if (choices.length > 1) {
                  root
                    .querySelectorAll(".promote-menu")
                    .forEach((n) => n.remove());
                  const menu = el(
                    "div",
                    T("Umwandlung ", "Promote "),
                    root,
                    "promote-menu",
                  );
                  for (const m of choices)
                    btn(
                      m.promotion,
                      () =>
                        sync("move", {
                          ...pos,
                          from: selected,
                          promote: m.promotion,
                        }),
                      menu,
                    );
                  return;
                }
                return sync("move", { ...pos, from: selected });
              },
              grid,
              "p" +
                side +
                ((row + col) % 2 ? " dark" : "") +
                (legal ? " legal" : "") +
                (match(pos, selected) ? " selected" : ""),
            );
            b.disabled = !turn || (!legal && !(ch && side === i));
            b.ariaLabel =
              String.fromCharCode(97 + col) +
              (s.board.length - row) +
              " " +
              b.textContent;
          }),
        );
        if (s.scores) el("p", s.scores[0] + " – " + s.scores[1]);
      }
    }

    const ctrlRow = el("p", "", root, "row");
    const isLive = Boolean((s && s.winner === null) || t.remote?.started);
    if (activeSeat) {
      btn(
        T("Verlassen", "Leave"),
        () => {
          const activeCount = t.players.filter((p) => !leftSet.has(p)).length;
          const isTwoPlayerLive =
            kind === "local" && s && s.winner === null && activeCount === 2;
          const msg = isTwoPlayerLive
            ? T(
                "Wenn du verlässt, gewinnt die Gegenseite durch Aufgabe. Fortfahren?",
                "Leaving forfeits the match to your opponent. Continue?",
              )
            : T(
                "Tisch verlassen? Andere Teilnehmer können weiterspielen.",
                "Leave this table? Other participants can continue playing.",
              );
          if (!isLive || confirm(msg)) return sync("leave");
        },
        ctrlRow,
      );
    }
    if (isHost) {
      btn(
        T("Tisch schließen", "Close table"),
        () => {
          if (
            !isLive ||
            confirm(
              T(
                "Tisch für alle schließen? Laufende Partie wird beendet.",
                "Close table for everyone? The active game will end.",
              ),
            )
          )
            return sync("close");
        },
        ctrlRow,
      );
    }
  }

  const footer = el("p", "", root, "row");
  if (widget)
    btn(
      T("Im Browser fortsetzen", "Continue in browser"),
      async () => {
        const { code } = await api("handoff");
        const a = el("a", T("Jetzt öffnen (60 s)", "Open now (60 s)"), footer);
        a.href = "/#" + code;
        a.target = "_blank";
        a.rel = "noopener";
      },
      footer,
    );
  btn(
    T("Abmelden", "Sign out"),
    async () => {
      await api("logout");
      reset();
    },
    footer,
  );
}

if (window.parent !== window && params.get("widgetId")) {
  document.body.classList.add("widget-mode");
  const host = new URL(
    location.ancestorOrigins?.[0] ||
      document.referrer ||
      params.get("parentUrl") ||
      location.origin,
  );
  const parentOrigin =
    host.protocol === "vector:" && host.host === "vector"
      ? "vector://vector"
      : host.origin;
  widget = new WidgetApi(params.get("widgetId"), parentOrigin);
  widget.start();
}

if (location.hash) {
  const code = location.hash.slice(1);
  history.replaceState(null, "", location.pathname + location.search);
  login();
  run(async () => enter(await api("redeem", { code })));
} else if (token) run(() => sync());
else login();

setInterval(async () => {
  if (!token || document.hidden || busy || polling) return;
  polling = true;
  try {
    await sync("status", {}, { background: true });
  } catch (e) {
    if (token && (e.status === 401 || (e.status === 403 && e.auth))) reset();
  } finally {
    polling = false;
  }
}, 2500);
