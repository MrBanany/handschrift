import { expect, test } from 'vitest';
import type { Variant } from '../src/glyphstore/types';
import { optimize, unevened } from '../src/glyphstore/optimize';
import { innerGap, MAX_INNER_GAP, withoutWideGaps } from '../src/renderer/gaps';
import { components } from '../src/segmentation/analyze';
import { MM, XH } from '../src/template/layout';

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Some pen strokes of random width and place, soft at the edges; now and then a dot or a stroke one pixel wide. */
function blob(key: string, n: number): Variant {
  const w = 30 + Math.floor(rnd() * 60), h = 60, alpha = new Uint8Array(w * h);
  for (let s = 1 + Math.floor(rnd() * 4); s > 0; s--) {
    const x0 = rnd() * w, x1 = x0 + (rnd() - 0.5) * 30, y0 = rnd() * h, y1 = rnd() < 0.2 ? y0 : rnd() * h, r = 0.5 + rnd() * 3.5, same = y1 === y0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = same ? 0 : x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
      alpha[y * w + x] = Math.max(alpha[y * w + x], Math.round(255 * Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x - x0 - t * dx, y - y0 - t * dy)))));
    }
  }
  return { key, src: `${key}${n}`, w, h, alpha, baseline: 45, strokeW: 3, entry: null, exit: null } as unknown as Variant;
}

test('the quick look for wide holes drops the same samples as the exact one', () => {
  const keys = ['a', 'b', 'c', 'd', 'ab', 'bc', 'cd', 'abc', 'da'], vs = keys.flatMap((k) => Array.from({ length: [...k].length > 1 ? 60 : 4 }, (_, n) => blob(k, n)));
  const lib = new Map<string, Variant[]>();
  for (const v of optimize(vs).variants) lib.set(v.key, [...(lib.get(v.key) ?? []), v]);
  const pairs = [...lib].filter(([k]) => k.length > 1).flatMap(([, v]) => v);
  expect(pairs.every((v) => unevened.has(v))).toBe(true);
  const quick = [...withoutWideGaps(lib)].filter(([k]) => k.length > 1).flatMap(([, v]) => v.map((x) => (x as Variant).src));
  const exact = pairs.filter((v) => innerGap(v) * (v.scale ?? 1) <= MAX_INNER_GAP * XH * MM).map((v) => v.src);
  expect(quick).toEqual(exact);
  expect(exact.length).toBeGreaterThan(20);
  expect(exact.length).toBeLessThan(pairs.length - 10); // both kinds are in the test
});

test('components() finds the same spots as a plain flood fill', () => {
  for (let n = 0; n < 40; n++) {
    const w = 1 + Math.floor(rnd() * 20), h = 1 + Math.floor(rnd() * 20), bin = Uint8Array.from({ length: w * h }, () => (rnd() < 0.35 ? 1 : 0));
    const { labels, comps } = components(bin, w, h), id = new Int32Array(w * h).fill(-1);
    let count = 0;
    const fill = (x: number, y: number, c: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h || !bin[y * w + x] || id[y * w + x] >= 0) return;
      id[y * w + x] = c;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) fill(x + dx, y + dy, c);
    };
    for (let i = 0; i < w * h; i++) if (bin[i] && id[i] < 0) fill(i % w, Math.floor(i / w), count++);
    expect(labels).toEqual(id);
    expect(comps.length).toBe(count);
    comps.forEach((c, k) => {
      const at = [...id.keys()].filter((i) => id[i] === k), xs = at.map((i) => i % w), ys = at.map((i) => Math.floor(i / w));
      expect(c).toEqual({ size: at.length, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
    });
  }
});
