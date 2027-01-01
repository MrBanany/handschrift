import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { SYMBOLS } from '../src/glyphstore/symbols';
import { SUB, SUB_LETTERS, SUP, SUP_LETTERS, clean } from '../src/renderer/clean';
import { inkX, inkY, layout, type Settings } from '../src/renderer/layout';
import { breakRank, parseStep } from '../src/renderer/steps';

const extra = new Set([...SUP, ...SUB, '⁺', '⁻', ...Object.values(SUP_LETTERS), ...Object.values(SUB_LETTERS), ...Object.keys(SYMBOLS), '–', '€', '|']);
const has = (ch: string) => extra.has(ch) || /[\p{L}\p{N} .,:;!?'"\-()/+*=%&@•[\]]/u.test(ch);
/** About as tall as the real sign: an x-height is 40 px here, a digit 1.4 of them. */
const glyph = (key: string): GlyphMeta => {
  const small = [...SUP, ...SUB].includes(key), h = small ? 30 : /[acemnorsuvwxz]/.test(key) ? 45 : /[=+\-·:]/.test(key) ? 25 : 62;
  return { src: `${key}-0`, key, w: small ? 20 : 34, h, baseline: /[=+\-·:]/.test(key) ? 35 : /[gpqy]/.test(key) ? 42 : h, strokeW: 5 } as GlyphMeta;
};
const A4: Settings = { xh: 2.6, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.2, seed: 7 };
const run = (text: string, s: Partial<Settings> = {}) => {
  const out = clean(text, has), lib = new Map([...new Set([...out].filter((c) => !/[\s\u0001-\u001f\uF700-\uF7FF]/.test(c)))].map((c) => [c, [glyph(c), { ...glyph(c), src: `${c}-1` }]]));
  return layout(out, lib, { ...A4, ...s }).pages;
};
const left = (pages: ReturnType<typeof run>, key: string) => pages.flatMap((p) => p.glyphs.filter((g) => g.g.key === key).map((g) => inkX(g.g, g.m)[0]));
const spread = (a: number[]) => Math.max(...a) - Math.min(...a);

/** What chatbots answer to typical maths homework. */
const WEGE: Record<string, string> = {
  linear: '$$\\begin{aligned}\n5x - 7 &= 2x + 8 && | -2x \\\\\n3x - 7 &= 8 && | +7 \\\\\n3x &= 15 && | :3 \\\\\nx &= 5\n\\end{aligned}$$',
  pq: '$x^2 - 6x + 5 = 0$\n\n$$x_{1,2} = -\\frac{p}{2} \\pm \\sqrt{\\left(\\frac{p}{2}\\right)^2 - q}$$\n$$x_{1,2} = 3 \\pm \\sqrt{9 - 5}$$\n$$x_1 = 5, \\quad x_2 = 1$$',
  mitternacht: '$$x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} = \\frac{6 \\pm \\sqrt{36 - 20}}{2} = \\frac{6 \\pm 4}{2}$$\n$$x_1 = \\frac{10}{2} = 5$$',
  lgs: 'I: $2x + y = 7$\nII: $x - y = 2$\n\nI + II: $3x = 9 \\quad | :3$\n$x = 3$\n\n$$\\boxed{x = 3, \\; y = 1}$$',
  ableitung: "$f(x) = 3x^4 - 2x^2 + 5x - 1$\n$f'(x) = 12x^3 - 4x + 5$\n$f''(x) = 36x^2 - 4$",
  kurve: '**Extrempunkte:**\n$$\\begin{aligned}\n3x^2 - 3 &= 0 \\quad | +3 \\\\\n\\Leftrightarrow 3x^2 &= 3 \\quad | :3 \\\\\n\\Leftrightarrow x^2 &= 1 \\quad | \\sqrt{\\phantom{x}} \\\\\n\\Leftrightarrow x &= \\pm 1\n\\end{aligned}$$',
  integral: '$$\\int_0^2 (3x^2 + 2x) \\, dx = \\left[ x^3 + x^2 \\right]_0^2 = (8 + 4) - (0 + 0) = 12$$',
  prozent: '$W = \\frac{G \\cdot p}{100} = \\frac{250 \\cdot 12}{100} = 30$',
  dreisatz: '3 kg = 7,50 € | :3\n1 kg = 2,50 € | ·5\n5 kg = 12,50 €',
  brueche: 'a) $\\frac{1}{2} + \\frac{1}{3} = \\frac{3}{6} + \\frac{2}{6} = \\frac{5}{6}$\nb) $\\frac{3}{4} \\cdot \\frac{2}{5} = \\frac{6}{20} = \\frac{3}{10}$\nc) $\\frac{2}{3} : \\frac{4}{9} = \\frac{18}{12} = \\frac{3}{2}$',
  potenzen: '$$\\begin{aligned}\n\\frac{a^5 \\cdot a^3}{a^2} &= \\frac{a^{8}}{a^2} \\\\\n&= a^{8-2} \\\\\n&= a^6\n\\end{aligned}$$',
  vektoren: '$$\\vec{AB} = \\begin{pmatrix} 4 \\\\ 1 \\\\ 3 \\end{pmatrix} - \\begin{pmatrix} 1 \\\\ 2 \\\\ 1 \\end{pmatrix} = \\begin{pmatrix} 3 \\\\ -1 \\\\ 2 \\end{pmatrix}$$\n$$|\\vec{AB}| = \\sqrt{3^2 + (-1)^2 + 2^2} = \\sqrt{14} \\approx 3,74$$',
  stochastik: '$$P(X = 2) = \\binom{5}{2} \\cdot 0{,}3^2 \\cdot 0{,}7^3 = 10 \\cdot 0{,}09 \\cdot 0{,}343 \\approx 0{,}3087$$',
  text: 'x = Alter von Ben\n$$\\begin{aligned}\nx + (x + 3) &= 27 \\\\\n2x + 3 &= 27 \\quad | -3 \\\\\n2x &= 24 \\quad | :2 \\\\\nx &= 12\n\\end{aligned}$$\n**Antwort:** Ben ist 12 Jahre alt.',
  lang: '$$A = 2 \\cdot (3a + 4b) + 5 \\cdot (2a - b) - 3 \\cdot (a + 2b) + 7a - 12b + 4 \\cdot (a - b) = 24a - 7b - 4b = 24a - 11b$$',
  // class 9 and 10, as chatbots write them without any instructions
  additionsverfahren: '\\[\n\\begin{aligned}\n\\text{I:}\\quad & 2x + 3y = 12 \\\\\n\\text{II:}\\quad & 4x - 3y = 6\n\\end{aligned}\n\\]\n\n\\[\n\\begin{aligned}\n\\text{I + II:}\\quad 6x &= 18 \\quad |:6 \\\\\nx &= 3\n\\end{aligned}\n\\]',
  cases: '$$\\begin{cases} 2x + y = 7 \\\\ x - y = 2 \\end{cases}$$\n\nText',
  einzeln: '\\[\n2x + (3x - 2) = 8\n\\]\n\n\\[\n5x - 2 = 8 \\quad | +2\n\\]\n\n\\[\n5x = 10 \\quad | :5\n\\]\n\n\\[\nx = 2\n\\]',
  scheitel: '\\[\n\\begin{aligned}\nf(x) &= 2\\left[(x-3)^2 - 9\\right] + 14 \\\\\n&= 2(x-3)^2 - 18 + 14 \\\\\n&= 2(x-3)^2 - 4\n\\end{aligned}\n\\]',
  bruchgleichung: '\\[\n\\begin{aligned}\n\\frac{3}{x-2} &= \\frac{5}{x+4} && \\mid \\cdot (x-2)(x+4) \\\\[6pt]\n3(x+4) &= 5(x-2) \\\\\n3x + 12 &= 5x - 10 && \\mid -3x\n\\end{aligned}\n\\]',
  wurzeln: '**a)** \\( \\sqrt{50} = \\sqrt{25 \\cdot 2} = 5\\sqrt{2} \\)\n\n**b)** \\( \\frac{6}{\\sqrt{3}} = \\frac{6 \\cdot \\sqrt{3}}{\\sqrt{3} \\cdot \\sqrt{3}} = 2\\sqrt{3} \\)',
  sinussatz: '$$\\frac{a}{\\sin(\\alpha)} = \\frac{b}{\\sin(\\beta)} \\quad | \\cdot \\sin(\\alpha)$$\n\n$$a = \\frac{b \\cdot \\sin(\\alpha)}{\\sin(\\beta)} = \\frac{7 \\cdot \\sin(40^\\circ)}{\\sin(65^\\circ)} \\approx 4{,}96\\,\\text{cm}$$',
  logarithmus: '\\[\n\\begin{aligned}\n4000 &= 2000 \\cdot 1{,}03^n && | :2000 \\\\\n2 &= 1{,}03^n && |\\log \\\\\n\\log(2) &= n \\cdot \\log(1{,}03) && | :\\log(1{,}03) \\\\\nn &= \\frac{\\log(2)}{\\log(1{,}03)} \\approx 23{,}4\n\\end{aligned}\n\\]',
  kegel: '\\[\nV = \\frac{1}{3} \\pi r^2 h = \\frac{1}{3} \\cdot \\pi \\cdot 4^2 \\cdot 9 \\approx 150{,}8 \\text{ cm}^3\n\\]',
  pfadregel: '\\[\n\\begin{aligned}\nP(\\text{RR}) &= \\frac{3}{5} \\cdot \\frac{2}{4} = \\frac{6}{20} = \\frac{3}{10} \\\\\nP(\\text{RB}) &= \\frac{3}{5} \\cdot \\frac{2}{4} = \\frac{3}{10}\n\\end{aligned}\n\\]',
  wertetabelle: '| x | -3 | -2 | -1 | 0 | 1 | 2 | 3 |\n|---|---|---|---|---|---|---|---|\n| y | 9 | 4 | 1 | 0 | 1 | 4 | 9 |',
};

describe('calculation steps', () => {
  it('equals signs stand exactly under each other, the operations in a column behind them', () => {
    const p = run(WEGE.linear);
    expect(left(p, '=')).toHaveLength(4);
    expect(spread(left(p, '='))).toBeLessThan(0.8);
    expect(left(p, '|')).toHaveLength(3);
    expect(spread(left(p, '|'))).toBeLessThan(0.8);
    expect(Math.min(...left(p, '|'))).toBeGreaterThan(Math.max(...left(p, '8')) + 2);
    expect(spread(left(run(WEGE.ableitung), '='))).toBeLessThan(0.8);
    expect(spread(left(run(WEGE.kurve), '='))).toBeLessThan(0.8); // the arrows stand in front, each step on its own line
  });
  it('knows a step from a sentence', () => {
    expect(parseStep('Also ist die Lösung x = 5')).toBeNull();
    expect(parseStep('x = Alter von Ben')).toBeNull();
    expect(parseStep('• x = 5')).toBeNull();
    expect(parseStep('name = "Anna"')).toBeNull();
    expect(parseStep('P(X = 2) = 0,3')!.eq).toBe(3);
    expect(parseStep('|x - 3| = 5')).toMatchObject({ eq: 3, op: 5 });
    expect(parseStep('I + II: 3x = 9 | :3')).toMatchObject({ start: 3, eq: 4, op: 6 });
    expect(parseStep('12 : 3 = 4')!.start).toBe(0);
    expect(parseStep('a) x=5')).toMatchObject({ tokens: ['a)', 'x', '=', '5'], start: 1, eq: 2 });
  });
  it('breaks only before = + - ·, never inside a bracket or after a sign', () => {
    const p = parseStep('A = -2 · (3a + 4b) + 5 = - 7')!;
    expect(p.tokens.map((_, k) => breakRank(p, k))).toEqual([0, 0, 0, 1, 0, 0, 0, 2, 0, 3, 0, 0]);
  });
  it('\\underline{\\underline{…}}: the result is underlined twice', () => {
    const n = (t: string) => run(t)[0].connectors.length;
    expect(n('$\\underline{\\underline{x = 5}}$')).toBe(n('$x = 5$') + 2);
  });
  it('a heading, the task below it and its first step stay on one page', () => {
    for (let n = 15; n < 30; n++) {
      const pages = run(`${Array(n).fill('Text').join('\n')}\n\n## Aufgabe\nBerechne\n$q = 5$`);
      const on = (k: string) => pages.findIndex((p) => p.glyphs.some((g) => g.g.key === k));
      expect([n, on('A'), on('B')]).toEqual([n, on('q'), on('q')]);
    }
  });
  it('steps in formulas of their own stand right below each other', () => {
    const ys = (t: string) => run(t)[0].glyphs.filter((g) => g.g.key === '=').map((g) => inkY(g.g, g.m)[0]);
    const y = ys(WEGE.einzeln);
    expect(y).toHaveLength(4);
    for (let k = 1; k < 4; k++) expect(y[k] - y[k - 1]).toBeLessThan(1.3 * A4.lineH);
    const two = ys('3x = 9 | :3\nx = 3\n\n2y = 4 | :2\ny = 2'); // two calculations stay apart
    expect(two[2] - two[1]).toBeGreaterThan(1.7 * A4.lineH);
  });
  it('a short calculation stays on one page, together with the line that leads to it', () => {
    for (let n = 10; n < 30; n++) {
      const pages = run(`${Array(n).fill('Text').join('\n')}\n\nBerechne:\n\n${WEGE.linear}`);
      const on = pages.flatMap((p, k) => p.glyphs.filter((g) => '=B'.includes(g.g.key)).map(() => k));
      expect([n, new Set(on).size]).toEqual([n, 1]);
    }
  });
  it('program code is not lined up', () => {
    const p = run('x = 5\nergebnis = 3 * x + 2\nprint(ergebnis)');
    expect(spread(left(p, '='))).toBeGreaterThan(5);
  });
  it('the operation stands behind its own line, however long the next one is', () => {
    const p = run(WEGE.sinussatz);
    expect(left(p, '|')[0] - left(p, '=')[0]).toBeLessThan(35);
  });
  it('what chatbots write: bars of an array, two equations in one formula, 2 \\pi r, a wide value table, a drawn tree', () => {
    const c = (t: string) => clean(t, has);
    expect(c('$$\\begin{array}{rcl|l}\n3x & = & 16 & \\cdot 2 \\\\\n6x & = & 32 &\n\\end{array}$$')).toBe('3x = 16 | · 2\n6x = 32');
    expect(c('$$x_1 = 4 + 2 = 6 \\qquad x_2 = 4 - 2 = 2$$')).toBe('x₁ = 4 + 2 = 6\nx₂ = 4 - 2 = 2');
    expect(c('$$x_1 + x_2 = -p \\qquad \\text{und} \\qquad x_1 \\cdot x_2 = q$$')).not.toContain('\n');
    expect(c('\\(U = 2 \\pi r\\)')).toBe('U = 2πr');
    expect(c('$V = \\pi r^2 h$')).toBe('V = πr²h');
    expect(c(WEGE.wertetabelle)).toContain('\uF707');
    expect(c('Baum:\n├── R (3/5)\n│   ├── R (2/4)\n│   └── B (2/4)\n└── B (2/5)')).not.toMatch(/[│├└─]/);
    const words = run('Bestimme die Nullstellen der Funktion mit c = -5 und b = 7 und c = -5 und b = 7 und c = -5')[0].lines.map((l) => l.text);
    for (const l of words) expect(l).not.toMatch(/=$/);
  });
});

describe('nothing sticks out or overlaps, whatever the width', () => {
  for (const [name, text] of Object.entries(WEGE)) it(name, () => {
    const bad = new Set<string>();
    for (let pageW = 90; pageW <= 297; pageW += 9) for (const seed of [1, 2]) {
      const margin = pageW < 130 ? 8 : 15;
      for (const page of run(text, { pageW, pageH: 200, margin, seed })) {
        const ink = page.glyphs.map((g) => ({ k: g.g.key, x: inkX(g.g, g.m), y: inkY(g.g, g.m) }));
        for (const [i, a] of ink.entries()) {
          if (a.x[1] > pageW - margin / 2 || a.x[0] < margin / 2 || a.y[1] > 200) bad.add(`${pageW}: ${a.k} off the page`);
          for (const b of ink.slice(i + 1)) {
            const dx = Math.min(a.x[1], b.x[1]) - Math.max(a.x[0], b.x[0]), dy = Math.min(a.y[1], b.y[1]) - Math.max(a.y[0], b.y[0]);
            if (dx > 0.5 && dy > 0.5 && a.k !== '∫') bad.add(`${pageW}: ${a.k} on ${b.k}`);
          }
        }
      }
    }
    expect([...bad]).toEqual([]);
  });
});
