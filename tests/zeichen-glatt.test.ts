import { describe, expect, it } from 'vitest';
import { SCHOOL, SYMBOLS, curve, symbolVariants } from '../src/glyphstore/symbols';
import type { Variant } from '../src/glyphstore/types';

type Pt = [number, number];
/** Sharpest turn (degrees) and how often a line changes from bending left to bending right. */
function shape(l: Pt[]) {
  let most = 0, flips = 0, side = 0;
  for (let i = 2; i < l.length; i++) {
    const [ax, ay] = [l[i - 1][0] - l[i - 2][0], l[i - 1][1] - l[i - 2][1]], [bx, by] = [l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]], turn = (Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * 180) / Math.PI;
    most = Math.max(most, Math.abs(turn));
    if (Math.abs(turn) > 0.5) { if (side && Math.sign(turn) !== side) flips++; side = Math.sign(turn); }
  }
  return { most, flips };
}

describe('Gezeichnete Zeichen: ein sicherer Strich', () => {
  it('rundet Bögen und lässt Ecken und gerade Linien, wie sie sind', () => {
    for (const k of 'αθσφρΘ∪∩⊂°∞') expect(shape(curve(SYMBOLS[k][0], 0.05)).most, k).toBeLessThan(35); // no kink where two pieces meet
    for (const k of 'σρΘ∪∩⊂°') expect(shape(curve(SYMBOLS[k].at(k === 'Θ' ? 0 : -1)!, 0.05)).flips, k).toBeLessThan(3);
    expect(shape(curve([[0, 0], [1, 0], [1, 1]], 0.1)).most).toBeCloseTo(90);
    expect(shape(curve([[0, 0], [0.5, 0.2], [0.5, 0.2], [1, 0]], 0.1)).most).toBeGreaterThan(40); // given twice: a corner
    expect(curve([[0, 0], [1, 0]], 0.25)).toEqual([[0, 0], [0.25, 0], [0.5, 0], [0.75, 0], [1, 0]]);
    expect(curve([[0.2, -0.5]], 0.1)).toEqual([[0.2, -0.5]]); // a dot
  });

  it('trifft jeden Punkt der Vorlage', () => {
    for (const [k, strokes] of Object.entries(SYMBOLS)) for (const s of strokes) {
      const c = curve(s, 0.1);
      for (const p of s) expect(Math.min(...c.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]))), k).toBeLessThan(1e-9);
    }
  });

  it('neigt griechische Buchstaben mit der Hand, Rechenzeichen nicht; Eigenes bleibt allein', () => {
    const own: Variant = { src: 'pen:α:1', key: 'α', w: 1, h: 1, baseline: 0, entry: null, exit: null, strokeW: 5, alpha: new Uint8Array(1) };
    const up = symbolVariants([own]), lean = symbolVariants([own], 3, 0.3), width = (l: Variant[], k: string) => l.find((v) => v.key === k)!.w;
    expect(width(lean, 'Γ')).toBeGreaterThan(width(up, 'Γ') + 10);
    expect(width(lean, '+')).toBe(width(up, '+'));
    expect(up.some((v) => v.key === 'α')).toBe(false);
    for (const k of SCHOOL) expect(SYMBOLS[k], k).toBeDefined();
  });
});
