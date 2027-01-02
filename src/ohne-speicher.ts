// First import of main.ts: with cookies blocked every touch of localStorage throws, and the app stayed a dead page.
/** localStorage for as long as the page is open. */
export function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
  };
}
try { void globalThis.localStorage?.length; } catch { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() }); }
