import { describe, expect, it } from 'vitest';
import { planFigur } from '../src/renderer/figur';

const o = { width: 180, xh: 3, lineH: 8, maxRows: 30, wordGap: 1, measure: (t: string) => t.length * 2.5 };

describe('Skizzen', () => {
  it('Wörter einer Beschriftung hängen aneinander', () => {
    const p = planFigur('kreis d=6 cm', o)!;
    expect(p.labels.filter((l) => l.after !== undefined).map((l) => l.text)).toEqual(['=', '6', 'cm']);
  });
  it('Pfeile sind so lang wie die Kräfte groß', () => {
    const p = planFigur('kräfte Punkt, F_Z=30N rechts, F_R=10N links', o)!;
    const [a, b] = p.axes.map(([u, v]) => Math.hypot(v[0] - u[0], v[1] - u[1]));
    expect(a / b).toBeCloseTo(3);
  });
});
