import { describe, expect, it } from 'vitest';
import type { GlyphMeta, Variant } from '../src/glyphstore/types';
import { optimize } from '../src/glyphstore/optimize';
import { layout, type Settings } from '../src/renderer/layout';
import { clean } from '../src/renderer/clean';
import { ECHT } from './ki-echt';

const glyph = (key: string, i = 0): GlyphMeta => ({ src: `${key}-${i}`, key, w: 50, h: 120, baseline: 100, strokeW: 5, entry: null, exit: null });
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 1 };
const KEYS = [...'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.,:;!?()+-=·|{}≈₀₁₂²³⁰ᵗ/'], lib = new Map(KEYS.map((k) => [k, [0, 1, 2].map((i) => glyph(k, i))]));
const seeds = [1, 2, 3, 4, 5, 6];
const pagesOf = (text: string, more: Partial<Settings> = {}) => seeds.map((seed) => layout(clean(text, (c) => lib.has(c)), lib, { ...S, ...more, seed }).pages);

/** Ink rectangles [x0, y0, x1, y1] (px), baseline at row 130. */
function v(key: string, rects: number[][], n = 0): Variant {
  const w = Math.max(...rects.map((r) => r[2])), h = 180, alpha = new Uint8Array(w * h);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * w + x] = 255;
  return { src: `${key}-${n}`, key, w, h, alpha, baseline: 130, entry: null, exit: null, strokeW: 5 };
}

describe('sizes that belong together', () => {
  const singles = [...'acenou'].map((k) => v(k, [[0, 80, 40, 130]])).concat([...'hdb'].map((k) => v(k, [[0, 20, 6, 130], [6, 80, 40, 130]])));
  const scale = (vs: Variant[], key: string) => optimize(vs, 0.4).variants.find((x) => x.key === key)!.scale ?? 1;
  it('a word written small into its box comes out as big as the single letters', () => {
    const auch = v('auch', [[0, 100, 78, 130], [80, 65, 84, 130], [84, 100, 110, 130]]); // everything at 0.6
    expect(scale([...singles, auch], 'auch')).toBeGreaterThan(1.4);
    expect(scale([...singles, auch], 'auch')).toBeLessThan(1.75);
  });
  it('one of the right size stays', () => {
    const auch = v('auch', [[0, 80, 130, 130], [124, 20, 130, 130], [130, 80, 160, 130]]);
    expect(scale([...singles, auch], 'auch')).toBeCloseTo(1, 1);
  });
  it('the dot of an i that slid over the letter beside it does not shrink the pair', () => {
    expect(scale([...singles, v('ic', [[0, 80, 8, 130], [20, 80, 60, 130], [30, 55, 36, 61]])], 'ic')).toBeGreaterThan(0.95);
  });
  it('so does a small ö, measured without its dots', () => {
    expect(scale([...singles, v('ö', [[0, 98, 30, 130], [4, 80, 8, 84], [20, 80, 24, 84]])], 'ö')).toBeGreaterThan(1.35);
  });
});

describe('calculations', () => {
  it('a long b) under a short a) starts at the margin, not at the edge of the paper', () => {
    for (const [p] of pagesOf(ECHT.mathe7_terme)) for (const g of p.glyphs) expect(g.m[4] + g.m[2] * g.g.baseline).toBeGreaterThan(S.margin - 3);
  });
  it('a long calculation begins on the page where there is room', () => {
    for (const pages of pagesOf(ECHT.mathe10_exponential)) expect(pages[0].lines.some((l) => l.text.startsWith('c) Wann'))).toBe(true);
  });
  it('"1 cm → 25 000 cm = 250 m" has no hole before the equals sign', () => {
    for (const [p] of pagesOf('1 cm -> 25 000 cm = 250 m\n4,8 cm -> 4,8 * 250 m = 1200 m = 1,2 km')) {
      const i = p.glyphs.findIndex((g) => g.g.key === '='), at = (k: number) => p.glyphs[k].m[4] + p.glyphs[k].m[2] * 100;
      expect(at(i) - at(i - 1)).toBeLessThan(3.2 * S.xh);
    }
  });
});

describe('roman numbers', () => {
  const strokes = (text: string) => pagesOf(text).map(([p]) => p.connectors.length);
  it('get their bars in a sentence', () => {
    for (const n of strokes('Probe in II machen')) expect(n).toBe(2);
    for (const n of strokes('I: 2x + y = 3\nII: x - y = 1\nx in I einsetzen')) expect(n).toBe(6);
  });
  it('a word, a current and a king do not', () => {
    for (const t of ['Ich und I sind da', 'Strom I in Ampere', 'Ludwig XVI hatte viel Geld']) for (const n of strokes(t)) expect(n).toBe(0);
    for (const t of ['Kapitel I - III\nWilhelm II. und Napoleon III. waren Kaiser', 'Er fährt mit II. Klasse']) for (const n of strokes(t)) expect(n, t).toBe(0);
  });
});

it('the last word of a line is squeezed in rather than left out, and the left edge drifts without steps', () => {
  const text = 'Das hier ist ein ganz normaler Satz mit vielen Wörtern die nacheinander geschrieben werden. '.repeat(12);
  const widths: number[] = [], steps: number[] = [];
  for (const pages of pagesOf(text)) for (const p of pages) {
    const at = (g: (typeof p.glyphs)[number]) => g.m[4] + g.m[2] * 100;
    let last: number | null = null;
    p.glyphs.forEach((g, i) => {
      expect(at(g) + g.m[0] * g.g.w).toBeLessThan(S.pageW - S.margin + 2);
      if (/[a-zö]/.test(g.g.key)) widths.push(g.m[0] / g.m[3]);
      if (!i || at(g) < at(p.glyphs[i - 1]) - 50) { if (last !== null) steps.push(Math.abs(at(g) - last)); last = at(g); }
    });
  }
  expect(Math.min(...widths)).toBeGreaterThan(0.75); // narrower, still the same hand
  expect(steps.length).toBeGreaterThan(20);
  expect(steps.reduce((a, b) => a + b, 0) / steps.length).toBeLessThan(1.5);
  expect(Math.max(...steps)).toBeGreaterThan(0.3); // not a ruler either
});
