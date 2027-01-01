import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { SUB, SUP, clean } from '../src/renderer/clean';
import { flat } from '../src/renderer/latex';
import { MM, XH } from '../src/template/layout';
import { inkX, inkY, layout, type Page, type Placed, type Settings } from '../src/renderer/layout';

// Bars and arrows over letters, limits, matrices, cases, binom: nothing may get lost, and each mark stands where it belongs.
const R = String.raw, all = () => true, SEEDS = [1, 2, 3, 7, 23, 99];
const S: Settings = { xh: 2.6, lineH: 8.7, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 1 };
const X = XH * MM; // one x-height in glyph px
/** 1.4 x-heights tall, like a capital; a tall H, a g that hangs down. */
const glyph = (key: string, i: number): GlyphMeta => { const up = key === 'H' ? 1.9 : key === 'g' ? 1 : 1.4, down = key === 'g' ? 0.6 : 0.05; return { src: `${key}-${i}`, key, w: 0.8 * X, h: (up + down) * X, baseline: up * X, strokeW: 3, entry: null, exit: null }; };
const CONTROL = /[\u0001-\u001f\uf700-\uf7ff∣]/;
const write = (src: string, s: Partial<Settings> = {}) => {
  const text = clean(src, all), chars = new Set([...text, ...flat(text)].filter((c) => !/\s/.test(c) && !CONTROL.test(c)));
  const res = layout(text, new Map([...chars].map((c) => [c, [glyph(c, 0), glyph(c, 1)]])), { ...S, ...s });
  expect([...res.missing].join(''), src).toBe(''); // a marker that reaches the pen would be a missing character
  for (const p of res.pages) for (const l of p.lines) expect(l.text).not.toMatch(CONTROL);
  return res.pages;
};
const keys = (pages: Page[]) => pages.flatMap((p) => p.glyphs.map(({ g }) => g.key)).sort().join('');
const sorted = (x: string) => [...x.replace(/\s/g, '')].sort().join('');
const box = ({ g, m }: Placed) => { const [l, r] = inkX(g, m), [t, b] = inkY(g, m); return { l, r, t, b, k: m[3] }; };
const at = (p: Page, key: string, n = 0) => box(p.glyphs.filter((x) => x.g.key === key)[n]);
const strokes = (p: Page) => p.connectors.map((c) => { const xs = c.p.map((q) => q[0]), ys = c.p.map((q) => q[1]); return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) }; });

/** LaTeX -> every character that has to stand on the paper (bars, arrows and brackets are pen strokes). */
const CASES: [string, string][] = [
  [R`P(\overline{A})`, 'P(A)'], [R`\bar{x}`, 'x'], [R`\bar x + \vec a`, 'x+a'], [R`\overline{A \cap B}`, 'A∩B'], [R`0{,}\overline{3}`, '0,3'], [R`\overline{\text{AB}}`, 'AB'],
  [R`|\vec{a}| \cdot \overrightarrow{AB}`, '|a|·AB'], [R`\hat{p}\,\dot{x}\,\ddot{y}\,\tilde{z}`, 'pxyz'], [R`\vec{a}^2 + \bar{x}_1`, 'a²+x₁'],
  [R`\int_{0}^{2} x\,dx`, '∫02xdx'], [R`\int_0^\infty x`, '∫0∞x'], [R`\int^2_0 x`, '∫02x'], [R`\int_{0}^{\frac{\pi}{2}} x`, '∫0π2x'], [R`\int_0^\frac{1}{2} x`, '∫012x'], [R`\int_C F`, '∫CF'], ['∫_0^10 x', '∫010x'],
  [R`\sum_{i=1}^{n} x_i`, 'Σi=1nxᵢ'], [R`\lim_{x \to 0} f(x)`, 'limx→0f(x)'], [R`\lim\limits_{n\to\infty} a`, 'limn→∞a'],
  [R`[F(x)]_a^b`, '[F(x)]ab'], [R`\left[x^3\right]_{-1}^{2}`, '[x³]-12'], [R`\left.\frac{x}{2}\right|_0^1`, 'x201'], [R`f(x)\Big|_{x=1}`, 'f(x)x=1'],
  [R`\begin{pmatrix}1\\-2\\3\end{pmatrix}`, '1-23'], [R`\begin{bmatrix} 1 & 2 \\[4pt] 3 & 4 \end{bmatrix}`, '1234'], [R`\begin{vmatrix} a & b \\ c & d \end{vmatrix}`, 'abcd'],
  [R`\left(\begin{array}{cc|c} 1 & 2 & 3 \\ 4 & 5 & 6 \end{array}\right)`, '123456'], [R`\left\{\begin{aligned} x + y &= 3 \\ x - y &= 1 \end{aligned}\right.`, 'x+y=3x-y=1'],
  [R`f = \begin{cases} x^2 & \text{für } x < 0 \\ 2x & \text{sonst} \end{cases}`, 'f=x²fürx<02xsonst'], [R`\binom{n}{k}`, 'nk'],
  [R`\frac{\vec{a} \cdot \vec{b}}{|\vec{a}|}`, 'a·b|a|'], [R`\sqrt{\frac{1}{n}\sum_{i=1}^{n}(x_i - \bar{x})^2}`, '1nΣi=1n(xᵢ-x)²'], [R`\frac{\int_0^1 x}{\begin{pmatrix} 1 \\ 2 \end{pmatrix}}`, '∫01x12'],
  [R`\begin{pmatrix} \frac{1}{2} & \sqrt{3} \\ \vec{a} & \begin{pmatrix} 4 \\ 5 \end{pmatrix} \end{pmatrix}`, '123a45'], [R`\overline{|z|}`, '|z|'],
  [R`\underbrace{a + b}_{= c} + d`, 'a+b=c+d'], [R`\underbrace{a}`, 'a'], [R`\overbrace{a}^{b}`, 'ab'], [R`\overset{!}{=}`, '!='], [R`A \xrightarrow{\vec{F}} B`, 'AFB'],
];

describe('Formeln: Inhalt', () => {
  it.each(CASES)('%s: jedes Zeichen steht auf dem Papier', (tex, want) => {
    for (const seed of SEEDS) expect(keys(write(`$${tex}$`, { seed }))).toBe(sorted(want));
    expect(keys(write(`**Fett** $${tex}$`))).toBe(sorted(want + 'Fett'));
  });
  it('in Tabelle, Karte, Merkkasten und neben a) b) geht auch nichts verloren', () => {
    for (const [tex, want] of CASES.filter(([t]) => !/\\xright|^\|/.test(t))) {
      expect(keys(write(`| G | H |\n|---|---|\n| J | $${tex}$ |`)), tex).toBe(sorted(want + 'GHJ'));
      expect(keys(write(`Karteikarte: G $${tex}$\nAntwort: $${tex}$`)), tex).toBe(sorted(want + want + 'G'));
      expect(keys(write(`a) $${tex} = 1$\n\nb) $${tex} = 1$`)), tex).toBe(sorted(want + want + 'a)b)=1=1'));
    }
  });
  it('in Mindmap und Schaubild steht es in Worten, ohne Steuerzeichen', () => {
    const text = (src: string) => write(src)[0].lines.map((l) => l.text).join(' ');
    expect(text(R`Ablauf: $\bar{x}$ -> $\vec{a}$ -> $\binom{n}{k}$`)).toBe('x quer / Vektor a / (n über k)');
    expect(text(`Mindmap: Summe\n- $\\sum_{i=1}^{n} i$\n- $\\int_0^1 x$`)).toMatch(/Σ\(i=1 bis n\) i.*∫ von 0 bis 1: x/);
  });
  it('was breiter ist als die Zeile, wird lesbarer Text', () => {
    const long = Array.from({ length: 30 }, (_, i) => `a${i}`).join(' & '), [p] = write(`$\\begin{pmatrix} ${long} \\\\ ${long} \\end{pmatrix}$`);
    expect(p.lines.map((l) => l.text).join(' ')).toMatch(/^\(a0 a1 .* a29; a0 .* a29\)$/);
  });
  it('lässt gewöhnlichen Text mit _ ^ | ] in Ruhe', () => {
    for (const t of ['arr[0]_x', 'a|_b', 'snake_case', '[a] und |x|']) expect(clean(t, all)).not.toMatch(/[\uf700-\uf7ff]/);
    expect(clean('| _a_ | b |\n|---|---|\n|_c_| d |', all).match(/\uf707/g)).toHaveLength(2);
  });
});

describe('Formeln: Platz', () => {
  it('der Strich steht über A und nicht über P, auch über mehreren Zeichen', () => {
    for (const seed of SEEDS) {
      const [p] = write(R`$P(\overline{A \cap B}) = P(C)$`, { seed }), a = at(p, 'A'), b = at(p, 'B'), [bar, ...rest] = strokes(p);
      expect(rest).toHaveLength(0);
      expect(bar.b).toBeLessThan(Math.min(a.t, b.t));
      expect(bar.b).toBeGreaterThan(a.t - S.xh);
      expect(bar.l).toBeLessThan(a.l + 0.3 * S.xh);
      expect(bar.r).toBeGreaterThan(b.r - 0.3 * S.xh);
      expect(bar.l).toBeGreaterThan(at(p, 'P').r);
      expect(bar.r).toBeLessThan(at(p, 'C').l);
    }
  });
  it('der Pfeil steht über dem Buchstaben, seine Spitze rechts', () => {
    for (const seed of SEEDS) {
      const [p] = write(R`$F = \vec{a}$`, { seed }), a = at(p, 'a'), s = strokes(p);
      expect(s).toHaveLength(3); // shaft and two barbs
      for (const x of s) { expect(x.b).toBeLessThan(a.t); expect(x.l).toBeGreaterThan(at(p, '=').r); }
      for (const barb of s.slice(1)) expect(barb.r).toBeGreaterThan((a.l + a.r) / 2);
    }
  });
  it('Grenzen sind klein, stehen unten und oben und berühren nichts', () => {
    for (const seed of SEEDS) for (const [tex, sign] of [[R`\int_{3}^{7} x`, '∫'], [R`\sum_{3}^{7} x`, 'Σ'], [R`[x]_3^7`, ']']]) {
      const [p] = write(`$${tex}$`, { seed }), g = at(p, sign), lo = at(p, '3'), up = at(p, '7'), x = at(p, 'x');
      for (const k of [lo.k, up.k]) expect(k).toBeLessThan(0.75 * x.k);
      expect(up.b).toBeLessThan(lo.t);
      expect(up.t).toBeLessThan(g.t + 0.2 * S.xh);
      expect(lo.b).toBeGreaterThan(g.b);
      const b = p.glyphs.map(box);
      b.forEach((c, i) => b.slice(i + 1).forEach((d) => expect(c.r <= d.l || d.r <= c.l || c.b <= d.t || d.b <= c.t || (sign === '∫' && (c.k === g.k || d.k === g.k)), `${tex} ${seed}`).toBe(true))); // the sign's box is wider than its slanted stroke
    }
  });
  it('Spaltenvektor: Zahlen untereinander, die Klammern außen und so hoch wie alle', () => {
    for (const seed of SEEDS) {
      const [p] = write(R`$v = \begin{pmatrix}1\\2\\3\end{pmatrix}$`, { seed }), [a, b, c] = ['1', '2', '3'].map((k) => at(p, k)), [l, r] = strokes(p);
      expect(a.b).toBeLessThan(b.b); expect(b.b).toBeLessThan(c.b);
      expect(b.t).toBeGreaterThan(a.b - 0.2 * S.xh); expect(c.t).toBeGreaterThan(b.b - 0.2 * S.xh);
      expect(l.r).toBeLessThan(a.l + 0.1); expect(r.l).toBeGreaterThan(a.r - 0.1);
      for (const s of [l, r]) { expect(s.t).toBeLessThan(a.t + 0.3); expect(s.b).toBeGreaterThan(c.b - 0.3); }
    }
  });
  it('hohe Formeln lassen die Zeilen darüber und darunter frei', () => {
    const tall = [R`\begin{pmatrix}1\\2\\3\\4\\5\\6\\1\\2\end{pmatrix}`, R`\sum_{1}^{2} 3`, R`\sqrt{\int_1^2 3}`, R`\frac{\begin{pmatrix}1\\2\end{pmatrix}}{3}`];
    for (const seed of SEEDS) for (const a of tall) for (const b of tall) {
      const [p] = write(`MMM\n$${a}$\n$${b.replace(/\d/g, (d) => 'tuvwxyz'[+d])}$\nNNN`, { seed });
      const part = (re: RegExp) => p.glyphs.filter((g) => re.test(g.g.key)).map(box);
      const order = [part(/M/), part(/\d/), part(/[t-z]/), part(/N/)];
      for (let i = 1; i < 4; i++) expect(Math.max(...order[i - 1].map((x) => x.b)), `${a} ${b} ${seed}`).toBeLessThan(Math.min(...order[i].map((x) => x.t)) + 0.3 * S.xh);
    }
  });
  it('der Strich über A verschmilzt nicht mit der Unterstreichung in der Zeile darüber', () => {
    for (const seed of SEEDS) for (const head of ['## MgMg', '**MgMg**']) for (const lineH of [8, 8.7]) {
      const [p] = write(`${head}\n$\\overline{H}$`, { seed, lineH }), s = strokes(p).sort((a, b) => a.t - b.t); // the underline (in pieces around a g), then the bar
      expect(s.at(-1)!.b).toBeLessThan(at(p, 'H').t);
      expect(s.at(-1)!.t - s.at(-2)!.b).toBeGreaterThan(0.1 * S.xh);
    }
  });
  it('eine hohe Matrix unten auf der Seite wandert mit ihrer Zeile auf die nächste', () => {
    const margin = 18; // the last line then stands right on the bottom margin
    for (let n = 20; n < 34; n++) {
      const pages = write(`${'M\n'.repeat(n)}\n$A = \\begin{pmatrix}${[1, 2, 3, 4, 5, 6, 7, 'b', 'c', 'd', 8].join('\\\\')}\\end{pmatrix}$`, { margin }), p = pages.find((x) => x.glyphs.some((g) => g.g.key === '8'))!;
      expect(p.glyphs.some((g) => g.g.key === 'A') && p.glyphs.some((g) => g.g.key === '1')).toBe(true);
      expect(at(p, '8').b).toBeLessThan(S.pageH - 0.35 * margin);
      expect(at(p, '1').t).toBeGreaterThan(0.35 * margin);
    }
  });
  it('nichts läuft über den Rand, auf jedem Papier, auch ganz unten auf der Seite und in Tabellen', () => {
    const line = CASES.map(([t]) => `$${t}$`), many = line.join(' ') + '\n' + line.join('\n') + '\n' + line.map((l) => `Wort und ${l}`).join(' ')
      + '\n\n| A | B |\n|---|---|\n' + line.filter((l) => !l.startsWith('$|')).map((l) => `| x | ${l} |`).join('\n');
    for (const [pageW, pageH] of [[210, 297], [148, 210], [297, 210]]) for (const lineH of [6.4, 12]) for (const seed of SEEDS.slice(0, 3)) {
      for (const p of write(many, { pageW, pageH, lineH, xh: 0.3 * lineH, seed })) for (const b of [...p.glyphs.map(box), ...strokes(p)]) {
        const where = `${pageW}x${pageH} ${lineH} ${seed}`;
        expect(b.l, where).toBeGreaterThan(5); expect(b.t, where).toBeGreaterThan(2);
        expect(b.r, where).toBeLessThan(pageW - 5); expect(b.b, where).toBeLessThan(pageH - 2);
      }
    }
  }, 30_000);
});

it('hochgestellte Ziffern bleiben neben den neuen Formeln, was sie waren', () => {
  expect(clean(R`$\vec{a}^2$`, all).endsWith(SUP[2])).toBe(true);
  expect(clean(R`$\bar{x}_{12}$`, all).endsWith(SUB[1] + SUB[2])).toBe(true);
});
