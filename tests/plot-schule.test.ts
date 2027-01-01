import { describe, expect, it } from 'vitest';
import { clean } from '../src/renderer/clean';
import { compile, decodePlot, parsePlot, planPlot, PLOT } from '../src/renderer/plot';

const opts = { width: 180, xh: 2.6, lineH: 10, maxRows: 28 };
const plan = (spec: string) => planPlot(parsePlot(spec)!, opts)!;
const viaClean = (block: string) => decodePlot(clean(`a\n${block}\nb`, () => true).split('\n').find((l) => l.startsWith(PLOT[0])) ?? '')!;

describe('school graphs', () => {
  it('reads ranges the way people write them', () => {
    for (const s of ['x^2, -3..3', 'x^2 von -3 bis 3', 'x^2, von -3 bis 3', 'x^2, x ∈ [-3; 3]', 'x^2 für x in [-3, 3]', 'x^2, -3 ≤ x ≤ 3', 'x^2; -3..3', 'x², -3 to 3'])
      expect(parsePlot(s)?.x, s).toEqual([-3, 3]);
    expect(parsePlot('x^2, -1,5..2,5')?.x).toEqual([-1.5, 2.5]);
    expect(parsePlot('x^2, 5..7')).toEqual({ fns: ['x^2'], x: [5, 7] });
    expect(parsePlot('x^2, [-2; 2], [0; 4]')).toEqual({ fns: ['x^2'], x: [-2, 2], y: [0, 4] });
    expect(compile('√x + √(x+5)')!(4)).toBe(5);
  });
  it('marks and labels points, and keeps them in the picture', () => {
    const spec = parsePlot('x^3-3x, -3..3; H(-1|2); T(1|-2)')!;
    expect(spec.points!.map((p) => [p.name, p.x, p.y])).toEqual([['H', -1, 2], ['T', 1, -2]]);
    const p = planPlot(spec, opts)!, names = p.labels.map((l) => l.text);
    expect(names).toContain('H(-1|2)');
    expect(names).toContain('T(1|-2)');
    expect(plan('A(1|1); B(4|3); A->B; A--(1|3)').curves).toHaveLength(0); // no function at all
    expect(plan('A(1|1); B(4|3); A->B; A--(1|3)').lines).toHaveLength(1);
    expect(plan('A(1|1); B(4|3); A->B').axes).toHaveLength(3);
    expect(plan('Vektor (3|2)').axes).toHaveLength(3);
  });
  it('uses whole numbers on the axes and whole boxes of squared paper', () => {
    for (const s of ['x^2, -2..2', 'sin(x), -3..3', 'x^3-3x, -3..3', '0,5x+1, -4..4']) {
      const p = plan(s);
      for (const l of p.labels) if (/\d/.test(l.text)) expect(l.text, s).toMatch(/^-?\d+$/);
      const xs = p.ticks.filter(([a, b]) => a[0] === b[0]).map(([a]) => a[0] - p.origin[0]);
      for (const x of xs) expect(Math.abs(x / 5 - Math.round(x / 5)), s).toBeLessThan(1e-6); // 5 mm boxes
    }
  });
  it('draws dashed lines, a hatched area, pieces and names', () => {
    const base = plan('1/(x-1)+2, -3..5').ticks.length;
    expect(plan('1/(x-1)+2, -3..5; x=1; Asymptote: y=2').ticks.length).toBeGreaterThan(base + 10);
    expect(plan('x^2, -1..3; Fläche 0..2').ticks.length).toBeGreaterThan(plan('x^2, -1..3').ticks.length + 5);
    expect(parsePlot('f(x)=x^2; g(x)=x+2, -2..3; Fläche zwischen -1..2')!.area).toEqual({ a: -1, b: 2, between: true });
    const names = plan('f(x)=x^2; g(x)=x+2, -2..3').labels.map((l) => l.text);
    expect(names).toContain('f');
    expect(names).toContain('g');
    const pw = plan('x^2 für x<1; 2x+1 für x>=1, -2..3');
    expect(pw.curves).toHaveLength(2);
    expect(Math.max(...pw.curves[0].map((q) => q[0]))).toBeLessThanOrEqual(Math.min(...pw.curves[1].map((q) => q[0])));
  });
  it('never throws, and what it cannot read is no plan', () => {
    for (const s of ['H(1|', 'x=; y=', 'Fläche', 'A->', '(1|2|3)', 'x^2 für x<', 'Asymptote: quatsch', '->', ';;;', 'f(x)=', 'x^2, 1..1', 'P(1e9|1e9)', 'x=1'])
      expect(() => { const ps = parsePlot(s); if (ps) planPlot(ps, opts); }, s).not.toThrow();
    expect(parsePlot('x=1')).toBeNull();
    expect(planPlot(parsePlot('Asymptote: quatsch; x')!, opts)).toBeNull();
  });
  it('comes through clean() whole', () => {
    expect(parsePlot(viaClean('[[plot: x^3-3x, -3..3; H(-1|2); T(1|-2)]]'))!.points).toHaveLength(2);
    expect(parsePlot(viaClean('[[plot: A(1|1); B(4|3); A->B]]'))!.arrows).toHaveLength(1);
    expect(planPlot(parsePlot(viaClean('[[plot: x^2 für x<=1; 2x-1 für x>1, x ∈ [-2; 3]]]'))!, opts)!.curves).toHaveLength(2);
    expect(clean('[[plot: x^2, [-2; 2]]]', () => true)).not.toContain(']');
  });
});
