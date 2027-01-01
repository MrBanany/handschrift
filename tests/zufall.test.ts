import { expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { SYMBOLS } from '../src/glyphstore/symbols';
import { SUB, SUB_LETTERS, SUP, SUP_LETTERS, clean } from '../src/renderer/clean';
import { layout, mulberry32, type Settings } from '../src/renderer/layout';
import { ANSWERS } from './ki-answers';
import { MEHR } from './ki-mehr';

// Random and mangled AI answers: whatever is pasted, the app must not crash, hang or write beside the page.
const extra = new Set([...SUP, ...SUB, '⁺', '⁻', ...Object.values(SUP_LETTERS), ...Object.values(SUB_LETTERS), ...Object.keys(SYMBOLS), '⇌', '–', '€']);
const has = (ch: string) => extra.has(ch) || /[\p{L}\p{N} .,:;!?'"\-()/+*=%&@•]/u.test(ch);
const glyph = (key: string): GlyphMeta => ({
  src: `${key}-0`, key, w: 60, h: 120, baseline: 100, strokeW: 5,
  entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 58, y: 95, dx: 0.8, dy: -0.6, w: 5 },
});
const lib = new Map([...extra, ...'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.,:;!?\'"-()/+*=%&@•'].map((c) => [c, [glyph(c)]]));
const SIZES: Settings[] = [
  { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 },
  { xh: 2.1, lineH: 7.1, margin: 10, pageW: 148, pageH: 210, hasty: 0.9, seed: 3, cursive: true },
  { xh: 5, lineH: 14, margin: 30, pageW: 148, pageH: 210, hasty: 0, seed: 1 },
];

const BITS = ['**', '__', '*', '`', '```', '```python\n', '~~', '==', '# ', '## ', '> ', '- ', '  - ', '\t* ', '1. ', '- [ ] ', '|', '| a | b |\n|---|---|\n| 1 | 2 |\n', '---', '\n', '\n\n', '\r\n', '$', '$$', '\\(', '\\)', '\\[', '\\]',
  '\\frac{', '\\frac12', '\\frac{a}{b}', '\\sqrt{', '\\sqrt[3]{', '\\sqrt', '\\left(', '\\right)', '\\begin{pmatrix}', '\\end{pmatrix}', '\\begin{cases}', '\\end{cases}', '\\begin{aligned}', '\\end{aligned}', '&', '\\\\', '\\int_0^1', '\\sum_{i=1}^{n}', '\\lim_{x\\to 0}', '\\vec{', '\\overline{', '\\boxed{', '\\text{', '\\ce{', '\\xrightarrow{', '\\binom{n}{k}', '\\unbekannt', '\\', '{', '}', '}{', '(', ')', '[', ']', '^', '_', '^{', '_{', '^2', '_1',
  '[[', ']]', '[[plot:', '[[plot: x^2, -3..3]]', '[[plot: 1/x, -3..3, sin(x)]]', '[[plot: ((x, 0..0]]', '[[plot: e^(x^9), -99..99]]', '[[CCO]]', '[[C1CC(]]', 'Mindmap: Zelle\n- Kern\n  - DNA\n', 'Ablauf: A -> B -> C\n', 'Schaubild: Thema\n- a\n- b\n', '->', '-->', '=>', '<=>', '<->', '⇌', '<br>', '<sub>2</sub>', '<sup>', '[1]', '[^1]', '[cite: 4]', '[Link](https://x.de)', '😀', '👨‍👩‍👧', '1️⃣', '\u0001', '\u001b', '\u0011', '\u0013', '\uF700', '\uD800', '\u200d', 'ﬁ', '漢字', 'عربي', 'é', '∫', '√', '½', '\u00a0',
  'Die Lösung ist', 'x', '2', '3,5', 'f(x) = x² + 1', 'Donaudampfschifffahrtsgesellschaftskapitän'.repeat(4), 'Aufgabe 1:', ' ', ' ', ' ', 'https://example.com/' + 'a'.repeat(120), '1'.repeat(150)];

it('random and mangled answers never crash, hang or run off the page', () => {
  const rnd = mulberry32(Number(process.env.ZUFALL ?? 1)), int = (k: number) => Math.floor(rnd() * k), one = <T,>(l: T[]) => l[int(l.length)];
  const real = [...Object.values(ANSWERS), ...Object.values(MEHR)] as string[];
  const mangled = () => { // a piece of a real answer with parts cut out, doubled or swapped for junk
    let t = one(real); const from = int(t.length); t = t.slice(from, from + 100 + int(900));
    for (let i = int(8); i >= 0; i--) { const a = int(t.length), b = a + int(12); t = t.slice(0, a) + one(['', one(BITS), t.slice(a, b).repeat(2)]) + t.slice(b); }
    return t;
  };
  const bad = new Map<string, string>(), note = (why: string, t: string) => { const old = bad.get(why); if (old === undefined || t.length < old.length) bad.set(why, t); };
  for (let r = 0; r < 3000; r++) {
    const t = r % 2 ? mangled() : Array.from({ length: 1 + int(25) }, () => one(BITS)).join(one(['', ' '])), S = SIZES[r % SIZES.length], t0 = performance.now();
    try {
      const { pages } = layout(clean(t, has), lib, S);
      for (const p of pages) for (const g of p.glyphs) {
        const x = g.m[4] + Math.max(0, g.m[0] * g.g.w), y = g.m[5];
        if (![...g.m].every(Number.isFinite)) note('NaN', t);
        else if (x > S.pageW + 0.5 || g.m[4] < -2) note(`beside the page ${r % SIZES.length}`, t);
        else if (y > S.pageH || y < -S.lineH) note('below the page', t);
      }
    } catch (e) { note(String((e as Error).stack).split('\n').slice(0, 2).join(' '), t); }
    if (performance.now() - t0 > 2000) note('slow', t);
  }
  expect([...bad]).toEqual([]);
}, 60_000);

it('very long texts and words stay fast', () => {
  for (const t of ['Das ist ein Text mit x^2 und (a+b). '.repeat(2500), 'a'.repeat(20_000), '('.repeat(20_000), '\\frac{'.repeat(1500)]) {
    const t0 = performance.now();
    layout(clean(t, has), lib, SIZES[0]);
    expect(performance.now() - t0).toBeLessThan(8000); // was over a minute
  }
}, 60_000);
