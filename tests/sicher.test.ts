import 'fake-indexeddb/auto';
import { forceCloseDatabase } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';
import { deleteSet, exportBackup, importBackup, loadSet, saveMany } from '../src/glyphstore/db';
import type { Variant } from '../src/glyphstore/types';

const store = new Map<string, string>();
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; },
  } });
});
const glyph = (src: string, more: Partial<Variant> = {}): Variant => ({ src, key: 'a', w: 4, h: 3, baseline: 2, entry: null, exit: null, strokeW: 1.5, alpha: new Uint8Array(12), ...more });

describe('Handschrift bleibt erhalten', () => {
  it('speichert weiter, nachdem Safari die Verbindung zur Datenbank beendet hat', async () => {
    const open = indexedDB.open.bind(indexedDB), seen: IDBDatabase[] = [];
    indexedDB.open = (...a) => { const r = open(...a); r.addEventListener('success', () => seen.push(r.result)); return r; };
    await saveMany('Anna', [glyph('1')]);
    for (const d of seen) forceCloseDatabase(d as never);
    await new Promise((ok) => setTimeout(ok, 20));
    await saveMany('Anna', [glyph('2')]);
    expect(await loadSet('Anna')).toHaveLength(2);
  });
  it('ein Strichende knapp neben dem Bild macht das Backup nicht unlesbar', async () => {
    await saveMany('Ben', [glyph('1', { entry: { x: -2, y: 4, dx: 1, dy: 0, w: 1 } })]);
    const file = new File([await exportBackup('Ben')], 'x.json');
    await deleteSet('Ben');
    expect((await importBackup(file)).count).toBe(1);
  });
});

/** public/sw.js against a pretend server; true if the new version took over. */
async function update(server: (url: string) => number) {
  const on: Record<string, (e: { waitUntil: (p: Promise<unknown>) => void }) => void> = {}, kept: string[] = [];
  let took = false;
  const fetch = async (u: string) => { const status = server(u); if (!status) throw new TypeError('offline'); return new Response('<script src="./assets/index-1.js"></script><link href="./icon.png">', { status }); };
  const cache = { put: async (u: string) => void kept.push(u), add: async (u: string) => { if (!(await fetch(u)).ok) throw new TypeError('add'); kept.push(u); } };
  runInNewContext(readFileSync('public/sw.js', 'utf8').replace('__ASSETS__', './assets/index-1.js,./assets/extra-1.js'), {
    self: { addEventListener: (n: string, f: never) => { on[n] = f; }, skipWaiting: () => { took = true; } }, caches: { open: async () => cache }, fetch, location: { origin: 'x' }, URL, setTimeout, Response,
  });
  let done: Promise<unknown> = Promise.resolve();
  on.install({ waitUntil: (p) => { done = p; } });
  await done.catch(() => {});
  return { took, kept };
}
describe('Update', () => {
  it('übernimmt die neue Version, auch wenn eine Nebensache fehlt', async () => {
    expect((await update((u) => (u.includes('icon') || u.includes('extra') ? 404 : 200))).took).toBe(true);
  });
  it.each([['keine Verbindung', () => 0], ['Serverfehler', () => 503], ['Abbruch nach der Seite', (u: string) => (u === './' ? 200 : 0)]])('%s: die alte Version mit ihrem Speicher bleibt', async (_, server) => {
    expect((await update(server)).took).toBe(false);
  });
});
