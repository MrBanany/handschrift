import { describe, expect, it } from 'vitest';
import type { Variant } from '../src/glyphstore/types';
import { derive, isDerived, settle } from '../src/scan/derive';
import { analyze, components } from '../src/segmentation/analyze';
import { SINGLES, SYMBOL_KEYS } from '../src/template/layout';

/** A sample drawn with a round 5 px pen; points in px, y from the baseline (up is negative), x-height 50. */
function pen(key: string, nr: number, lines: number[][][], extra: Partial<Variant> = {}): Variant {
  const w = 110, h = 220, B = 150, alpha = new Uint8Array(w * h);
  for (const l of lines) for (let k = 0; k < l.length; k++) {
    const [ax, ay] = l[Math.max(0, k - 1)], [bx, by] = l[k], dx = bx - ax, dy = by - ay;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - B - ay) * dy) / (dx * dx + dy * dy || 1)));
      alpha[y * w + x] = Math.max(alpha[y * w + x], 255 * Math.max(0, Math.min(1, 3 - Math.hypot(x - ax - t * dx, y - B - ay - t * dy))));
    }
  }
  return { src: `scan:t:${key}:${nr}`, key, w, h, alpha, baseline: B, ...analyze(alpha, w, h, B), ...extra };
}
const A = [[60, -48], [30, -48], [20, -20], [35, 0], [60, -20], [60, -48], [62, -5], [80, -2]], U = [[20, -50], [22, -10], [40, 0], [60, -15], [60, -50], [62, -5], [80, 0]], BIG = [[10, 0], [40, -90], [70, 0]];
const dots = (x: number, y: number, gap = 24) => [[[x - gap / 2, y]], [[x + gap / 2, y]]];
const letters = [0, 1].flatMap((n) => [pen('a', n, [A]), pen('u', n, [U]), pen('A', n, [BIG]), pen('i', n, [[[30, -50], [30, 0]], [[33, -72]]]), pen('.', n, [[[30, -3]]]), pen(',', n, [[[32, -4], [26, 12]]]), pen('-', n, [[[20, -28 - n], [50, -28 - n]]]), pen('(', n, [[[45, -90], [25, -40], [40, 15]]])]);

/** Separate pieces, top one first: middle and size, y from the baseline. */
const look = (v: Variant) => components(v.alpha.map((a) => (a >= 128 ? 1 : 0)), v.w, v.h).comps.map((c) => ({ x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2 - v.baseline, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 })).sort((a, b) => a.y - b.y || a.x - b.x);
const of = (vs: Variant[], key: string) => vs.filter((v) => v.key === key);

describe('Fehlende Zeichen zusammensetzen', () => {
  it('setzt ä aus a und den Punkten von ü zusammen, Grundlinie und Anschlüsse bleiben', () => {
    const cut = pen('a', 2, [A], { cut: 'lr', entry: { x: 20, y: 130, dx: 1, dy: 0, w: 5 }, exit: { x: 80, y: 148, dx: 1, dy: 0, w: 5 } });
    const got = of(derive([...letters, cut, pen('ü', 0, [U, ...dots(44, -74)])]), 'ä');
    expect(got.length).toBe(3);
    for (const v of got) {
      const [l, r, body] = look(v);
      expect(r.x - l.x).toBe(24);
      expect(Math.abs((l.y + r.y) / 2 + 72)).toBeLessThan(2); // as far above the a as above the u, which is 2 px taller
      expect(body.y + (body.h - 1) / 2).toBeCloseTo(2, 0); // sits on the line like the a
    }
    const v = got.find((x) => x.cut)!, body = look(v)[2], was = look(cut)[0];
    expect(v.cut).toBe('lr');
    expect([v.entry!.x - body.x, v.entry!.y - v.baseline, v.exit!.x - body.x, v.exit!.y - v.baseline]).toEqual([20 - was.x, -20, 80 - was.x, -2]);
  });
  it('nimmt ohne Umlaute die i-Punkte, auch höher über Großbuchstaben', () => {
    const vs = derive(letters), [l, r] = look(of(vs, 'ü')[0]), [L, R] = look(of(vs, 'Ä')[0]);
    expect(r.x - l.x).toBeGreaterThan(18);
    expect(l.y).toBeLessThan(-60);
    expect(L.y).toBeLessThan(l.y - 30);
    expect(R.y).toBeLessThan(-98); // above the tip, not touching it
    expect(of(vs, 'ö')).toEqual([]); // there is no o
  });
  it('macht aus ä ein a', () => {
    const [v] = of(derive([pen('ä', 0, [A, ...dots(44, -74)])]), 'a');
    expect(look(v).length).toBe(1);
    expect(look(v)[0]).toMatchObject({ w: look(letters[0])[0].w, h: look(letters[0])[0].h });
  });
  it('setzt Satzzeichen aus Punkt, Komma, Strich und Klammer zusammen', () => {
    const vs = derive(letters), at = (k: string) => look(of(vs, k)[0]);
    expect(at(':').map((p) => Math.round(p.y))).toEqual([-42, -3]); // the upper one 0.8 x-heights up
    expect(at(';').length).toBe(2);
    expect(at('–')[0].w).toBeGreaterThan(1.3 * 35);
    expect(at('–')[0].h).toBe(look(of(letters, '-')[0])[0].h); // longer, not thicker
    expect(at('=').map((p) => p.y < -28)).toEqual([true, false]);
    expect(at('"').every((p) => p.y < -60)).toBe(true);
    const round = look(of(letters, '(')[0])[0];
    expect(at(')')[0]).toMatchObject({ y: round.y, w: round.w, h: round.h });
  });
  it('erfindet keine Buchstaben und lässt Vorhandenes in Ruhe', () => {
    const vs = derive(letters), have = new Set(letters.map((v) => v.key));
    expect(vs.every((v) => isDerived(v) && !have.has(v.key) && [...SINGLES, ...SYMBOL_KEYS].includes(v.key))).toBe(true);
    expect([...new Set(vs.map((v) => v.key))].filter((k) => /[\p{L}\d]/u.test(k)).sort()).toEqual(['Ä', 'ä', 'ü']);
    expect(new Set(vs.map((v) => v.src)).size).toBe(vs.length);
    expect(vs.every((v) => v.alpha.length === v.w * v.h && v.baseline > 0)).toBe(true);
    expect(derive([])).toEqual([]);
    expect(derive([...letters, ...vs]).map((v) => v.src)).toEqual(vs.map((v) => v.src)); // made anew from the real ones, under the same names
  });
  it('tritt zurück, sobald das Zeichen selbst geschrieben ist', () => {
    const vs = derive(letters), own = pen('ä', 0, [A, ...dots(44, -74)]), all = settle([...letters, ...vs, own]);
    expect(of(all, 'ä')).toEqual([own]);
    expect(of(all, 'ü')).toEqual(of(vs, 'ü'));
  });
});
