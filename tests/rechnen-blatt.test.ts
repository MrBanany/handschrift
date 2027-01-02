import { describe, expect, it } from 'vitest';
import type { Variant } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { RECHNEN } from '../src/renderer/markers';
import { planRechnen } from '../src/renderer/rechnen';
import { place, type Pen } from '../src/sheet/place';

const O = { width: 180, xh: 3, lineH: 10, maxRows: 24, measure: (t: string, s: number) => [...t].length * 2.2 * s, digit: [-3.9, 0] as [number, number], stacked: [-5, 3] as [number, number] };
/** What the lines of an AI become: the calculation in the boxes as text, other lines as they are. */
const read = (src: string) => clean(src, () => true).split('\n').filter(Boolean).map((l) => (l.startsWith(RECHNEN[0]) ? `<${planRechnen(l, O)!.text}>` : l));

describe('a written calculation that came as plain lines', () => {
  it.each([
    ['348 · 26\n6960\n2088\n9048', '348 · 26 = 9048'],
    ['348 · 26\n696\n2088\n9048', '348 · 26 = 9048'],
    ['348 · 26\n2088\n6960\n9048', '348 · 26 = 9048'],
    ['348 · 26\n696\n+ 2088\n1\n= 9048', '348 · 26 = 9048'],
    ['348 · 26 = 9048\n696\n2088\n9048', '348 · 26 = 9048'],
    ['348 x 26\n  6.960\n  2.088\n  9.048', '348 · 26 = 9048'],
    ['$348 \\cdot 26$\n$6960$\n$2088$\n**9048**', '348 · 26 = 9048'],
    ['348 · 26\n6960 (348 · 20)\n2088 (348 · 6)\n9048', '348 · 26 = 9048'],
    ['348 · 26\n--------\n6960\n2088\n--------\n9048', '348 · 26 = 9048'],
    ['517 · 43\n20680\n1551\n22231', '517 · 43 = 22231'],
    ['412 · 305\n1236\n000\n2060\n125660', '412 · 305 = 125660'],
    ['3,45 · 2,7\n6,90\n2,415\n9,315', '3,45 · 2,7 = 9,315'],
    ['345 · 7\n2415', '345 · 7 = 2415'],
    ['345\n+ 278\n623', '345 + 278 = 623'],
    ['345\n+278\n11\n623', '345 + 278 = 623'],
    ['345\n278\n+ 120\n743', '345 + 278 + 120 = 743'],
    ['503\n- 78\n= 425', '503 - 78 = 425'],
    ['12,50\n+ 3,75\n16,25', '12,50 + 3,75 = 16,25'],
    ['1368 : 12 = 114\n12\n16\n12\n48\n48\n0', '1368 : 12 = 114'],
    ['1368 : 12 = 114\n-12\n16\n-12\n48\n-48\n0', '1368 : 12 = 114'],
    ['9320 : 27 = 345 R 5\n81\n122\n108\n140\n135\n5', '9320 : 27 = 345 R 5'],
  ])('%j', (src, want) => { expect(read(src)).toEqual([`<${want}>`]); });
  it('the lines around it stay', () => { expect(read('Rechnung:\n348 · 26\n6960\n2088\n9048\nAntwort: 9048 Euro')).toEqual(['Rechnung:', '<348 · 26 = 9048>', 'Antwort: 9048 Euro']); });
  it.each([
    '348 · 26\n6960\n2088\n9049', // wrong result
    '348 · 26\n6961\n2087\n9048', // wrong rows
    '348 · 26\n9048\n517', // no rows at all
    '348 · 26 = 9048\n517 · 43 = 22231',
    '348 · 20 = 6960\n348 · 6 = 2088\n6960 + 2088 = 9048', // in steps, not in columns
    '12 · 3\n36',
    '2 · 3\n6\n4 · 5\n20',
    '10\n-4\n6', // a column of values
    '1\n2\n3',
    '100\n200\n300',
    '345\n+ 278\n624',
    '1368 : 12 = 114\n12\n17\n12\n48\n48\n0',
    '1368 : 12 = 114\n2026',
    '2024\n2025\n2026',
    '3x + 5 = 11\n3x = 6\nx = 2',
  ])('left alone: %j', (src) => { expect(read(src).join()).not.toContain('<'); });
});

describe('on the squares of a worksheet', () => {
  const bar = (key: string): Variant => { const w = 20, h = 60, alpha = new Uint8Array(w * h); for (let y = 5; y < 50; y++) alpha.fill(255, y * w + 8, y * w + 12); return { src: key, key, w, h, alpha, baseline: 50, strokeW: 4, entry: null, exit: null } as unknown as Variant; };
  const lib = new Map([...'0123456789+-·:=,'].map((c) => [c, [bar(c)]])), by = new Map([...lib.values()].flat().map((v) => [v.src, v]));
  const pen: Pen = { lib, get: (s) => by.get(s)!, ink: '#203040', weight: 0, s: { xh: 2.4, lineH: 8, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 } };
  it.each([[5, 15], [4, 20], [5, 9], [5, 8]])('squares of %d mm, %d in a row: one digit in each', (b, cols) => {
    const r = place('348 · 26\n6960\n2088\n9048', { x: 20, y: 49, w: cols * b, h: 10 * b, rows: 5, squared: true }, pen);
    expect(r.fits).toBe(true);
    expect(place('1345\n+ 278\n1623\n503,20\n- 78,45\n424,75', { x: 20, y: 49, w: 20 * b, h: 12 * b, rows: 6, squared: true }, pen).fits).toBe(true); // two of them in six lines
    const digits = r.strokes.map((s) => { const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, w: Math.max(...xs) - Math.min(...xs), y: (Math.min(...ys) + Math.max(...ys)) / 2, h: Math.max(...ys) - Math.min(...ys) }; }).filter((d) => d.w < 1 && d.h > 0.3 * b);
    expect(digits.length).toBeGreaterThan(15);
    for (const d of digits) { expect(Math.abs((((d.x / b) % 1) + 1) % 1 - 0.5)).toBeLessThan(0.2); expect(Math.abs((((d.y / b) % 1) + 1) % 1 - 0.5)).toBeLessThan(0.25); expect(d.x).toBeGreaterThan(0); expect(d.x).toBeLessThan(cols * b); }
  });
});
