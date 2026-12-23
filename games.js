const crypto = require("node:crypto");
const registry = require("./providers/registry");
const local = require("./providers/local");

function runtime(providers = local) {
  const games = registry(providers);

  function check(ok, status = 400) {
    if (!ok) throw Object.assign(new Error("Rejected"), { status });
  }

  function hostOf(t) {
    return t.host || t.players[0] || null;
  }

  function leftList(t) {
    return Array.isArray(t.left) ? t.left : [];
  }

  function activeSeats(t) {
    const left = new Set(leftList(t));
    return t.players
      .map((user, index) => ({ user, index }))
      .filter(({ user }) => !left.has(user));
  }

  function isStarted(t) {
    return Boolean(t.state || t.remote?.started);
  }

  function advanceAbandoned(provider, t) {
    if (!t.state || typeof provider.skipTurn !== "function") return;
    const left = new Set(leftList(t));
    let guard = t.players.length * 2;
    while (
      guard-- > 0 &&
      t.state.winner === null &&
      left.has(t.players[t.state.currentPlayer])
    ) {
      if (!provider.skipTurn(t.game, t.state, t.state.currentPlayer)) break;
    }
  }

  function applyLeave(t, u, adapter) {
    const i = t.players.indexOf(u);
    const left = leftList(t);
    check(i >= 0, 403);
    check(!left.includes(u), 409);

    // Lobby (not started yet): remove player cleanly and migrate host if needed.
    if (!isStarted(t)) {
      t.players.splice(i, 1);
      if (t.players.length === 0) return null;
      if (hostOf(t) === u) t.host = t.players[0];
      return t;
    }

    // Remote provider session: remove player, migrate host, keep session alive while >= 1 player remains.
    if (adapter.entry.kind === "remote") {
      t.players.splice(i, 1);
      if (t.players.length === 0) return null;
      if (hostOf(t) === u) t.host = t.players[0];
      return t;
    }

    // Local running or finished game: keep seat indices intact, mark user as left.
    if (!left.includes(u)) left.push(u);
    t.left = left;
    const remaining = activeSeats(t);
    if (remaining.length === 0) return null;
    if (hostOf(t) === u) t.host = remaining[0].user;

    if (t.state.winner === null) {
      if (remaining.length === 1) {
        t.state.winner = remaining[0].index;
        t.state.forfeit = true;
        if ("loser" in t.state) t.state.loser = null;
      } else {
        if (typeof adapter.provider.onLeave === "function") {
          adapter.provider.onLeave(t.game, t.state, i);
        }
        advanceAbandoned(adapter.provider, t);
      }
    }
    return t;
  }

  function act(t, u, b, moderator = false) {
    const i = t?.players.indexOf(u) ?? -1;
    if (b.action === "create") {
      const adapter = games.get(b.game);
      check(!t && adapter, 409);
      return {
        id: crypto.randomUUID(),
        game: b.game,
        kind: adapter.entry.kind,
        provider: adapter.entry.provider,
        players: [u],
        host: u,
        left: [],
        revision: 0,
        state: null,
        remote: null,
        createdAt: Date.now(),
      };
    }
    check(t && t.id === b.id && t.revision === b.revision, 409);
    const adapter = games.get(t.game);
    if (!adapter && b.action === "close") {
      check(hostOf(t) === u || moderator, 403);
      return null;
    }
    if (
      !adapter &&
      b.action === "leave" &&
      (!isStarted(t) || t.kind === "remote")
    ) {
      const idx = t.players.indexOf(u);
      check(idx >= 0, 403);
      t.players.splice(idx, 1);
      if (t.players.length === 0) return null;
      if (hostOf(t) === u) t.host = t.players[0];
      t.revision++;
      return t;
    }
    check(adapter, 503);
    const { provider, entry } = adapter;
    const started = isStarted(t);

    switch (b.action) {
      case "close":
        check(hostOf(t) === u || moderator, 403);
        return null;
      case "leave": {
        const next = applyLeave(t, u, adapter);
        if (!next) return null;
        t = next;
        break;
      }
      case "join": {
        if (started) {
          check(
            entry.kind === "remote" &&
              entry.lateJoin &&
              i < 0 &&
              t.players.length < entry.max,
            409,
          );
        } else {
          check(i < 0 && t.players.length < entry.max, 409);
        }
        t.players.push(u);
        break;
      }
      case "start": {
        check(
          hostOf(t) === u && !started && t.players.length >= entry.min,
          403,
        );
        if (entry.kind === "local") {
          t.state = provider.start(t.game, t.players.length);
        } else {
          check(b.remote && typeof b.remote.externalId === "string", 502);
          t.remote = {
            externalId: b.remote.externalId,
            meta: b.remote.meta || null,
            started: true,
          };
        }
        break;
      }
      case "move": {
        check(entry.kind === "local", 400);
        check(i >= 0 && !leftList(t).includes(u), 403);
        const allowOutOfTurn =
          Boolean(t.state) && b.catchUno === true && entry.renderer === "uno";
        if (b.catchUno === true) {
          check(
            Object.keys(b).every((k) =>
              ["action", "id", "revision", "catchUno"].includes(k),
            ),
            400,
          );
        }
        check(
          Boolean(t.state) &&
            (allowOutOfTurn || t.state.currentPlayer === i) &&
            t.state.winner === null,
          409,
        );
        check(provider.move(t.game, t.state, i, b));
        advanceAbandoned(provider, t);
        break;
      }
      case "rematch": {
        check(entry.kind === "local", 400);
        check(i >= 0 && !leftList(t).includes(u), 403);
        check(started && t.state && t.state.winner !== null, 409);
        const remaining = activeSeats(t).map((s) => s.user);
        check(remaining.length >= entry.min, 409);
        if (remaining.length > 1) remaining.push(remaining.shift());
        t.players = remaining;
        t.left = [];
        if (!remaining.includes(hostOf(t))) t.host = remaining[0];
        t.state = provider.start(t.game, t.players.length);
        break;
      }
      default:
        check(false);
    }
    t.revision++;
    return t;
  }

  function removeDepartedMembers(t, activeMemberSet) {
    if (!t) return null;
    const left = new Set(leftList(t));
    const departed = t.players.filter(
      (u) => !activeMemberSet.has(u) && !left.has(u),
    );
    if (!departed.length) return t;
    const adapter = games.get(t.game);
    if (!adapter) {
      if (!isStarted(t) || t.kind === "remote") {
        t.players = t.players.filter((u) => activeMemberSet.has(u));
        if (t.players.length === 0) return null;
        if (!t.players.includes(hostOf(t))) t.host = t.players[0];
        t.revision++;
      }
      return t;
    }
    let current = t;
    for (const u of departed) {
      current = applyLeave(current, u, adapter);
      if (!current) return null;
    }
    current.revision++;
    return current;
  }

  function summary(t, u) {
    if (!t) return null;
    const left = leftList(t);
    const activePlayers = t.players.filter((p) => !left.includes(p));
    const joined = activePlayers.includes(u);
    const finished = Boolean(t.state && t.state.winner !== null);
    const curUser = t.state ? t.players[t.state.currentPlayer] : null;
    const yourTurn = joined && !finished && curUser === u;
    const vulnUser =
      t.state && Number.isInteger(t.state.unoVulnerable)
        ? t.players[t.state.unoVulnerable]
        : null;
    const isUnoTarget =
      Boolean(vulnUser) && vulnUser !== u && !left.includes(vulnUser);
    const unoAlert = joined && !finished && isUnoTarget;
    return {
      id: t.id,
      game: t.game,
      kind: t.kind || games.get(t.game)?.entry.kind || "local",
      provider: t.provider || games.get(t.game)?.entry.provider || null,
      host: hostOf(t),
      players: t.players,
      activePlayers,
      left,
      started: isStarted(t),
      finished,
      joined,
      yourTurn,
      unoAlert,
      revision: t.revision,
      createdAt: t.createdAt || null,
    };
  }

  function view(t, u, { allowSpectator = false } = {}) {
    if (!t) return null;
    const { state, remote, joins, ...result } = t;
    const left = leftList(t);
    const i = t.players.indexOf(u);
    const active = i >= 0 && !left.includes(u);
    const started = isStarted(t);
    const base = {
      ...result,
      host: hostOf(t),
      left,
      started,
    };
    if (remote?.started) {
      return {
        ...base,
        remote: {
          started: true,
          canLaunch: active,
        },
      };
    }
    if (!state) return base;
    const adapter = games.get(t.game);
    if (!adapter) return { ...base, unavailable: true };
    const { provider } = adapter;
    if (!active) {
      if (allowSpectator && typeof provider.spectatorView === "function") {
        return { ...base, state: provider.spectatorView(t.game, state) };
      }
      return base;
    }
    return { ...base, state: provider.playerView(t.game, state, i) };
  }

  return {
    get catalog() {
      return games.catalog;
    },
    act,
    view,
    summary,
    removeDepartedMembers,
    check,
    registry: games,
  };
}

module.exports = { ...runtime(), runtime };
