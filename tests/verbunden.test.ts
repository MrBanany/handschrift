import { describe, expect, it } from 'vitest';
import type { Library } from '../src/connectors/connect';
import { partAt } from '../src/glyphstore/sample';
import { restAfter } from '../src/import/auto';
import type { Variant } from '../src/glyphstore/types';
import { layout, profile, type Settings } from '../src/renderer/layout';

/** Ink rectangles [x0, y0, x1, y1] (px); baseline at row 130, an x-height is 50 px. */
function v(key: string, rects: number[][]): Variant {
  const w = Math.max(...rects.map((r) => r[2])) + 4, h = 180, alpha = new Uint8Array(w * h);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * w + x] = 255;
  return { src: key, key, w, h, alpha, baseline: 130, entry: null, exit: null, strokeW: 5, prof: profile(alpha, w, h, 130) } as Variant;
}
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 };
const stem = [[4, 80, 10, 130]];
const lib: Library = new Map(['a', 'n', 'o', 'b', 'D', 'H'].map((k) => [k, [v(k, k === 'D' || k === 'H' ? [[4, 50, 10, 130]] : stem)]]));
const joins = (text: string, more: Partial<Settings> = { cursive: true }) => layout(text, lib, { ...S, ...more }).pages[0].connectors;

describe('Schreibschrift', () => {
  it('joins small letters, lifts the pen behind a D but not behind an H', () => {
    expect(joins('an')).toHaveLength(1);
    expect(joins('Ha')).toHaveLength(1);
    expect(joins('Da')).toHaveLength(0);
  });
  it('leaves o and b high up, an a on the line', () => {
    const y = (t: string) => { const p = layout(t, lib, { ...S, cursive: true }).pages[0], g = p.glyphs[0], base = g.m[1] * 0 + g.m[3] * 130 + g.m[5]; return (base - p.connectors[0].p[0][1]) / S.xh; };
    expect(y('on')).toBeGreaterThan(0.6);
    expect(y('bn')).toBeGreaterThan(0.6);
    expect(y('an')).toBeLessThan(0.4);
  });
  it('print stays without joins', () => { for (const t of ['an', 'on', 'Ha']) expect(joins(t, {})).toHaveLength(0); });
});

it('a pair waits longer for its dots and bars than a single letter', () => {
  const s = [[0, 0, 1, 90, 60, 1]];
  expect(restAfter('ei', s)).toBeGreaterThan(restAfter('n', s));
});

it('two joined letters are parted on the stroke between them, always at the same height', () => {
  const w = 120, h = 180, a = new Uint8Array(w * h); // two stems and a stroke from the foot of one to the top of the other
  for (let y = 80; y < 130; y++) for (let x = 0; x < w; x++) if ((x >= 30 && x < 35) || (x >= 80 && x < 85) || (x >= 35 && x < 80 && Math.abs(y - (129 - ((x - 35) * 49) / 45)) < 3)) a[y * w + x] = 255;
  const p = partAt(a, w, 68, 130, false)!;
  expect(130 - p.y).toBeCloseTo(11, -1);
  expect(p.x).toBeGreaterThan(40); expect(p.x).toBeLessThan(75);
  expect(p.dy).toBeLessThan(-0.5);
});
