// Some browsers block Web Storage inside cross-site frames. Keep preferences
// in this document only, without asking for access to third-party storage.
for (const name of ["localStorage", "sessionStorage"]) {
  try {
    window[name].setItem("matrix-activities", "1");
    window[name].removeItem("matrix-activities");
  } catch {
    const values = new Map();
    const storage = {
      get length() {
        return values.size;
      },
      key(i) {
        return [...values.keys()][i] ?? null;
      },
      getItem(key) {
        return values.get(String(key)) ?? null;
      },
      setItem(key, value) {
        values.set(String(key), String(value));
      },
      removeItem(key) {
        values.delete(String(key));
      },
      clear() {
        values.clear();
      },
    };
    Object.defineProperty(window, name, { value: storage, configurable: true });
  }
}
