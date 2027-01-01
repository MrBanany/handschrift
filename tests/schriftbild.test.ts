import { describe, expect, it } from 'vitest';
import type { Library } from '../src/connectors/connect';
import { evenWidth, glyphLines } from '../src/export/goodnotes';
import { optimize } from '../src/glyphstore/optimize';
import type { Variant } from '../src/glyphstore/types';
import { FRAC } from '../src/renderer/markers';
import { layout, profile, type Settings } from '../src/renderer/layout';

/** Ink rectangles [x0, y0, x1, y1] (px); baseline at row 130, an x-height is 50 px. */
function v(key: string, rects: number[][]): Variant {
  const w = 90, h = 180, alpha = new Uint8Array(w * h);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * w + x] = 255;
  return { src: key, key, w, h, alpha, baseline: 130, entry: null, exit: null, strokeW: 5, prof: profile(alpha, w, h, 130) } as Variant;
}
const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
/** Top and bottom of the ink above the line, in x-heights, as it is written. */
const ends = (g: Variant) => {
  const rows = [...g.alpha].flatMap((a, i) => (a >= 128 ? [Math.floor(i / g.w)] : [])), k = (g.scale ?? 1) / 50;
  return { top: (g.baseline - rows[0]) * k, foot: (g.baseline - rows.at(-1)!) * k };
};
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 };

describe('even writing', () => {
  // digits written between 1.5 and 2.2 x-heights tall, some floating up to 0.4 above the line
  const digits = [[30, 130], [20, 110], [45, 118], [40, 125], [22, 112], [50, 130]].map(([a, b], i) => v(String(i), [[20, a, 26, b]]));
  it('digits stand on the line at nearly one height, at gentle strength too', () => {
    const before = digits.map(ends), after = optimize(digits, 0.4).variants.map(ends);
    expect(spread(before.map((e) => e.foot))).toBeGreaterThan(0.35);
    expect(spread(after.map((e) => e.foot))).toBeLessThan(0.03);
    expect(spread(after.map((e) => e.top))).toBeLessThan(0.13 * 1.9);
  });
  it('an ß does not tower over the other tall letters, a floating letter comes down', () => {
    const t = optimize([...'bdhk'].map((k) => v(k, [[20, 30, 26, 130]])).concat(v('ß', [[20, 2, 26, 165]]), v('i', [[20, 60, 26, 110]])), 0.4).variants;
    const of = (k: string) => ends(t.find((x) => x.key === k)!);
    expect(of('ß').top / of('h').top).toBeLessThan(1.08);
    expect(of('i').foot).toBeLessThan(0.09);
  });
  it('small and large writing comes from the same pen', () => {
    const g = v('a', [[20, 80, 26, 130]]), page = layout('a a a', new Map([['a', [g]]]), S).pages[0];
    page.glyphs[2] = { ...page.glyphs[2], m: page.glyphs[2].m.map((x, i) => (i < 4 ? x * 0.6 : x)) as typeof page.glyphs[2]['m'] };
    const even = evenWidth(page, () => g), w = glyphLines(g)[0].w;
    const mm = page.glyphs.map((p) => w * Math.sqrt(p.m[0] * p.m[3] - p.m[1] * p.m[2]) * even(p));
    expect(spread(mm) / mm[0]).toBeLessThan(0.02);
  });
  it('the letter after an f starts under its cross stroke', () => {
    const f = v('f', [[30, 30, 36, 130], [12, 78, 66, 84]]), a = v('a', [[10, 80, 16, 130], [40, 80, 46, 130]]);
    const lib: Library = new Map([['f', [f]], ['a', [a]]]);
    for (let seed = 1; seed < 6; seed++) {
      const [p, q] = layout('fa', lib, { ...S, seed }).pages[0].glyphs;
      const x = (o: typeof p, px: number) => o.m[0] * px + o.m[2] * 105 + o.m[4];
      const gap = (x(q, 10) - x(p, 36)) / S.xh;
      expect(gap).toBeGreaterThan(0.05); // clear of the stem
      expect(gap).toBeLessThan(0.5); // the bar alone reaches 0.6 out
    }
  });
  it('a short cross stroke is no excuse to run into the stem', () => {
    const t = v('t', [[30, 40, 36, 130], [22, 78, 46, 84]]), w = v('w', [[10, 80, 16, 95], [16, 95, 22, 130], [40, 80, 46, 130]]);
    const lib: Library = new Map([['t', [t]], ['w', [w]]]);
    for (let seed = 1; seed < 6; seed++) {
      const [p, q] = layout('tw', lib, { ...S, seed }).pages[0].glyphs, x = (o: typeof p, px: number) => o.m[0] * px + o.m[2] * 82 + o.m[4];
      expect((x(q, 10) - x(p, 36)) / S.xh).toBeGreaterThan(0.06);
    }
  });
  it('tall digits keep clear of a fraction in the line above', () => {
    const lib: Library = new Map([...'12'].map((c) => [c, [v(c, [[20, 28, 26, 130]])]]));
    for (let seed = 1; seed < 6; seed++) {
      const g = layout(`${FRAC[0]}1${FRAC[1]}2${FRAC[2]}\n1 2`, lib, { ...S, xh: 2.1, lineH: 8, seed }).pages[0].glyphs;
      const row = (p: typeof g[number], y: number) => p.m[1] * 23 + p.m[3] * y + p.m[5];
      expect(Math.min(row(g[2], 28), row(g[3], 28))).toBeGreaterThan(row(g[1], 130));
    }
  });
});
