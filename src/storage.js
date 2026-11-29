// Preferences must never break the game: private mode, blocked cookies or a full quota make
// localStorage throw, so values fall back to memory and last for the current page session only.
export function createStorage(getBackend = () => globalThis.localStorage) {
  const memory = new Map();
  let backend = null;
  try { backend = getBackend() || null; } catch { backend = null; }
  return {
    get(key) {
      if (memory.has(key)) return memory.get(key);
      try { return backend ? backend.getItem(key) : null; } catch { return null; }
    },
    set(key, value) {
      memory.set(key, String(value));
      if (!backend) return false;
      try { backend.setItem(key, String(value)); return true; } catch { return false; }
    },
    getJson(key, fallback) {
      try { return { ...fallback, ...JSON.parse(this.get(key) ?? 'null') }; } catch { return { ...fallback }; }
    },
  };
}
