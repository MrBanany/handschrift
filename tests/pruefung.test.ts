import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { loadSet, removeMade, saveMany } from '../src/glyphstore/db';
import type { Variant } from '../src/glyphstore/types';
import { memoryStorage } from '../src/ohne-speicher';
import { MORE } from '../src/scan/derive';
import { parseAnswers } from '../src/sheet/answers';
import { INSIDE } from '../vite.config';

Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() });
const glyph = (src: string, key = 'a'): Variant => ({ src, key, w: 2, h: 2, alpha: new Uint8Array(4).fill(9), baseline: 2, entry: null, exit: null, strokeW: 1 });
const open = indexedDB.open;
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); indexedDB.open = open; });

it('neu erzeugen bei vollem Speicher: die alten erzeugten Zeichen bleiben', async () => {
  await saveMany('Anna', [glyph('1'), glyph(`${MORE}a:0`)]);
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...a) { const r = put.apply(this, a); this.transaction.abort(); return r; });
  await expect(removeMade('Anna', [glyph(`${MORE}a:1`)])).rejects.toThrow('fehlgeschlagen');
  vi.restoreAllMocks();
  expect((await loadSet('Anna')).map((v) => v.src).sort()).toEqual(['1', `${MORE}a:0`]);
  await removeMade('Anna', [glyph(`${MORE}a:1`)]);
  expect((await loadSet('Anna')).map((v) => v.src).sort()).toEqual(['1', `${MORE}a:1`]);
});

it('Arbeitsblätter: nach einer verlorenen Verbindung oder einem gesperrten Speicher geht es wieder', async () => {
  const seen: IDBDatabase[] = [], { add, list } = await import('../src/sheet/ablage'), kept = { at: 1, name: 'Bio', sent: false, fields: [] };
  indexedDB.open = () => { throw new DOMException('zu', 'SecurityError'); };
  await expect(list()).rejects.toThrow('zu');
  indexedDB.open = function (this: IDBFactory, ...a) { const r = open.apply(indexedDB, a); r.addEventListener('success', () => seen.push(r.result)); return r; };
  await add(kept, []);
  seen.forEach((d) => d.close()); // as Safari does in the background, without onclose
  await add({ ...kept, name: 'Chemie' }, []);
  expect((await list()).map((e) => e.kept.name).sort()).toEqual(['Bio', 'Chemie']);
});

it('Einscannen nach einem Neustart: die Buchstaben gehen in die Handschrift, für die es begonnen war', async () => {
  const els = new Map<string, Record<string, unknown>>();
  const fake = (): Record<string, unknown> => new Proxy({ dataset: { auto: '1' }, classList: { toggle() {}, add() {}, remove() {} }, files: [], value: '' } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : k === 'querySelector' ? () => fake() : () => {}) });
  vi.stubGlobal('document', { getElementById: (id: string) => els.get(id) ?? els.set(id, fake()).get(id), addEventListener() {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined }), delete: async () => true });
  vi.stubGlobal('window', globalThis);
  localStorage.setItem('scan-wartet', JSON.stringify({ at: Date.now(), name: 'Oma', via: 'share', open: false, files: [['a.pdf', 'application/pdf']] }));
  (await import('../src/scan/ui')).setupScan({ name: () => 'Ben', load: async () => [], save: async () => {}, refuse: () => null, toast() {} });
  expect(els.get('scanName')!.textContent).toBe('für „Oma“');
  expect(els.has('setName')).toBe(false); // the name field stays with the handwriting in use: the pen writes for that one
});

it('Name und Buchstaben einer Handschrift wechseln in einem Zug, ohne Warten dazwischen', () => {
  const main = readFileSync('src/main.ts', 'utf8'), use = main.slice(main.indexOf('async function useSet('), main.indexOf('function renderSets('));
  expect(use).toMatch(/active = next; raw = got;/);
  expect(use.slice(use.indexOf('active = next')).includes('await')).toBe(false);
  expect(main).not.toMatch(/raw = await loadSet/);
});

it('eine Antwort mit tausenden Leerzeichen hält die Seite nicht auf', () => {
  const t = performance.now();
  expect(parseAnswers(`1| Zelle\n${' '.repeat(20_000)}x\n2| Kern\nENDE`).texts.get(2)).toBe('Kern');
  expect(performance.now() - t).toBeLessThan(1500);
});

it('Geteiltes zählt im Verlauf wie ein Link: fremde Seiten schieben die eigenen Texte nicht hinaus', () => {
  expect(readFileSync('src/main.ts', 'utf8')).toContain('setLong(fromClipboard(got.text), true)');
});

it('jedes Fenster mit Abdunklung lässt sich mit Escape schließen', () => {
  const html = readFileSync('index.html', 'utf8'), close = /const CLOSE[^\n]+/.exec(readFileSync('src/zugang.ts', 'utf8'))![0];
  const own = ['scan', 'tour']; // listen for it themselves
  for (const [, id] of html.matchAll(/<div id="([\w-]+)" class="overlay"/g)) if (!own.includes(id)) expect(close, id).toContain(`${id}: '`);
});

it('Pakete, die fertig in anderen stecken, stehen mit ihrer Lizenz in der Liste', () => {
  for (const [name, file] of INSIDE) expect(readFileSync(file, 'utf8'), name).toMatch(/Copyright \(c\)/);
  expect(readFileSync('node_modules/pdfjs-dist/legacy/build/pdf.mjs', 'utf8')).toContain("version: '3.51.0'"); // newer: fetch its LICENSE anew
  expect(JSON.parse(readFileSync('node_modules/smiles-drawer/package.json', 'utf8')).dependencies).toEqual({ 'chroma-js': '^2.4.2' });
});
