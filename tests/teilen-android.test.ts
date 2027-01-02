import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { isSheetAnswer, readShared, takeShared } from '../src/handover';

const APP = 'https://x.de/handschrift/';
const form = (of: Record<string, string | File>) => { const f = new FormData(); for (const [k, v] of Object.entries(of)) f.append(k, v); return f; };
/** Caches as the page and public/sw.js share them; full: nothing can be stored. */
function store(full = false) {
  const all = new Map<string, Map<string, Response>>(), key = (u: string) => new URL(u, APP).href;
  return {
    keys: async () => [...all.keys()], delete: async (n: string) => all.delete(n),
    open: async (n: string) => { const c = all.get(n) ?? new Map<string, Response>(); all.set(n, c); return { put: async (u: string, r: Response) => { if (full) throw new Error('voll'); c.set(key(u), r); } }; },
    match: async (u: string) => [...all.values()].map((c) => c.get(key(u))).find(Boolean),
  };
}
function worker(caches: ReturnType<typeof store>) {
  const on: Record<string, (e: object) => void> = {}, net = vi.fn(async () => new Response('Server'));
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self: { addEventListener: (n: string, f: never) => { on[n] = f; }, clients: { claim: async () => {} } }, location: { origin: 'https://x.de', href: `${APP}sw.js` }, URL, setTimeout, Response, Request, caches, fetch: net });
  const fire = async (name: string, more: object = {}) => { let got: Promise<Response> | undefined; const hold = (p: Promise<Response>) => { got = p; }; on[name]({ ...more, respondWith: hold, waitUntil: name === 'fetch' ? () => {} : hold }); return got; };
  return { net, fire, post: (to: string, body: FormData) => fire('fetch', { request: new Request(to, { method: 'POST', body }) }) };
}
/** The page as it starts after the share menu. */
function page(caches: ReturnType<typeof store>, href = `${APP}?geteilt`) {
  const replaceState = vi.fn();
  vi.stubGlobal('caches', caches); vi.stubGlobal('location', { href }); vi.stubGlobal('window', { history: { replaceState } });
  return replaceState;
}
afterEach(() => vi.unstubAllGlobals());

it('nimmt Text und Datei an, ohne Netz und ohne Inhalt in der Adresse, genau einmal', async () => {
  const caches = store(), sw = worker(caches);
  const res = await sw.post(`${APP}teilen`, form({ title: '', text: 'x² = 4\nx = 2', blatt: new File(['%PDF-'], 'Blatt ä.pdf', { type: 'application/pdf' }) }));
  expect([res!.status, res!.headers.get('location')]).toEqual([303, `${APP}?geteilt`]);
  expect(sw.net).not.toHaveBeenCalled();
  const address = page(caches), got = (await takeShared())!;
  expect(got.text.replace(/\r/g, '')).toBe('x² = 4\nx = 2');
  expect(got.files.map((f) => [f.name, f.type, f.size])).toEqual([['Blatt ä.pdf', 'application/pdf', 5]]);
  expect(address).toHaveBeenCalledWith(null, '', APP);
  expect(await caches.keys()).toEqual([]);
});

it('öffnet die App auch, wenn nichts abgelegt werden kann', async () => {
  const caches = store(true), res = await worker(caches).post(`${APP}teilen`, form({ text: 'a' }));
  expect(res!.status).toBe(303);
  page(caches);
  expect(await takeShared()).toEqual({ text: '', link: false, files: [] });
});

it('lässt andere Anfragen und normale Starts in Ruhe', async () => {
  const caches = store(), sw = worker(caches);
  expect(await sw.post(`${APP}anders`, form({ text: 'a' }))).toBeUndefined();
  expect(await sw.post('https://zaehler.de/teilen', form({ text: 'a' }))).toBeUndefined();
  const address = page(caches, APP);
  expect(await takeShared()).toBeUndefined();
  expect(address).not.toHaveBeenCalled();
});

it('ein Update dazwischen löscht das Geteilte nicht, alte Fassungen schon', async () => {
  const caches = store(), sw = worker(caches);
  await sw.post(`${APP}teilen`, form({ text: 'a' }));
  await caches.open('handschrift-alt'); await caches.open('blatt-wartet');
  await sw.fire('activate');
  expect(await caches.keys()).toEqual(['teilen-wartet', 'blatt-wartet']);
});

it('versteht, was die Apps schicken', () => {
  expect(readShared(form({ title: 'Nur Titel', text: '' })).text).toBe('Nur Titel');
  expect(readShared(form({ text: '"x = 3\nAlso 3"\nhttps://chatgpt.com/c/1#:~:text=x' }))).toMatchObject({ text: 'x = 3\nAlso 3', link: false });
  for (const text of ['https://chatgpt.com/share/1', 'Schau mal: https://g.co/gemini/share/1']) expect(readShared(form({ text })).link).toBe(true);
  expect(readShared(form({ text: 'x = 3\nQuelle: https://de.wikipedia.org/wiki/X' })).link).toBe(false);
});

it('erkennt Antworten fürs Arbeitsblatt', () => {
  for (const t of ['```\r\nARBEITSBLATT 1\r\n1| 7\r\nENDE\r\n```', '1| 7\n2| 8', 'KEIN BILD']) expect(isSheetAnswer(t)).toBe(true);
  for (const t of ['2x + 4 = 10 | -4\n2x = 6 | :2', '| 1 | 2 |\n|---|---|', 'Auf dem Arbeitsblatt 1 steht']) expect(isSheetAnswer(t)).toBe(false);
});
