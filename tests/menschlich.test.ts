import { expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { layout, type Settings } from '../src/renderer/layout';
import { EMPH } from '../src/renderer/clean';

// What gives a page away as computer-made: the same letter shape twice in a row, underlines like drawn with a ruler.
const glyph = (key: string, i = 0): GlyphMeta => ({ src: `${key}-${i}`, key, w: 60, h: 120, baseline: 100, strokeW: 5, entry: null, exit: null });
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 };
const width = (m: number[]) => Math.hypot(m[0], m[1]);

it('never writes the same sample twice in a row when there is another one', () => {
  const lib = new Map([['n', [glyph('n', 0), glyph('n', 1), glyph('n', 2)]]]);
  const src = layout('nnnnnnnn nnnn', lib, S).pages[0].glyphs.map((p) => p.g.src);
  for (let i = 1; i < src.length; i++) expect(src[i]).not.toBe(src[i - 1]);
});

it('the only sample of a letter twice in a row is not a copy of itself', () => {
  const lib = new Map([['n', [glyph('n')]], ['a', [glyph('a')]]]);
  for (const hasty of [0, 0.3, 1]) for (const seed of [1, 2, 3, 4, 5]) {
    const g = layout('ann', lib, { ...S, hasty, seed }).pages[0].glyphs;
    const shape = (p: (typeof g)[number]) => [width(p.m) / Math.hypot(p.m[2], p.m[3]), p.m[2] / p.m[3]]; // width to height, lean
    const [a, b] = [shape(g[1]), shape(g[2])];
    expect(Math.abs(a[0] / b[0] - 1) + Math.abs(a[1] - b[1])).toBeGreaterThan(0.02);
    expect(width(g[2].m) / width(g[1].m)).toBeGreaterThan(0.7); // still the same handwriting
    expect(width(g[2].m) / width(g[1].m)).toBeLessThan(1.3);
  }
  expect(layout('ann nn', lib, S)).toEqual(layout('ann nn', lib, S)); // same text, same page
});

it('a long underline bows a hair, stays clear of the letters and is the same every time', () => {
  const lib = new Map([...'abcdefghiklmnorstuvwz'].map((k) => [k, [glyph(k)]]));
  const text = `${EMPH[0]}eine lange unterstrichene zeile${EMPH[1]}`;
  const bows = [0, 1].map((hasty) => [1, 2, 3, 4, 5, 6].map((seed) => {
    const [u, ...more] = layout(text, lib, { ...S, hasty, seed }).pages[0].connectors;
    expect(more).toHaveLength(0);
    const [a, c, , b] = u.p, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / len;
  }));
  for (const d of bows.flat()) expect(d).toBeLessThanOrEqual(0.2 * S.xh + 1e-9);
  expect(Math.max(...bows[0])).toBeGreaterThan(0.02); // not a ruler line, even when written tidily
  expect(layout(text, lib, S)).toEqual(layout(text, lib, S));
});
