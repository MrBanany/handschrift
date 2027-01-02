import { describe, expect, it } from 'vitest';
import { straighten, zeichnen, type Line } from '../src/sheet/zeichnen';

describe('selbst zeichnen', () => {
  it('pulls a nearly straight line straight, leaves curves and short marks', () => {
    expect(straighten([[10, 10], [30, 10.4], [50, 9.8], [70, 10]])).toEqual([[10, 10], [70, 10]]);
    const bow: [number, number][] = [[10, 10], [40, 20], [70, 10]], tick: [number, number][] = [[1, 1], [2, 1.1], [3, 1]], back: [number, number][] = [[0, 0], [60, 0], [10, 0]];
    for (const p of [bow, tick, back]) expect(straighten(p)).toBe(p);
  });
  it('lines follow their page when pages move or go, and old sheets have none', () => {
    const a = { w: 210 }, b = { w: 210 };
    let sheets = [a, b];
    const pad = zeichnen({ view: null as never, sheets: () => sheets, width: () => 0.5, ink: () => '#000', changed: () => {} });
    const kept: Line[] = [{ page: 0, pts: [[1, 2]], w: 0.5 }, { page: 1, pts: [[3, 4]], w: 0.5 }];
    pad.restore(kept, (n) => sheets[n]);
    expect(pad.keep()).toEqual(kept);
    sheets = [b, a];
    expect(pad.keep().map((l) => l.page)).toEqual([1, 0]);
    sheets = [a];
    expect(pad.keep()).toEqual([kept[0]]);
    pad.undo(); // not the line on the page that is gone
    expect(pad.any).toBe(false);
    sheets = [a, b];
    expect(pad.of(b)).toHaveLength(1);
    pad.restore(undefined, (n) => sheets[n]);
    expect(pad.keep()).toEqual([]);
  });
});
