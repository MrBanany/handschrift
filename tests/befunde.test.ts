import 'fake-indexeddb/auto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDraft, saveDraft } from '../src/glyphstore/db';
import type { Variant } from '../src/glyphstore/types';
import { isScanAnswer } from '../src/handover';
import { memoryStorage } from '../src/ohne-speicher';
import { clean } from '../src/renderer/clean';
import { fromClipboard } from '../src/renderer/paste';
import { add, BYTES, list, update, type Rest } from '../src/sheet/ablage';
import { packPictures } from '../src/sheet/picture';
import { quickBoxes, MM } from '../src/template/layout';
import { cpu } from './cpu';

const glyph: Variant = { src: 'scan:1', key: 'a', w: 2, h: 2, alpha: new Uint8Array(4).fill(9), baseline: 2, entry: null, exit: null, strokeW: 1 };
vi.mock('../src/scan/run', () => ({ readNotes: async () => ({ found: [{ v: glyph, sure: true, word: 'am' }], notes: [] }) }));
vi.mock('../src/sheet/load', async (real) => ({ ...await real<object>(), loadSheet: async () => [{ w: 210, h: 297, picture: new Blob(), url: '', spots: [], rules: [], words: [], busy: () => false, from: { file: 0, page: 0 } }] }));
vi.mock('../src/scan/bilder', () => ({ pageImages: async (files: File[]) => files }));

type El = Record<string, any>;
/** A page where every element exists and takes everything: enough to press the buttons of a screen. */
function page() {
  const els = new Map<string, El>();
  const fake = (): El => new Proxy({ dataset: {}, style: { setProperty() {} }, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, files: [], value: '', hidden: true, children: [], childElementCount: 0 } as El, {
    get: (t, k: string) => (k in t ? t[k] : k === 'getContext' ? () => ctx : /^(?:querySelector|closest|cloneNode|parentElement|firstElementChild)$/.test(k) ? (k.startsWith('p') || k.startsWith('f') ? fake() : () => fake()) : /^(?:querySelectorAll|getClientRects)$/.test(k) ? () => [] : typeof k === 'string' && /^aria|^on|^(?:then|nodeType)$/.test(k) ? undefined : () => {}),
  });
  const ctx: El = new Proxy({} as El, { get: (t, k: string) => (k in t ? t[k] : k === 'getImageData' ? () => ({ data: [] }) : () => {}) });
  const $ = (id: string) => els.get(id) ?? els.set(id, fake()).get(id)!;
  vi.stubGlobal('document', { getElementById: $, createElement: fake, createElementNS: fake, addEventListener() {}, querySelectorAll: () => [], body: { children: [] }, activeElement: null });
  vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('devicePixelRatio', 1); vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('requestAnimationFrame', () => 0); vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close() {} }));
  vi.stubGlobal('ImageData', class { data = new Uint8ClampedArray(16); });
  return $;
}
/** Caches as the browser keeps them: name -> path -> what is stored. */
function cacheStore() {
  const all = new Map<string, Map<string, Response>>();
  vi.stubGlobal('caches', {
    keys: async () => [...all.keys()], delete: async (n: string) => all.delete(n),
    open: async (n: string) => { const c = all.get(n) ?? new Map<string, Response>(); all.set(n, c); return { put: async (u: string, r: Response) => void c.set(u, r), match: async (u: string) => c.get(u)?.clone() }; },
  });
  return all;
}
const soon = (ok: () => unknown) => vi.waitFor(() => { if (!ok()) throw new Error('noch nicht'); }, { timeout: 5000 });

beforeEach(() => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// ---------- Blatt ----------
it('sehr viele Felder: das Bild für die KI bleibt so klein, dass ein iPad es ausgibt, und ist ganz beschrieben', async () => {
  const made: ReturnType<typeof createCanvas>[] = [], sizes: [number, number][] = [];
  vi.stubGlobal('document', { createElement: () => { const c = createCanvas(1, 1); made.push(c); return Object.assign(c, { toBlob: (ok: (b: Blob) => void) => { sizes.push([c.width, c.height]); ok(new Blob([new Uint8Array(c.toBuffer('image/jpeg'))])); } }); } });
  vi.stubGlobal('createImageBitmap', async () => Object.assign(createCanvas(1600, 2263), { close() {} }));
  const ask = (n: number) => `FELDER\n${Array.from({ length: n }, (_, i) => `${i}: Blattseite 1, 1 Zeile, höchstens ${i} Wörter`).join('\n')}`;
  const [big] = await packPictures([new Blob()], ask(300)), [small] = await packPictures([new Blob()], ask(5));
  expect(sizes[0][0] * sizes[0][1]).toBeLessThanOrEqual(16.7e6);
  expect(sizes[1]).toEqual([1300 + 1600, 2263]); // as before
  expect(small.name).toBe('Arbeitsblatt für die KI.jpg');
  const img = await loadImage(Buffer.from(await big.arrayBuffer())), c = createCanvas(img.width, img.height), x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  const rows = x.getImageData(0, Math.round(img.height * 0.95), Math.round(img.width * 0.3), Math.round(img.height * 0.04)).data;
  expect(rows.some((v, i) => i % 4 === 0 && v < 90)).toBe(true); // the last lines of the prompt are in the picture
});

describe('Zuletzt', () => {
  const sheet = (name: string, at: number, text = 'a'): Rest => ({ name, at, sent: false, fields: [{ nr: 1, text }] });
  const pdf = () => new File(['x'], 'a.pdf'), names = async () => (await list()).map((e) => e.kept.name).sort();
  const clear = () => new Promise<void>((ok) => { const r = indexedDB.open('handschrift-blaetter'); r.onsuccess = () => { const t = r.result.transaction(['liste', 'dateien'], 'readwrite'); t.objectStore('liste').clear(); t.objectStore('dateien').clear(); t.oncomplete = () => { r.result.close(); ok(); }; }; });
  beforeEach(async () => { await list(); await clear(); });

  it('ein Blatt über 100 MB leert die Liste nicht, weder wenn es kommt noch wenn danach ein kleines kommt', async () => {
    await add(sheet('Bio', 1), [pdf()]); await add(sheet('Mathe', 2), [pdf()]);
    const huge = new File([], 'scan.pdf');
    vi.spyOn(huge, 'arrayBuffer').mockResolvedValue({ byteLength: BYTES + 1 } as ArrayBuffer);
    const id = await add(sheet('riesig', 3), [huge]);
    expect(await names()).toEqual(['Bio', 'Mathe', 'riesig']);
    await update(id, { size: BYTES + 1 });
    await add(sheet('Kunst', 4), [pdf()]);
    expect(await names()).toEqual(['Bio', 'Kunst', 'Mathe', 'riesig']);
  });

  it('passt ein Blatt auch mit weniger alten nicht hinein, sind die alten alle noch da', async () => {
    await add(sheet('Bio', 1), [pdf()]); await add(sheet('Mathe', 2), [pdf()]);
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('voll', 'QuotaExceededError'); });
    await expect(add(sheet('neu', 3), [pdf()])).rejects.toThrow('Speicher auf diesem Gerät ist voll');
    vi.restoreAllMocks();
    expect(await names()).toEqual(['Bio', 'Mathe']);
  });

  it('das Blatt aus der alten Fassung kommt in die Liste, seine Datei bleibt nicht im Zwischenspeicher liegen', async () => {
    page();
    const all = cacheStore();
    await (await caches.open('blatt-wartet')).put('./blatt-wartet', new Response('alt'));
    localStorage.setItem('blatt-wartet', JSON.stringify({ ...sheet('Alt.pdf', Date.now()), type: 'application/pdf', step: 1 }));
    void (await import('../src/sheet/ui')).openSheet({ toast() {}, pen: () => ({}) as never, name: () => '' });
    await soon(() => JSON.parse(localStorage.getItem('blatt-wartet')!).tries); // open again
    expect(all.has('blatt-wartet')).toBe(false);
    expect(await names()).toEqual(['Alt.pdf']);
  });
});

// ---------- Einscannen ----------
const ANSWER = `HANDSCHRIFT 1\nSEITE 1\n${Array.from({ length: 6 }, (_, i) => `${i + 1}| Das ist eine Zeile`).join('\n')}\nENDE`;
describe('Einscannen', () => {
  async function scan(kept?: object) {
    const $ = page(), saved: string[] = [], use = { name: 'Anna' };
    cacheStore();
    vi.stubGlobal('navigator', { maxTouchPoints: 0, clipboard: { writeText: async () => {} } });
    if (kept) { localStorage.setItem('scan-wartet', JSON.stringify(kept)); await (await caches.open('scan-wartet')).put('./scan-wartet/0', new Response('x')); }
    const ui = (await import('../src/scan/ui')).setupScan({ name: () => use.name, load: async () => [], save: async (n) => void saved.push(n), refuse: () => null, toast() {} });
    return { $, saved, use, ui };
  }
  const waiting = { at: Date.now(), name: 'Anna', via: 'share', open: false, files: [['a.png', 'image/png']] };

  it('für Anna an die KI geschickt, dann Ben gewählt: die Buchstaben gehen zu Anna, das nächste Mal zu Ben', async () => {
    const { $, saved, use, ui } = await scan(), pages = { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })], value: '' } };
    $('scanPages').onchange(pages);
    $('scanPrompt').onclick();
    await soon(() => $('scanSent').textContent === 'Prompt kopiert');
    use.name = 'Ben';
    expect(await ui.answer(ANSWER)).toBe(true);
    await soon(() => $('scanResult').hidden === false);
    expect($('scanName').textContent).toBe('für „Anna“');
    await $('scanSave').onclick();
    expect(saved).toEqual(['Anna']);
    expect($('scanName').textContent).toBe('für „Ben“');
  });

  it('nach einem Neustart auch, und unter dem neuen Namen, wenn sie umbenannt wurde', async () => {
    const { $, saved, use, ui } = await scan(waiting);
    use.name = 'Ben';
    ui.renamed('Anna', 'Anna B.');
    expect(await ui.answer(ANSWER)).toBe(true);
    await soon(() => $('scanResult').hidden === false);
    await $('scanSave').onclick();
    expect(saved).toEqual(['Anna B.']);
  });

  it('geteilte Antwort ohne wartende Seiten: nicht fürs Einscannen', async () => { expect(await (await scan()).ui.answer(ANSWER)).toBe(false); });

  it('erkennt die Abschrift, und Antworten fürs Arbeitsblatt nicht', () => {
    for (const t of [ANSWER, `\`\`\`\r\n${ANSWER.replace(/\n/g, '\r\n')}\r\n\`\`\``, '**SEITE 3**\n5| der Rest']) expect(isScanAnswer(t)).toBe(true);
    for (const t of ['ARBEITSBLATT 1\n1| 7\nENDE', '1| 7\n2| 8', 'Seite 1\n2x = 4 | : 2', 'SEITE 1\nEin Text']) expect(isScanAnswer(t)).toBe(false);
    expect(readFileSync('src/main.ts', 'utf8')).toMatch(/isScanAnswer\(got\.text\)[^\n]+\n[^\n]+isSheetAnswer\(got\.text\)/); // asked first
  });
});

// ---------- Schrift ----------
it('wer eine andere Handschrift wählt, schreibt danach auch für sie', () => {
  const main = readFileSync('src/main.ts', 'utf8');
  expect(main).toContain("const choose = (name: string) => { $('setName').dataset.auto = '1'; return useSet(name); };");
  for (const by of ["button('Verwenden', () => choose(name)", 'countSample(name); return choose(name);', 'await choose(got[0]);']) expect(main).toContain(by);
});

it('mit der Handschrift geht auch ihr Entwurf, der von anderen bleibt; „Zeichen einzeln“ ohne Zeichen stürzt nicht ab', async () => {
  const $ = page(), b = quickBoxes(new Set())[0], x = (b.x + b.w / 2) * MM, y = (b.y + b.h / 2) * MM, line = [x, y - 30, 5, x, y, 5, x, y + 30, 5];
  await saveDraft(b.page, [line], 'Anna'); await saveDraft(b.page, [line], 'Ben');
  const pencil = (await import('../src/import/pencil')).setupPencil(async () => true, async () => [], () => 'Anna', () => {}, () => {});
  expect(() => $('pencilOne').onclick()).not.toThrow();
  expect((await pencil.stateOf('Anna')).written).toBe(1);
  await pencil.forget('Anna');
  expect((await pencil.stateOf('Anna')).any).toBe(false);
  expect((await loadDraft(b.page + 1, 'Anna')).some(Boolean)).toBe(false);
  expect((await pencil.stateOf('Ben')).any).toBe(true);
  expect(readFileSync('src/main.ts', 'utf8')).toContain('await pencil.forget(name)');
});

// ---------- der Rest ----------
it('Startseite: bei vollem Speicher geht es trotzdem weiter', async () => {
  const $ = page(), begun: string[] = [];
  vi.stubGlobal('navigator', { userAgent: '', platform: '', maxTouchPoints: 0 });
  const { openStart } = await import('../src/start');
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('voll', 'QuotaExceededError'); });
  openStart({ standalone: true, plan: () => ({ n: 1, time: '' }), write: () => true, begin: (how) => void begun.push(how), toast() {} });
  $('start-own').onclick();
  expect(begun).toEqual(['own']);
});

it('ein Update räumt alle alten eigenen Fassungen weg und lässt alles andere stehen', async () => {
  const all = cacheStore(), on: Record<string, (e: object) => void> = {};
  const rest = ['teilen-wartet', 'scan-wartet', 'blatt-wartet', 'anderes-spiel-v1', 'workbox-precache'];
  for (const n of ['handschrift-v1', 'handschrift-3f9a', 'handschrift-__BUILD__', ...rest]) await caches.open(n);
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self: { addEventListener: (n: string, f: never) => { on[n] = f; }, clients: { claim: async () => {} } }, caches });
  let done: Promise<unknown> | undefined;
  on.activate({ waitUntil: (p: Promise<unknown>) => { done = p; } });
  await done;
  expect([...all.keys()]).toEqual(['handschrift-__BUILD__', ...rest]);
});

it('tausende gleiche Zeichen halten weder das Einfügen noch das Blatt auf', () => {
  const took = (f: () => unknown) => { const t = cpu(); f(); return cpu() - t; };
  for (const c of ['*', '$', '`']) expect(took(() => fromClipboard(c.repeat(1250))), c).toBeLessThan(1000);
  expect(took(() => clean(`Text\n${'('.repeat(20_000)}`, () => true))).toBeLessThan(500);
  expect(clean('Ca(OH)2 und Al2(SO4)3', () => true)).toBe('Ca(OH)₂ und Al₂(SO₄)₃');
});
