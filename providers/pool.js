// Allocate isolated servers behind one catalog. Never route a stored table by array index.
module.exports = function pool(slots) {
  const primary = slots[0];
  const byName = new Map(slots.map((s) => [s.slot, s]));
  function locate(args) {
    if (typeof args?.externalId !== "string")
      throw Object.assign(Error("Table instance is not configured"), {
        status: 503,
      });
    const pos = args.externalId.indexOf(":");
    const name = pos < 0 ? primary.slot : args.externalId.slice(0, pos);
    const slot = byName.get(name);
    if (!slot)
      throw Object.assign(Error("Table instance is not configured"), {
        status: 503,
      });
    return {
      slot,
      args: { ...args, externalId: args.externalId.slice(pos + 1) },
    };
  }
  const provider = {
    ...primary,
    slots,
    frameOrigins: () => slots.flatMap((s) => s.frameOrigins()),
    shutdown() {
      for (const slot of slots) slot.shutdown();
    },
    async health() {
      const all = await Promise.allSettled(slots.map((s) => s.health()));
      return {
        ready: all.some((r) => r.status === "fulfilled" && r.value.ready),
        version: primary.version,
      };
    },
    async createSession(args) {
      let lastError = null;
      for (const slot of slots) {
        try {
          const session = await slot.createSession(args);
          return {
            ...session,
            externalId:
              (slot === primary ? "" : slot.slot + ":") + session.externalId,
          };
        } catch (e) {
          if (e.code !== "occupied") lastError = e;
        }
      }
      if (lastError) throw lastError;
      throw Object.assign(Error("All game instances occupied"), {
        status: 409,
        code: "occupied",
      });
    },
    restoreSession(input) {
      const { slot, args } = locate(input);
      slot.restoreSession(args);
    },
  };
  for (const method of [
    "issueLaunch",
    "renewParticipants",
    "revokeParticipant",
    "closeSession",
    "reconcile",
  ]) {
    provider[method] = async (input) => {
      const { slot, args } = locate(input);
      return slot[method](args);
    };
  }
  return provider;
};
