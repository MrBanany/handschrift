import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { Raster } from '../src/segmentation/register';
import { inOrder, quarters } from '../src/sheet/load';
import { paperCorners, whiten } from '../src/sheet/paper';
import { sheetPdf } from '../src/sheet/pdf';
import { KINDS, shot, snap } from './blatt-fotos-bilder';

/** White A4 page at 4 px per mm with lines of print, a blue and a pale yellow box. */
function page(): Raster {
  const W = 840, H = 1188, data = new Uint8ClampedArray(W * H * 4).fill(255), box = (x: number, y: number, w: number, h: number, c: number[]) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) data.set(c, (j * W + i) * 4); };
  for (let y = 80; y < 700; y += 40) for (let x = 80; x < 760; x += 14) box(x, y, 4, 14, [20, 20, 20]);
  box(80, 760, 300, 260, [60, 120, 210]); box(460, 760, 300, 260, [255, 243, 176]);
  return { data, width: W, height: H };
}
const at = (img: Raster, x: number, y: number) => Array.from({ length: 3 }, (_, c) => { let s = 0; for (let j = -5; j < 5; j++) for (let i = -5; i < 5; i++) s += img.data[((Math.round(y * img.height) + j) * img.width + Math.round(x * img.width) + i) * 4 + c]; return s / 100; });

describe('a photo looks like a scan', () => {
  const full: [number, number][] = [[-20, -20], [2120, -20], [2120, 2990], [-20, 2990]]; // the sheet fills the picture
  it.each(['Lampe, weicher Schatten', 'Schatten mit Kante'])('%s: paper white, colours kept', async (kind) => {
    const img = await shot(snap(page(), { ...KINDS[kind], h: 2970, q: full })), out = whiten(img)!;
    for (const [x, y] of [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95], [0.5, 0.62]]) expect(Math.min(...at(out, x, y))).toBeGreaterThan(246);
    const [r, g, b] = at(out, 0.2, 0.75), [R, G, B] = at(out, 0.75, 0.75);
    expect(b - r).toBeGreaterThan(90); expect(g).toBeLessThan(170);
    expect(Math.min(R, G)).toBeGreaterThan(225); expect(B).toBeLessThan(215);
  }, 30_000);
  it('a clean page is left alone', () => expect(whiten(page())).toBeNull());
  it('a sheet half in the shadow is still cut out, but not for one begun earlier', async () => {
    const img = await shot(snap(page(), KINDS['Schatten mit Kante']));
    expect(paperCorners(img)).toHaveLength(4); expect(paperCorners(img, true)).toBeNull();
  }, 30_000);
});

it('photos in the order they were taken, other files as they were picked', () => {
  const names = (...n: string[]) => inOrder(n.map((name) => new File([], name))).map((f) => f.name);
  expect(names('IMG_10.jpg', 'IMG_9.jpg')).toEqual(['IMG_9.jpg', 'IMG_10.jpg']);
  expect(names('Vorne.jpg', 'Hinten.jpg', 'a1.pdf')).toEqual(['Vorne.jpg', 'Hinten.jpg', 'a1.pdf']);
});

it('turned by quarters, clockwise', () => {
  const img = { width: 2, height: 1, data: new Uint8ClampedArray([1, 1, 1, 1, 2, 2, 2, 2]) }, first = (n: number) => { const r = quarters(img, n); return [r.width, r.height, r.data[0]]; };
  expect([0, 1, 2, 3].map(first)).toEqual([[2, 1, 1], [1, 2, 1], [2, 1, 2], [1, 2, 2]]);
});

it('the finished PDF takes its pages from several files, in the order of the sheet', async () => {
  const make = async (...w: number[]) => { const d = await PDFDocument.create(); w.forEach((q) => d.addPage([q, 300])); return new Blob([(await d.save()) as BlobPart]); };
  const a = await make(101, 102), b = await make(201), leaf = (pdf: Blob, page: number) => ({ w: 50, h: 100, picture: new Blob(), strokes: [], pdf, page });
  const wide = async (out: Blob) => (await PDFDocument.load(await out.arrayBuffer())).getPages().map((p) => p.getWidth());
  expect(await wide(await sheetPdf(null, [leaf(a, 1), leaf(b, 0), leaf(a, 0)], '#000'))).toEqual([102, 201, 101]);
  expect(await wide(await sheetPdf(a, [leaf(a, 1)], '#000'))).toEqual([102]);
});
