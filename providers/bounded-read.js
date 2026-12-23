const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

async function readBoundedText(res, maxBytes = DEFAULT_MAX_BYTES) {
  if (!res) return null;
  const len = Number(res.headers?.get?.("content-length") || 0);
  if (Number.isFinite(len) && len > maxBytes) {
    await res.body?.cancel?.().catch(() => null);
    return null;
  }
  if (!res.body || typeof res.body.getReader !== "function") {
    const text = await res.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) return null;
    return text;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => null);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

async function readBoundedJson(res, maxBytes = DEFAULT_MAX_BYTES) {
  const text = await readBoundedText(res, maxBytes);
  if (text === null) {
    throw Object.assign(new Error("Response body too large or unreadable"), {
      status: 502,
    });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Invalid JSON response"), { status: 502 });
  }
}

module.exports = { readBoundedText, readBoundedJson };
