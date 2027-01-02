import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';
import { symbolVariants } from '../src/glyphstore/symbols';
import { extractBox } from '../src/segmentation/extract';
import { zhangSuen } from '../src/segmentation/analyze';
import { MM, TEMPLATE_PAGES } from '../src/template/layout';

it('ausdünnen: auch am Bildrand, ein Strich bleibt ein Pixel breit', () => {
  const w = 20, h = 7, bin = new Uint8Array(w * h).fill(1), sk = zhangSuen(bin, w, h);
  const rows = Array.from({ length: h }, (_, y) => sk.subarray(y * w, (y + 1) * w).reduce((a, b) => a + b, 0));
  expect(Math.max(...rows)).toBeGreaterThan(10);
  expect(rows.filter((n) => n > 5)).toHaveLength(1);
  expect(bin.every((v) => v === 1)).toBe(true); // the picture handed in stays as it was
});

it('ein Kasten für sich gibt dasselbe wie auf der ganzen Seite', () => {
  const b = TEMPLATE_PAGES[0][17], X = Math.round(b.x * MM), Y = Math.round(b.y * MM), make = (width: number, height: number, x0: number, y0: number) => {
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let y = 60; y < 150; y++) for (let x = 50; x < 62; x++) { const q = ((y + y0) * width + x + x0 + (y >> 3)) * 4; data[q] = data[q + 1] = data[q + 2] = 20; }
    return { data, width, height };
  };
  const page = extractBox(make(2100, 2970, X, Y), [MM, 0, 0, 0, MM, 0], b), alone = extractBox(make(155, 220, 0, 0), [MM, 0, -X, 0, MM, -Y], b);
  expect(page).not.toBeNull();
  expect(alone).toEqual(page);
});

it('nur die Zeichen aus dem Text werden gezeichnet', () => {
  expect(new Set(symbolVariants([], 1, 0, 'a → b').map((v) => v.key))).toEqual(new Set(['→']));
});

it('Service Worker: erst die Seite, dann der Rest einzeln und nacheinander; ein fehlender Rest hält nichts auf', async () => {
  const on: Record<string, (e: object) => void> = {}, log: string[] = [];
  let open = 0, most = 0;
  const cache = { put: async () => { log.push('seite'); }, add: async (f: string) => { log.push(f); most = Math.max(most, ++open); await new Promise((ok) => setTimeout(ok, 1)); open--; if (f.includes('weg')) throw new Error('404'); } };
  runInNewContext(readFileSync('public/sw.js', 'utf8').replace('__ASSETS__', './assets/a.js,./assets/weg.ttf,./assets/gross.mjs'), {
    self: { addEventListener: (n: string, f: never) => { on[n] = f; }, skipWaiting: () => { log.push('fertig'); } }, location: { origin: 'https://x.de' }, URL, setTimeout, Response, Request,
    caches: { open: async () => cache }, fetch: async () => new Response('<script src="./assets/a.js"></script>'),
  });
  let done: Promise<void> | undefined;
  on.install({ waitUntil: (p: Promise<void>) => { done = p; } });
  await done;
  expect(log).toEqual(['./assets/a.js', './assets/weg.ttf', './assets/gross.mjs', 'seite', 'fertig']);
  expect(most).toBe(1);
});
