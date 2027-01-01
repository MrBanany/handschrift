import { describe, expect, it } from 'vitest';
import { clean } from '../src/renderer/clean';
import { decodePlot, parsePlot, planPlot, PLOT } from '../src/renderer/plot';
import { planRaum } from '../src/renderer/raum';
import { parseStep } from '../src/renderer/steps';

const opts = { width: 180, xh: 2.6, lineH: 10, maxRows: 28 };
const plan = (spec: string) => planPlot(parsePlot(spec)!, opts)!;
const texts = (p: { labels: { text: string }[] }) => p.labels.map((l) => l.text);
const all = () => true;

describe('graphs of the upper school', () => {
  it('numbers the x axis in steps of pi when the range is written in pi', () => {
    expect(texts(plan('sin(x), -pi..2pi'))).toEqual(expect.arrayContaining(['-π', 'π/2', 'π', '3π/2', '2π']));
    expect(texts(plan('sin(x), -3..11')).join()).not.toContain('π'); // 11 is nearly 7π/2
  });
  it('shows marked points large and cuts steep ends', () => {
    const p = plan('x^3-3x, -3..3; H(-1|2); T(1|-2)');
    expect(texts(p)).toEqual(expect.arrayContaining(['5', '-5', 'H(-1|2)', 'T(1|-2)']));
    expect(texts(p)).not.toContain('10');
    expect(texts(plan('x^3-3x, -3..3'))).not.toContain('10'); // found without points too
    expect(texts(plan('x^3, -3..3'))).toContain('20'); // nothing special in it: everything stays
  });
  it('rings at the ends of pieces, none where they meet', () => {
    expect(plan('x^2 für x<1; 3 für x>=1, -2..4').rings!.map((r) => r.full)).toEqual([false, true]);
    expect(plan('x^2 für x<1; x für x>=1, -2..4').rings).toBeUndefined();
  });
  it('draws the normal distribution', () => {
    for (const s of ['Glocke mu=170 sigma=8; Fläche 162..178', 'Normalverteilung: μ=170, σ=8']) expect(texts(plan(s)), s).toEqual(expect.arrayContaining(['154', '162', '170', '178', '186']));
    expect(plan('Glocke mu=0 sigma=1').curves).toHaveLength(1);
  });
});

describe('coordinates in space', () => {
  const raum = (s: string) => planRaum(`raum:${s}`, opts);
  it('draws points, vectors, lines and planes', () => {
    expect(texts(raum('P(2|3|4); O->P')!)).toEqual(expect.arrayContaining(['x₁', 'x₂', 'x₃', 'P(2|3|4)']));
    expect(raum('A(1|0|2); B(3|4|1); A->B')!.axes).toHaveLength(4);
    expect(raum('E: 3x1+2x2+x3=6')!.lines).toHaveLength(3);
    expect(raum('E: 2x+y=4')!.lines).toHaveLength(4); // parallel to x3
    expect(raum('E: x₃=2')!.lines).toHaveLength(4);
    expect(raum('E: x1+x2-x3=0')!.lines).toHaveLength(4);
    expect(raum('E: (1|0|2)+r(2|1|0)+s(-1|0|3)')!.lines).toHaveLength(3);
    expect(raum('g: (1|2|3)+r*(1|0|-1)')!.lines).toHaveLength(1);
  });
  it('keeps everything inside its box', () => {
    for (const s of ['P(2|3|4)', 'P(-3|-2|-4); Q(5|5|5)', 'P(20|30|10)', 'E: 3x1-6x2+x3=5']) {
      const p = raum(s)!;
      expect(p.rows, s).toBeLessThanOrEqual(15);
      for (const q of [...p.axes, ...p.ticks, ...p.lines!].flat()) { expect(q[0]).toBeGreaterThanOrEqual(0); expect(q[0]).toBeLessThanOrEqual(p.width); expect(q[1]).toBeGreaterThanOrEqual(0); expect(q[1]).toBeLessThanOrEqual(p.height); }
    }
  });
  it('what it cannot read is no plan, and it comes through clean() whole', () => {
    for (const s of ['', 'quatsch', 'P(1|2)', 'P(1|2|', 'A->B', 'E: 3x1+y2=', 'E: 0x1=3', 'P(9999|0|0)']) expect(raum(s), s).toBeNull();
    const token = clean('a\n[[raum: P(2|3|4); E: 3x1 + 2x2 + x3 = 6]]\nb', all).split('\n').find((l) => l.startsWith(PLOT[0]))!;
    expect(planRaum(decodePlot(token)!, opts)).not.toBeNull();
  });
});

describe('formulas as chatbots write them', () => {
  it('puts the row steps of Gauß beside the matrix', () => {
    const t = clean('$$\n\\left(\\begin{array}{cc|c} 1 & 1 & 6 \\\\ 2 & -1 & 3 \\end{array}\\right)\n\\begin{array}{l} \\\\ | \\, II - 2 \\cdot I \\end{array}\n$$', all);
    expect(t.split('\n')).toHaveLength(1);
    expect(t).toMatch(/P5/);
    expect(t).toContain('II');
  });
  it('keeps the bar of a point in a table', () => {
    expect(clean('| Punkt | Wert |\n|---|---|\n| H | $(0 \\mid 4)$ |', all)).toContain('(0 | 4)');
  });
  it('writes a label over its arrow, takes the spaces out of \\left( … \\right)', () => {
    expect(clean('A --0,3--> B', all)).toBe('A \u001b0,3\u001c→ B');
    expect(clean('A -->|0,3| B', all)).toBe('A \u001b0,3\u001c→ B');
    expect(clean('a --> b', all)).not.toContain('\u001b');
    expect(clean('$\\left( f(x) - g(x) \\right)$', all)).toBe('(f(x) - g(x))');
  });
  it('takes "=" with a reason over it for an equals sign', () => {
    expect(parseStep(clean('$\\overset{\\text{I.V.}}{=} 2 + 3$', all))?.eq).toBe(0);
  });
});
