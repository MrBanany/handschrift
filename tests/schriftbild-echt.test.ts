import { describe, expect, it } from 'vitest';
import type { Library } from '../src/connectors/connect';
import type { Anchor, Variant } from '../src/glyphstore/types';
import { layout, profile, type Placed, type Settings } from '../src/renderer/layout';

/** Ink rectangles [x0, y0, x1, y1] (px); baseline at row 130, an x-height is 50 px. */
function v(key: string, rects: number[][], ends: { entry?: Anchor; exit?: Anchor } = {}): Variant {
  const w = Math.max(...rects.map((r) => r[2])) + 4, h = 180, alpha = new Uint8Array(w * h);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * w + x] = 255;
  return { src: key, key, w, h, alpha, baseline: 130, entry: ends.entry ?? null, exit: ends.exit ?? null, strokeW: 5, prof: profile(alpha, w, h, 130) } as Variant;
}
const at = (x: number, y: number, dx: number, dy: number): Anchor => ({ x, y, dx, dy, w: 5 });
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 };
const lib = (...vs: Variant[]): Library => new Map([...vs.map((g) => [g.key, [g]] as [string, Variant[]]), ['oo', [{ ...v('oo', [[4, 80, 40, 130]]), connected: true }]]]); // a joined pair: this writer joins letters
const x = (p: Placed, px: number, y: number) => p.m[0] * px + p.m[2] * y + p.m[4];
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
const page = (text: string, l: Library, more: Partial<Settings> = {}) => seeds.map((seed) => layout(text, l, { ...S, ...more, seed }).pages[0]);

describe('joins between printed letters', () => {
  const stem = [[4, 80, 10, 130]], foot = at(6, 128, 0.1, -1);
  it('the pen is lifted from the arm of an r down to the foot of an i', () => {
    const l = lib(v('r', [[4, 80, 10, 130], [10, 80, 34, 86]], { exit: at(33, 82, 0.5, -0.8) }), v('i', stem, { entry: foot }));
    for (const p of page('ri', l)) expect(p.connectors).toHaveLength(0);
  });
  it('and from one foot to the foot of a stem', () => {
    const l = lib(v('e', [[4, 80, 34, 130]], { exit: at(33, 126, 0.9, -0.3) }), v('n', stem, { entry: foot }));
    for (const p of page('en', l)) expect(p.connectors).toHaveLength(0);
  });
  it('an upstroke is drawn, and the letters do not lie on top of each other', () => {
    // the e begins in its middle: joined there, its bow lay in the m
    const l = lib(v('m', [[4, 80, 10, 130], [40, 80, 46, 130]], { exit: at(44, 128, 0.8, -0.5) }), v('e', [[4, 80, 10, 130], [10, 102, 34, 108]], { entry: at(22, 104, 1, 0) }));
    for (const p of page('me', l)) {
      expect(p.connectors).toHaveLength(1);
      const [m, e] = p.glyphs;
      for (const y of [85, 125]) expect(x(e, 4, y)).toBeGreaterThan(x(m, 46, y));
    }
  });
});

describe('f and its neighbours', () => {
  // hook (top right) further out than the bar
  const f = v('f', [[20, 30, 26, 130], [26, 26, 52, 50], [8, 78, 42, 84]]);
  it('a t does not stand in the hook of an f', () => {
    const t = v('t', [[20, 50, 26, 130], [8, 78, 40, 84]]);
    for (const p of page('ft', lib(f, t))) expect(x(p.glyphs[1], 20, 52)).toBeGreaterThan(x(p.glyphs[0], 52, 48));
  });
  it('the bar does not run through the dots of an ü', () => {
    const u = v('ü', [[4, 80, 10, 130], [4, 66, 10, 72], [24, 66, 30, 72]]);
    for (const p of page('fü', lib(v('f', [[20, 30, 26, 130], [8, 66, 52, 72]]), u))) expect(x(p.glyphs[1], 4, 69)).toBeGreaterThan(x(p.glyphs[0], 52, 69));
  });
  it('two t share a bar, not a stem', () => {
    const t = v('t', [[10, 40, 16, 130], [2, 78, 24, 84]]);
    for (const p of page('tt', lib(t))) for (const y of [45, 125]) expect((x(p.glyphs[1], 10, y) - x(p.glyphs[0], 16, y)) / S.xh).toBeGreaterThan(0.1);
  });
});

it('joined-up: no wave under letters that already touch higher up (F read as E)', () => {
  const F = v('F', [[4, 30, 10, 130], [10, 30, 60, 36], [10, 74, 50, 90]]), l = v('l', [[4, 30, 10, 130]]);
  for (const p of page('Fl', lib(F, l), { cursive: true })) expect(p.connectors).toHaveLength(0);
  for (const p of page('ll', lib(l), { cursive: true })) expect(p.connectors).toHaveLength(1);
});
