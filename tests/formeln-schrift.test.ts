import { describe, expect, it } from 'vitest';
import { clean } from '../src/renderer/clean';
import { profile, layout, inkX, type Page, type Settings } from '../src/renderer/layout';
import { symbolVariants } from '../src/glyphstore/symbols';
import type { Variant } from '../src/glyphstore/types';
import { MM, XH } from '../src/template/layout';

const X = XH * MM;
/** A filled block as tall as the sign is: digits and capitals 1.5 x-heights, small letters 1, a hyphen thin and halfway up. */
function block(key: string, top: number, bottom: number, width: number): Variant {
  const w = Math.round(width * X), h = Math.round((bottom - top) * X), alpha = new Uint8Array(w * h).fill(255);
  return { src: key, key, w, h, baseline: Math.round(-top * X), entry: null, exit: null, strokeW: 5, alpha } as Variant;
}
const own = [
  ...[...'0123456789AB'].map((c) => block(c, -1.5, 0, 0.7)), ...[...'acfknx'].map((c) => block(c, -1, 0, 0.7)),
  ...[...'()|'].map((c) => block(c, -1.6, 0.3, 0.2)), block(',', -0.1, 0.4, 0.15), block("'", -1.6, -1.3, 0.12), block('-', -0.55, -0.45, 0.5),
];
const all = [...own, ...symbolVariants(own)];
const lib = new Map<string, never[]>();
for (const v of all) lib.set(v.key, [...(lib.get(v.key) ?? []), { ...v, prof: profile(v.alpha, v.w, v.h, v.baseline) } as never]);
const s: Settings = { xh: 2.5, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 3 };
const write = (t: string): Page => layout(clean(t, (c) => lib.has(c)), lib as never, s).pages[0];
/** Top, bottom (mm below the baseline of `ref`), left and right of the n-th sign written from `key`. */
const box = (p: Page, key: string, ref: string, n = 0) => {
  const base = p.glyphs.find((x) => x.g.key === ref)!, y0 = base.m[3] * base.g.baseline + base.m[5];
  const { g, m } = p.glyphs.filter((x) => x.g.key === key)[n], [l, r] = inkX(g, m);
  return { t: m[5] - y0, b: m[3] * g.h + m[5] - y0, l, r };
};

describe('Formeln in der Handschrift', () => {
  it('Indizes stehen klein und deutlich unter der Grundlinie, auch das Komma dazwischen', () => {
    const p = write('$x_{1,2} = 3$'), one = box(p, '₁', 'x'), comma = box(p, ',', 'x');
    expect(one.b).toBeGreaterThan(0.3 * s.xh);
    expect(one.b - one.t).toBeLessThan(1.05 * s.xh);
    expect(comma.b - comma.t).toBeLessThan(0.5 * s.xh);
    expect(comma.t).toBeGreaterThan(0);
  });
  it('der Strich der Ableitung steht frei und hoch, nicht im f', () => {
    const p = write("$f''(x) = 3$"), f = box(p, 'f', 'f'), a = box(p, "'", 'f'), b = box(p, "'", 'f', 1);
    expect(a.l - f.r).toBeGreaterThan(0.15 * s.xh);
    expect(b.l).toBeGreaterThan(a.r);
    expect(a.b - a.t).toBeGreaterThan(0.5 * s.xh);
    expect(a.b).toBeLessThan(-s.xh);
  });
  it('der Malpunkt steht auf halber Höhe der Ziffern', () => {
    const p = write('$3 \\cdot 5$'), d = box(p, '·', '3');
    expect((d.t + d.b) / 2 / s.xh).toBeCloseTo(-0.72, 1);
  });
  it('Klammern und Rechenzeichen haben Luft, das Vorzeichen bleibt an der Zahl', () => {
    const p = write('$3(x-2)$'), gap = (a: string, b: string) => box(p, b, '3').l - box(p, a, '3').r;
    for (const [a, b] of [['3', '('], ['(', 'x'], ['x', '-'], ['-', '2'], ['2', ')']]) expect(gap(a, b), a + b).toBeGreaterThan(0.14 * s.xh);
    const q = write('$(-2)$');
    expect(box(q, '2', '2').l - box(q, '-', '2').r).toBeLessThan(gap('-', '2'));
  });
  it('LaTeX-Abstände: m\\cdot g gleichmäßig, \\Delta x zusammen, f″ wie f\'\'', () => {
    const has = () => true;
    expect(clean('$m\\cdot g$', has)).toBe('m · g');
    expect(clean('$\\Delta x = 2\\pi r$', has)).toBe('Δx = 2πr');
    expect(clean('f″(x)', has)).toBe("f''(x)");
  });
});
