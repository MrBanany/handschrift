import { expect, it } from 'vitest';
import { centerlines } from '../src/export/goodnotes';
import { grow, hand, vary } from '../src/glyphstore/grow';
import { optimize, reviewKeys } from '../src/glyphstore/optimize';
import type { Variant } from '../src/glyphstore/types';
import { isDerived } from '../src/scan/derive';
import { analyze } from '../src/segmentation/analyze';

/** Drawn with a round 5 px pen; px, y from the baseline, x-height 50. */
function pen(key: string, nr: number, lines: number[][][]): Variant {
  const w = 120, h = 220, B = 160, alpha = new Uint8Array(w * h);
  for (const l of lines) for (let k = 0; k < l.length; k++) {
    const [ax, ay] = l[Math.max(0, k - 1)], [bx, by] = l[k], dx = bx - ax, dy = by - ay;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - B - ay) * dy) / (dx * dx + dy * dy || 1)));
      alpha[y * w + x] = Math.max(alpha[y * w + x], 255 * Math.max(0, Math.min(1, 3 - Math.hypot(x - ax - t * dx, y - B - ay - t * dy))));
    }
  }
  return { src: `box:${key}:${nr}`, key, w, h, alpha, baseline: B, ...analyze(alpha, w, h, B) };
}
const N = [[20, -50], [20, 0], [22, -35], [32, -46], [42, -50], [54, -44], [59, -32], [60, 0]], V = [[20, -50], [38, 0], [58, -50]];
const C = (k: number) => [[60, -84 * k], [44, -98 * k], [26, -80 * k], [20, -50 * k], [26, -18 * k], [44, 0], [62, -12 * k]];
const rows = (v: Variant) => { const y = [...v.alpha.keys()].filter((i) => v.alpha[i] >= 128).map((i) => Math.floor(i / v.w)); return { top: v.baseline - Math.min(...y), foot: v.baseline - y[y.length - 1] }; };

it('eine spitze Ecke bleibt spitz', () => {
  const v = pen('v', 0, [V]), h = hand([v, pen('n', 0, [N])]), deep = (g: Variant) => Math.max(...centerlines(g.alpha, g.w, g.h, true).flatMap((l) => l.pts.map((p) => p[1]))) - g.baseline;
  for (const nr of [0, 1]) expect(deep(vary(v, nr, h)!)).toBeGreaterThan(deep(v) - 3);
});

it('Zeichen sind so hoch wie die Großbuchstaben dieser Hand, und das € ist ihr eigenes C', () => {
  const made = (k: number) => grow([pen('n', 0, [N]), pen('C', 0, [C(k)])]), top = (k: number, key: string) => rows(made(k).find((v) => v.key === key)!).top;
  expect(top(1.3, '(')).toBeGreaterThan(top(0.8, '(') + 15);
  expect(Math.abs(top(1.2, '€') - 118)).toBeLessThan(6);
});

it('„Verbesserungen prüfen“ nennt nur Geschriebenes, und Erzeugtes verdrängt es nicht', () => {
  const raw = [pen('n', 0, [N]), pen('n', 1, [N.map(([x, y]) => [x, y * 2])]), pen('v', 0, [V])], all = [...raw, ...grow(raw)];
  expect(all.some((v) => isDerived(v) && v.key === '+')).toBe(true);
  const keys = reviewKeys(all, optimize(all, 1.5));
  expect(keys.every((k) => raw.some((v) => v.key === k))).toBe(true);
  for (const s of [0.4, 1, 1.5]) for (const v of raw) expect(optimize(all, s).excluded.has(v.src)).toBe(false);
});
