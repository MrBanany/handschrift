import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { SYMBOLS } from '../src/glyphstore/symbols';
import { clean } from '../src/renderer/clean';
import { shape } from '../src/renderer/formeln';
import { flat } from '../src/renderer/latex';
import { inkX, inkY, layout, type Page } from '../src/renderer/layout';
import { MM, XH } from '../src/template/layout';

// Formulas up to the Abitur: exponents are raised, brackets as tall as their fraction, nothing keeps its LaTeX name.
const R = String.raw, X = XH * MM, all = () => true;
const glyph = (key: string): GlyphMeta => ({ src: key, key, w: 0.8 * X, h: 1.45 * X, baseline: 1.4 * X, strokeW: 3, entry: null, exit: null });
const CONTROL = /[\u0001-\u001f\uf700-\uf7ff]/;
const write = (src: string): Page => {
  const text = clean(src, all), chars = new Set([...text, ...flat(shape(text))].filter((c) => !/\s/.test(c) && !CONTROL.test(c)));
  for (const c of '0123456789+-naxT') chars.add(c);
  const res = layout(text, new Map([...chars].map((c) => [c, [glyph(c)]])), { xh: 2.6, lineH: 8.7, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 1 });
  expect([...res.missing].join(''), src).toBe('');
  for (const l of res.pages[0].lines) expect(l.text).not.toMatch(CONTROL);
  return res.pages[0];
};
const words = (src: string) => flat(shape(clean(src, all))).replace(/\u0010/g, ' ').replace(/ +/g, ' ').replace(/ \)/g, ')').trim();
const at = (p: Page, key: string) => { const { g, m } = p.glyphs.find((x) => x.g.key === key)!, [l, r] = inkX(g, m), [t, b] = inkY(g, m); return { l, r, t, b, k: m[3] }; };
const keys = (p: Page) => p.glyphs.map((x) => x.g.key).join('');

describe('Formeln bis zum Abitur', () => {
  it.each([
    [R`$x \in \mathbb{R} \setminus \{0\}$`, 'x ∈ ℝ ∖ {0}'], [R`$\mathbb{N} \subseteq \mathbb Z$`, 'ℕ ⊆ ℤ'], [R`$x \notin A$, $x \not\in A$`, 'x ∉ A, x ∉ A'],
    [R`$\neg(a \wedge b) \vee c$`, '¬(a ∧ b) ∨ c'], [R`$\left\| v \right\|$`, '||v||'], [R`$\lvert x \rvert$`, '|x|'], ['P(A\\|B)', 'P(A|B)'],
    [R`$\prod_{i=1}^{n} i$`, '∏(i=1 bis n) i'], [R`$\textcolor{red}{x} = 5$`, 'x = 5'], [R`$a \equiv b \pmod{n}$`, 'a ≡ b (mod n)'],
    ['∫₀² x dx', '∫ von 0 bis 2: x dx'], ['[x²]₀²', '[x²] von 0 bis 2'], ['∑ᵢ₌₁ⁿ i', 'Σ(i=1 bis n) i'], ['lim x→0 f(x)', 'lim(x → 0) f(x)'], ['x̄ und v⃗', 'x quer und Vektor v'], ['∛8', '³√8'],
    ['𝑥 + 𝑦', 'x + y'], [R`$1\frac{1}{2}$`, '1 1/2'], [R`$\frac{\frac{1}{2}}{3}$`, '(1/2)/3'], [R`$e^{-\frac{x^{2}}{2}}$`, 'e^(- x²/2)'], ['~~falsch~~ richtig', 'falsch richtig'], [R`$\cancel{x}$`, 'x'],
  ])('%s', (src, want) => { expect(words(src)).toBe(want); write(src); });

  it('Hochzahlen und Indizes stehen klein oben und unten, ohne ^ _ und Klammern', () => {
    for (const src of ['$x^{n+1}$', 'x^(n+1)']) {
      const p = write(src), x = at(p, 'x'), n = at(p, 'n');
      expect(keys(p)).toBe('xn+1');
      expect(n.k).toBeLessThan(0.75 * x.k); expect(n.b).toBeLessThan(x.b - 0.5 * 2.6); expect(n.l).toBeGreaterThan(x.r - 0.1);
    }
    const p = write('$a_{n+1}$');
    expect(keys(p)).toBe('an+1');
    expect(at(p, 'n').b).toBeGreaterThan(at(p, 'a').b);
    expect(keys(write('$A^T$'))).toBe('AT');
  });
  it('Klammern um einen Bruch sind so hoch wie der Bruch, die Hochzahl steht oben', () => {
    const p = write(R`$\left(\frac{1}{2}\right)^3$`), ys = p.connectors.flatMap((c) => c.p.map((q) => q[1]));
    expect(keys(p)).toBe('123');
    expect(Math.min(...ys)).toBeLessThan(at(p, '1').t + 0.1); expect(Math.max(...ys)).toBeGreaterThan(at(p, '2').b - 0.1);
    expect(at(p, '3').b).toBeLessThan(at(p, '1').b);
    expect(keys(write(R`$\left[\frac{1}{3}x\right]_0^2$`))).toBe('13x20');
    expect(keys(write(R`$\left|\frac{1}{2}\right| = 3$`))).toBe('12=3');
  });
  it('lässt Text, Code und Umformungen in Ruhe', () => {
    for (const t of ['def name_(x)', 'snake_case', '2x = 4 | :2', '(siehe oben)', 'P(A|B)']) expect(shape(clean(t, all))).not.toMatch(/\uf709/);
    const step = shape(clean(R`$x = \frac{1}{2} | \cdot 2$ und $y = \frac{1}{3} | \cdot 3$`, all));
    expect(step).not.toContain('fence');
  });
  it('ein Strich geht gerade durch das Wort', () => {
    const p = write('~~xa~~ n'), [s] = p.connectors, x = at(p, 'x'), a = at(p, 'a');
    expect(p.connectors).toHaveLength(1);
    expect(s.p[0][0]).toBeLessThan(x.l + 0.1); expect(s.p.at(-1)![0]).toBeGreaterThan(a.r - 0.1); expect(s.p[0][1]).toBeGreaterThan(x.t); expect(s.p[0][1]).toBeLessThan(x.b);
  });
  it('jedes neue Zeichen hat eine Zeichnung', () => { for (const c of 'ℝℕℤℚℂ∉⊆∧∨¬∏ΦΓΛ∖{}≅⟨⟩⌊⌋') expect(SYMBOLS[c]).toBeTruthy(); });
});
