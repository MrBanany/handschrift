// Was an zwanzig neuen Mathe-Antworten (ChatGPT, Gemini) falsch aussah.
import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { inkX, inkY, layout } from '../src/renderer/layout';
import { glued } from '../src/renderer/prosa';

const has = () => true;
const glyph = (key: string): GlyphMeta => {
  const h = /[acemnorsuvwxz]/.test(key) ? 45 : /[=+\-·:]/.test(key) ? 25 : 62;
  return { src: `${key}-0`, key, w: 34, h, baseline: /[=+\-·:]/.test(key) ? 35 : h, strokeW: 5 } as GlyphMeta;
};
const page = (text: string) => {
  const out = clean(text, has), lib = new Map([...new Set([...out].filter((c) => !/[\s\u0001-\u001f\uF700-\uF7FF]/.test(c)))].map((c) => [c, [glyph(c), { ...glyph(c), src: `${c}-1` }]]));
  return layout(out, lib, { xh: 2.6, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.2, seed: 7 }).pages[0];
};
const find = (p: ReturnType<typeof page>, key: string, n = 0) => p.glyphs.filter((g) => g.g.key === key)[n];

describe('Mathe-Antworten', () => {
  it('a fraction of fractions is three strokes, no dot over it', () => {
    expect(page('$\\frac{\\frac{3}{4}}{\\frac{9}{8}}$').connectors).toHaveLength(3);
  });
  it('roman numbers get their strokes behind a brace too', () => {
    const t = (i: string) => page(`$$\\begin{cases} \\text{${i}:} & x + y = 3 \\\\ \\text{${i}${i}:} & x - y = 1 \\end{cases}$$`).connectors.length;
    expect(t('I')).toBe(t('a') + 4);
  });
  it('E^\\circ_{Kathode}: no LaTeX is left', () => {
    expect(clean('$E^\\circ_{\\text{Kathode}} - E^\\circ_{\\text{Anode}}$', has)).not.toMatch(/[_{}()]/);
  });
  it('the energy of a reaction stands on a line of its own', () => {
    for (const r of ['\\ce{CH4 + 2 O2 -> CO2 + 2 H2O}', '\\text{N}_2 + 3\\,\\text{H}_2 \\rightleftharpoons 2\\,\\text{NH}_3', '\\text{C} + \\text{O}_2 \\rightarrow \\text{CO}_2'])
      expect(clean(`\\[\n${r} \\quad \\Delta H = -890\\ \\text{kJ}\n\\]`, has), r).toMatch(/\nΔH = -890 kJ$/);
    expect(clean('$$a = 2 \\quad \\Delta x = 3$$', has)).toBe('a = 2 Δx = 3');
  });
  it('"falls x": a gap behind a word in a brace', () => {
    const p = page('$$f(x) = \\begin{cases} 1, & \\text{falls } y > 0 \\\\ 2, & \\text{sonst} \\end{cases}$$'), s = find(p, 's'), y = find(p, 'y');
    expect(inkX(y.g, y.m)[0] - inkX(s.g, s.m)[1]).toBeGreaterThan(0.6 * 2.6);
  });
  it('a heading keeps off a tall formula above it', () => {
    const p = page('$$\\begin{pmatrix} 1 \\\\ 2 \\\\ 3 \\\\ 4 \\end{pmatrix}$$\n\n## H'), four = find(p, '4'), h = find(p, 'H');
    expect(inkY(h.g, h.m)[0] - inkY(four.g, four.m)[1]).toBeGreaterThan(2.6);
  });
  it('a capital index is smaller than the small letter before it', () => {
    const p = page('$s_B = 3$'), s = find(p, 's'), b = p.glyphs[1], tall = (g: typeof s) => { const [t, e] = inkY(g.g, g.m); return e - t; };
    expect(tall(b)).toBeLessThan(0.95 * tall(s));
  });
  it('a point T(1 | -3) has no gap like "| -3" behind a step', () => {
    const gap = (t: string) => { const p = page(t), bar = find(p, '|'), one = find(p, '1'); return inkX(bar.g, bar.m)[0] - inkX(one.g, one.m)[1]; };
    expect(gap('Tiefpunkt $T(1\\,|\\,-3)$')).toBeLessThan(gap('Cu + 1 | -3') - 3);
  });
  it('a short equation in a sentence stays on one line', () => {
    for (const [a, b] of [['c', '='], ['x₂', '='], ['=', '-1'], ['x', '∈'], ['∈', 'ℝ)'], ['9', 'cm'], ['2,45', 'LE'], ['540', '000'], ['30', 'm/s']]) expect(glued(a, b), `${a} ${b}`).toBe(true);
    for (const [a, b] of [['also', '='], ['5', 'Jahre'], ['3', 'mal'], ['=', 'also'], ['a', 'und']]) expect(glued(a, b), `${a} ${b}`).toBe(false);
  });
  it('\\pi r s and \\cdot\\pi\\cdot: the same gaps all along', () => {
    expect(clean('$\\pi r s + 2\\pi r h$', has)).toBe('πrs + 2πrh');
    expect(clean('$3\\cdot\\pi\\cdot(5\\text{ cm})^2\\cdot 12$', has)).toBe('3 · π · (5 cm)² · 12');
  });
});
