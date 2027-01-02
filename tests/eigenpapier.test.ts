import { describe, expect, it } from 'vitest';
import { even, paperFrame, ruling, type Ruling } from '../src/eigenpapier';
import type { GlyphMeta } from '../src/glyphstore/types';
import { layout, type Settings } from '../src/renderer/layout';
import { moved } from '../src/renderer/rand';
import type { Raster } from '../src/segmentation/register';
import { straight } from '../src/sheet/detect';
import { rotation, shade, warp } from './photo';

const PX = 10, W = 210, H = 297;
/** An A4 page with lines: across and down as [position, from, to] in mm. */
function page(across: number[][], down: number[][] = [], grey = 170): Raster {
  const data = new Uint8ClampedArray(W * PX * H * PX * 4).fill(255);
  const box = (x0: number, y0: number, x1: number, y1: number) => { for (let y = Math.round(y0 * PX); y < y1 * PX; y++) for (let x = Math.round(x0 * PX); x < x1 * PX; x++) data.fill(grey, (y * W * PX + x) * 4, (y * W * PX + x) * 4 + 3); };
  for (const [y, a, b] of across) box(a, y - 0.1, b, y + 0.1);
  for (const [x, a, b] of down) box(x - 0.1, a, x + 0.1, b);
  return { data, width: W * PX, height: H * PX };
}
const rows = (from: number, pitch: number, n: number, a = 0, b = W) => Array.from({ length: n }, (_, i) => [from + i * pitch, a, b]);
const of = (img: Raster) => ruling(straight(img, PX), W, H);
const near = (r: Ruling, o: Partial<Ruling>) => { for (const [k, v] of Object.entries(o)) typeof v === 'number' ? expect(r[k as 'first'], k).toBeCloseTo(v, 0) : expect(r[k as 'kind']).toBe(v); };

describe('own paper', () => {
  it('finds the lines of a ruled page and keeps clear of its margin line', () => {
    const r = of(page(rows(28, 8.5, 30), [[30, 0, H], [185, 0, H]]));
    near(r, { kind: 'lined', first: 28, last: 28 + 29 * 8.5, left: 32.5, right: 182.5 });
    expect(r.pitch).toBeCloseTo(8.5, 1);
  });
  it('writes on every second line of squared paper', () => {
    const r = of(page(rows(3.5, 5, 58), rows(2.5, 5, 41, 0, H)));
    expect(r.kind).toBe('grid');
    expect(r.pitch).toBeCloseTo(10, 1);
    expect((r.first - 3.5) / 5).toBeCloseTo(Math.round((r.first - 3.5) / 5), 1); // on a line
    expect((r.left - 2.5) / 5).toBeCloseTo(Math.round((r.left - 2.5) / 5), 1);
    expect(r.first).toBeGreaterThan(11);
  });
  it('also on a photo: a little turned, one side in the shade', () => {
    const img = shade(warp(page(rows(28, 8.5, 29), [[30, 0, H]], 150), W * PX, H * PX, rotation(0.15, W * PX, H * PX), 255), (x) => 0.65 + 0.35 * x), r = of(img);
    expect(r.pitch).toBeCloseTo(8.5, 1);
    near(r, { first: 28, kind: 'lined' });
  });
  it('without lines writes between the head and the foot of the letter paper', () => {
    const r = of(page([...rows(15, 1.5, 12, 20, 90), ...rows(275, 1.5, 6, 20, 90)]));
    expect(r.kind).toBe('blank');
    expect(r.first).toBeGreaterThan(36);
    expect(r.last).toBeLessThan(274);
  });
  it('is not misled by a missing or a double line', () => {
    expect(even([10, 18, 26, 26.5, 42, 50, 58])).toMatchObject({ n: 7 });
    expect(even([10, 18, 26, 26.5, 42, 50, 58])!.pitch).toBeCloseTo(8, 1);
    expect(even([10, 30, 33])).toBeNull();
  });
  it('puts every line of the text on a line of the paper, on all pages, and no word over the edge', () => {
    const glyph = (key: string): GlyphMeta => ({ src: key, key, w: 60, h: 120, baseline: 100, strokeW: 5, entry: null, exit: null });
    const lib = new Map([...'abcdefghijklmnopqrstuvwxyz'].map((c) => [c, [glyph(c)]]));
    const p: Ruling = { first: 41.3, last: 270, pitch: 8.47, left: 33, right: 181, kind: 'lined' }, f = paperFrame(p);
    const s: Settings = { xh: 2.5, hasty: 0, seed: 1, ...f };
    const res = moved(layout('das blut fliesst durch das herz und wird in der lunge mit sauerstoff angereichert '.repeat(60), lib, s), f.dx, f.dy);
    expect(res.pages.length).toBeGreaterThan(1);
    for (const pg of res.pages) for (const { g, m } of pg.glyphs) {
      const base = m[3] * g.baseline + m[5], k = (base - p.first) / p.pitch;
      expect(Math.abs(k - Math.round(k)) * p.pitch).toBeLessThan(1);
      expect(Math.round(k)).toBeGreaterThanOrEqual(0);
      expect(base).toBeLessThan(p.last + 1);
      expect(m[4]).toBeGreaterThan(p.left - 2.4);
      expect(m[4] + m[0] * g.w).toBeLessThan(p.right + 2.4);
    }
  });
});
