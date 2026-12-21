import { WidgetApi } from "matrix-widget-api";
const $ = (s) => document.querySelector(s),
  root = $("main"),
  notice = $("aside");
const params = new URLSearchParams(location.search),
  room = params.get("roomId") || "",
  user = params.get("userId") || "";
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
const store = "session" + JSON.stringify([room, user]);
let token = sessions.getItem(store),
  widget,
  ready = false,
  current,
  selected,
  busy = false,
  last = "";
function el(tag, text, parent = root, cls = "") {
  let e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  parent.append(e);
  return e;
}
function btn(label, fn, p = root, cls = "") {
  let b = el("button", label, p, cls);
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
      }[e.status] ||
      T(
        "Verbindung fehlgeschlagen. Matrix und Netzwerk prüfen.",
        "Connection failed. Check Matrix and network.",
      );
    if (token && [401, 403].includes(e.status)) reset();
  } finally {
    busy = false;
  }
}
async function api(action, data = {}) {
  let r = await fetch("/api/v1/" + action, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (token || ""),
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw { status: r.status };
  return r.json();
}
function reset() {
  token = null;
  sessions.removeItem(store);
  current = null;
  last = "";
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
async function sync(action = "status", extra = {}) {
  const t = current?.table;
  const result = await api(action, {
    id: t?.id,
    revision: t?.revision,
    ...extra,
  });
  const key = JSON.stringify(result);
  if (last !== key) {
    selected = null;
    current = result;
    last = key;
    draw();
  }
}
function draw() {
  root.replaceChildren();
  const { user, room, catalog, table: t } = current;
  el("small", user + " · " + room);
  if (!t) {
    el("h1", T("Spiel auswählen", "Pick a game"));
    el(
      "p",
      T(
        "Noch kein Tisch geöffnet. Wähle ein Spiel und lade den Raum ein.",
        "No active table. Pick a game and invite your room.",
      ),
    );
    const grid = el("section", "");
    for (const {
      id,
      title,
      min,
      max,
      category,
      provider,
      duration,
    } of catalog) {
      const b = btn(
        T(title.de, title.en),
        () => sync("create", { game: id }),
        grid,
      );
      el(
        "small",
        (min === max ? String(min) : min + "–" + max) +
          T(" Personen", " players") +
          " · " +
          (category === "cards"
            ? T("Private Karten", "Private cards")
            : T("Brettspiel", "Board game")) +
          " · " +
          provider +
          (duration ? " · " + duration : ""),
        b,
      );
    }
  } else {
    const i = t.players.indexOf(user),
      s = t.state,
      { max, min, title, renderer } = catalog.find((g) => g.id === t.game);
    el("h1", T(title.de, title.en));
    t.players.forEach((p, j) =>
      el(
        "div",
        j +
          1 +
          ". " +
          p +
          (j === i ? T(" (du)", " (you)") : "") +
          (s?.handSizes ? " · " + s.handSizes[j] : ""),
        root,
        "p" + j,
      ),
    );
    if (!s) {
      el(
        "p",
        t.started
          ? T("Partie läuft.", "Game in progress.")
          : t.players.length + " / " + max,
      );
      if (i < 0 && !t.started && t.players.length < max)
        btn(T("Beitreten", "Join"), () => sync("join"), root, "primary");
      if (i === 0 && t.players.length >= min)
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
      if (i >= 0) {
        const link = new URL("/", location.origin);
        link.searchParams.set("roomId", room);
        btn(T("Raumlink kopieren", "Copy room link"), async () => {
          await navigator.clipboard.writeText(link.href);
          notice.textContent = T("Link kopiert", "Link copied");
        });
      }
    } else {
      const turn = s.currentPlayer === i && s.winner === null;
      el(
        "h3",
        s.winner !== null
          ? s.loser != null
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
        if (turn) {
          el("p", T("Ziehe bei ", "Draw from ") + t.players[s.target]);
          for (
            let cardIndex = 0;
            cardIndex < s.handSizes[s.target];
            cardIndex++
          )
            btn("? " + (cardIndex + 1), () => sync("move", { cardIndex }));
        }
      } else {
        const grid = el(
          "div",
          "",
          root,
          "board " + renderer + " cols-" + s.board[0].length,
        );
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
            const b = btn(
              v == null
                ? ""
                : ch
                  ? { P: "♟", K: "♚", Q: "♛", N: "♞", R: "♜", B: "♝" }[v.type]
                  : "●",
              () => {
                if (ch && !legal) {
                  selected = match(selected, pos) ? null : pos;
                  draw();
                  return;
                }
                if (choices.length > 1) {
                  const menu = el("div", T("Umwandlung ", "Promote "));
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
    btn(
      i > 0 ? T("Verlassen", "Leave") : T("Tisch schließen", "Close table"),
      () => {
        if (
          !s ||
          s.winner !== null ||
          confirm(
            T(
              "Damit endet die Partie für alle. Fortfahren?",
              "End the game for everyone?",
            ),
          )
        )
          return sync(i > 0 ? "leave" : "close");
      },
    );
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
  history.replaceState(null, "", "/");
  login();
  run(async () => enter(await api("redeem", { code })));
} else if (token) run(() => sync());
else login();
setInterval(() => {
  if (token && !document.hidden) run(() => sync());
}, 2500);
