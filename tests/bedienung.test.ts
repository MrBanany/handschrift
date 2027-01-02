import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Variant } from '../src/glyphstore/types';

const store = new Map<string, string>();
let full = false; // the browser's storage for small things has no room left
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k: string) => store.get(k) ?? null, removeItem: (k: string) => void store.delete(k), key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; },
  setItem: (k: string, v: string) => { if (full) throw new DOMException('voll', 'QuotaExceededError'); store.set(k, v); },
} });
vi.stubGlobal('addEventListener', () => {});
const v = (src: string): Variant => ({ src, key: 'a', w: 2, h: 2, alpha: new Uint8Array([0, 255, 255, 0]), baseline: 2, entry: null, exit: null, strokeW: 1 });
let db: typeof import('../src/glyphstore/db'), say: typeof import('../src/melden');
beforeAll(async () => { db = await import('../src/glyphstore/db'); say = await import('../src/melden'); });
afterEach(() => { full = false; vi.restoreAllMocks(); });

it('eine gelöschte Variante kommt mit „Rückgängig“ an dieselbe Stelle zurück', async () => {
  await db.saveMany('A', [v('1'), v('2'), v('3')]);
  const before = await db.loadSet('A');
  await db.remove('A', '2');
  expect((await db.loadSet('A')).map((x) => x.src)).toEqual(['1', '3']);
  await db.saveMany('A', [before[1]]);
  expect(await db.loadSet('A')).toEqual(before);
});
it('voller localStorage: das Zeichen liegt in der Datenbank, also meldet das Speichern keinen Fehler', async () => {
  full = true;
  await expect(db.saveMany('B', [v('1')])).resolves.toBeUndefined();
  expect(await db.loadSet('B')).toHaveLength(1);
  expect(say.keep('text', 'x')).toBe(false);
});
it('bricht die Datenbank ab, kommt ein Fehler und nichts Halbes bleibt liegen', async () => {
  await db.saveMany('C', [v('1')]);
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, x: Variant) { if (x.src === '3') throw new DOMException('voll', 'QuotaExceededError'); return put.call(this, x); });
  await expect(db.saveMany('C', [v('2'), v('3')])).rejects.toThrow('Speicher voll');
  expect((await db.loadSet('C')).map((x) => x.src)).toEqual(['1']);
});
it('Angefangenes gehört zu einem Namen, geht beim Umbenennen mit und ein alter Zwischenstand ohne Namen bleibt', async () => {
  await db.saveDraft(0, [[1, 1, 1]]); // from before drafts had names
  await db.moveDraft(undefined, 'Anna');
  await db.saveDraft(1, [[2, 2, 2]], 'Oma');
  await db.saveDraft(0, [], 'Leer');
  expect(await db.loadDraft(2)).toEqual([undefined, undefined]);
  expect((await db.draftSets()).sort()).toEqual(['Anna', 'Oma']);
  await db.moveDraft('Anna', 'Oma');
  await db.saveDraft(1, [[3, 3, 3]], 'Anna');
  await db.moveDraft('Anna', 'Oma');
  expect(await db.loadDraft(2, 'Oma')).toEqual([[[1, 1, 1]], [[2, 2, 2], [3, 3, 3]]]);
  await db.saveDraft(0, [[4, 4, 4]], 'Ben');
  await db.clearDraft('Oma');
  expect(await db.draftSets()).toEqual(['Ben']);
});
it('ein Doppeltipp löscht nur eins', () => {
  expect([1000, 1200, 1499, 1501].map((t) => say.tooSoon(t))).toEqual([false, true, true, false]);
});
it('nur Kugelschreiber: keine Farbe heißt mehr Bleistift, und gelöscht wird nie über das Fenster des Browsers', () => {
  expect(readFileSync('index.html', 'utf8')).not.toContain('Bleistift');
  expect(readFileSync('src/main.ts', 'utf8')).not.toMatch(/\bconfirm\(/);
});
