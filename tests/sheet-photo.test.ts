import { describe, expect, it } from 'vitest';
import type { Variant } from '../src/glyphstore/types';
import type { Raster } from '../src/segmentation/register';
import { detect } from '../src/sheet/detect';
import { flatPaper, paperCorners } from '../src/sheet/paper';
import { evenSize, place, type Pen } from '../src/sheet/place';
import { MM } from '../src/template/layout';
import { Painter } from './synthetic';

/** A dark table with a sheet on it; q: its corners (px, clockwise from the top left). */
function photo(q: [number, number][], W = 840, H = 1188): Raster {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const on = q.every(([a, b], i) => { const [c, d] = q[(i + 1) % 4]; return (c - a) * (y - b) - (d - b) * (x - a) >= 0; });
    data.fill(on ? 225 : 70, (y * W + x) * 4, (y * W + x) * 4 + 3);
  }
  return { data, width: W, height: H };
}

describe('photo of a sheet', () => {
  it('finds the four corners of paper lying askew and cuts it out as A4', () => {
    const q: [number, number][] = [[90, 100], [740, 130], [720, 1060], [120, 1040]], got = paperCorners(photo(q))!;
    got.forEach(([x, y], i) => { expect(Math.abs(x - q[i][0])).toBeLessThan(8); expect(Math.abs(y - q[i][1])).toBeLessThan(8); });
    const flat = flatPaper(photo(q))!;
    expect(flat.height / flat.width).toBeCloseTo(297 / 210, 2);
    expect(flat.data[(600 * 840 + 20) * 4]).toBe(225); // outside the paper on the photo
  });
  it('leaves a scan and a sheet that is cut off alone', () => {
    expect(paperCorners(new Painter().img)).toBeNull();
    expect(paperCorners(photo([[-60, 100], [740, 130], [720, 1060], [-40, 1040]]))).toBeNull();
  });
});

it('gaps at the start of two text lines stay two fields', () => {
  const p = new Painter(), word = (x: number, y: number) => { for (let i = 0; i < 8; i++) p.line([x + i * 1.6, y - 2.2], [x + i * 1.6, y], 0.2); };
  for (const y of [60, 70]) { p.line([20, y], [50, y], 0.15); word(53, y); }
  expect(detect(p.img, MM).spots.map((s) => s.rows)).toEqual([1, 1]);
});

/** A stroke from `up` above to `down` below the line (px of a 60 px high picture, the line at 30). */
const stroke = (key: string, down: number): Variant => {
  const w = 20, h = 80, alpha = new Uint8Array(w * h);
  for (let y = 8; y < 30 + down; y++) for (let x = 8; x < 12; x++) alpha[y * w + x] = 255;
  return { src: key, key, w, h, alpha, baseline: 30, strokeW: 4, entry: null, exit: null } as unknown as Variant;
};
const all = [...[...'abcdefhiklmnorstuvwx0123456789'].map((c) => stroke(c, 0)), stroke('g', 45)], by = new Map(all.map((v) => [v.src, v]));
const pen: Pen = { lib: new Map(all.map((v) => [v.key, [v]])), get: (s) => by.get(s)!, ink: '#203040', weight: 1, s: { xh: 2.4, lineH: 8, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 } };
const low = (r: ReturnType<typeof place>) => Math.max(...r.strokes.flatMap((s) => s.pts.map((p) => p[1])));

describe('answers on a line', () => {
  const line = { x: 0, y: 0, w: 60, h: 9, rows: 1 };
  it('a short word with a long g fits', () => expect(place('genug', line, pen).fits).toBe(true));
  it('a fraction stands on the line, its lower half does not cross it', () => {
    const r = place('$\\frac{3}{4}$', line, pen);
    expect(r.fits).toBe(true); expect(low(r)).toBeLessThan(9);
  });
  it('too long for one line: two small rows', () => {
    const text = 'eine antwort die nicht in eine linie', one = place(text, { ...line, w: 400 }, pen), wide = Math.max(...one.strokes.flatMap((s) => s.pts.map((p) => p[0])));
    const r = place(text, { ...line, h: 11, w: (wide / one.xh) * 0.85 }, pen);
    expect(r.fits).toBe(true);
    expect(new Set(r.strokes.map((s) => Math.round(Math.max(...s.pts.map((p) => p[1])) / 4))).size).toBe(2);
  });
  it('on a usual line two rows would be unreadably small: too long', () => {
    const text = 'eine antwort die nicht in eine linie', one = place(text, { ...line, w: 400 }, pen), wide = Math.max(...one.strokes.flatMap((s) => s.pts.map((p) => p[0])));
    expect(place(text, { ...line, h: 8.4, w: (wide / one.xh) * 0.85 }, pen).fits).toBe(false);
  });
  it('one size for the page; what was squeezed in does not count', () => expect(evenSize([2.4, 2.1, 1.3])).toBe(2.1));
});
