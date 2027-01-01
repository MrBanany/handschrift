import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { strokesOf } from '../src/import/ink';

type Pt = [number, number];
interface Note { pts?: Pt[]; lists?: unknown; w?: number; c?: number[]; gs?: string; ap?: string | null; F?: number }
const SCALE = 3, BOX = [0, 0, 300, 400];
const path = (pts: Pt[]) => pts.map(([x, y], i) => `${x} ${y} ${i ? 'l' : 'm'}`).join(' ');

/** One page like GoodNotes writes it: each stroke an Ink annotation with its own appearance. ap: other drawing commands, null = no appearance. paper: page content. */
async function read(notes: Note[], { box = BOX, turn = 0, paper = '' } = {}) {
  const doc = await PDFDocument.create(), ctx = doc.context, page = doc.addPage();
  const Resources = ctx.obj({ ExtGState: { Half: { CA: 0.5, ca: 0.5 }, Mul: { BM: 'Multiply' } } });
  page.node.set(PDFName.of('MediaBox'), ctx.obj(box));
  page.node.set(PDFName.of('Resources'), Resources);
  page.node.set(PDFName.of('Contents'), ctx.register(ctx.stream(paper)));
  page.setRotation(degrees(turn));
  page.node.set(PDFName.of('Annots'), ctx.obj(notes.map(({ pts = [], lists = [pts.flat()], w = 1.5, c = [0, 0, 0], gs = '', ap, F = 4 }) => {
    // as GoodNotes does it: the appearance has its own origin and is put at Rect
    const draw = ap ?? `${w} w 1 J 1 j ${c.join(' ')} RG ${gs} ${path(pts)} S`, [x0, y0, x1, y1] = box;
    const N = ctx.register(ctx.stream(`q 1 0 0 1 ${-x0} ${-y0} cm ${draw} Q`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, x1 - x0, y1 - y0], Resources }));
    return ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Ink', Rect: box, BS: { W: w }, C: c, F, InkList: lists as number[][], ...(ap === null ? {} : { AP: { N } }) }));
  })));
  const pdf = await getDocument({ data: await doc.save(), verbosity: 0 }).promise, p = await pdf.getPage(1);
  return strokesOf(p, p.getViewport({ scale: SCALE }));
}
const wave = (x: number, y: number, n = 12): Pt[] => Array.from({ length: n }, (_, i) => [x + 2 * i, y + 5 * Math.sin(i)]);
const near = (got: Pt[], want: Pt[]) => { expect(got).toHaveLength(want.length); got.forEach((p, i) => [0, 1].forEach((k) => expect(p[k]).toBeCloseTo(want[i][k], 1))); };

describe('Stiftbahnen aus der PDF', () => {
  it('liegen im Bild der Seite, auch gedreht und mit verschobener Seite', async () => {
    const box = [50, 100, 350, 500], pts = wave(80, 200);
    const [a] = await read([{ pts }], { box });
    near(a.pts, pts.map(([x, y]) => [(x - 50) * SCALE, (500 - y) * SCALE]));
    const [b] = await read([{ pts }], { box, turn: 90 });
    near(b.pts, pts.map(([x, y]) => [(y - 100) * SCALE, (x - 50) * SCALE]));
    expect([a.w, b.w].map((w) => +w.toFixed(3))).toEqual([4.5, 4.5]);
  });

  it('in Schreibreihenfolge, mit der echten Strichstärke auch unter 1 pt und ohne doppelte Punkte', async () => {
    const pts = wave(40, 100), got = await read([{ pts: wave(200, 300), w: 0.55 }, { pts: [pts[0], ...pts], w: 0.3 }, { pts: wave(40, 200), w: 5.2 }]);
    expect(got.map((s) => +(s.w / SCALE).toFixed(2))).toEqual([0.55, 0.3, 5.2]);
    expect(got.map((s) => Math.round(s.pts[0][0] / SCALE))).toEqual([200, 40, 40]);
    expect(got[1].pts).toHaveLength(12);
  });

  it('gezeichnete Bahn zählt, nicht die ungenaue InkList; ohne Zeichnung die InkList', async () => {
    const pts = wave(40, 100), off = pts.map(([x, y]) => [x + 2, y - 2]).flat();
    near((await read([{ pts, lists: [off] }]))[0].pts, pts.map(([x, y]) => [x * SCALE, (400 - y) * SCALE]));
    const two = await read([{ lists: [wave(40, 100).flat(), [70, 70, 75, 72]], w: 0.5, ap: null }]);
    expect(two.map((s) => [s.pts.length, s.w])).toEqual([[12, 1.5], [2, 1.5]]);
  });

  it('mehrere Züge in einer Anmerkung sind mehrere Striche', async () => {
    const a = wave(40, 100), b = wave(90, 100);
    expect(await read([{ lists: [a.flat(), b.flat()], ap: `1 w 1 J ${path(a)} ${path(b)} S` }])).toHaveLength(2);
  });

  it('ohne Textmarker, Klebeband, Tipp-Ex und Ausgeblendetes; Punkte und die dicke Überschrift bleiben', async () => {
    const flat = (x: number) => `${x} 200 m ${x + 9} 200 l ${x + 9} 210 l ${x} 210 l h`; // tape: pieces with flat ends
    const got = await read([
      { pts: wave(40, 300), w: 5.2 }, // heading
      ...[0, 1, 2, 3].map((i) => ({ pts: wave(40 + 50 * i, 100), w: 0.7 })),
      { pts: [[60, 110]], w: 0.8, ap: '0.8 w 1 J 1 j 60 110 m 60 110 l S' }, // i-dot
      { pts: wave(40, 100), w: 6, gs: '/Half gs /Mul gs', c: [1, 0, 1] },
      { pts: wave(40, 100), w: 3, gs: '/Mul gs', c: [0.6, 0.6, 0.6] },
      { pts: wave(40, 100), w: 16 }, // opaque marker
      { pts: wave(40, 200), w: 4.5, ap: `1 0 0 rg ${flat(40)} ${flat(49)} f` },
      { pts: wave(40, 100), c: [1, 1, 1] },
      { pts: wave(40, 100), F: 2 }, { pts: wave(40, 100), F: 32 }, // hidden, no view
    ]);
    expect(got.map((s) => +(s.w / SCALE).toFixed(1))).toEqual([5.2, 0.7, 0.7, 0.7, 0.7, 0.8]);
    expect(got[5].pts).toEqual([[180, 870]]);
  });

  it('weißer Stift auf dunklem Papier ist Handschrift', async () => {
    expect(await read([{ pts: wave(40, 300), c: [1, 1, 1] }, { pts: wave(40, 200), c: [1, 1, 1] }, { pts: wave(40, 100), c: [1, 0, 0] }])).toHaveLength(3);
  });

  /** The outline of a straight bit of a pressure-pen stroke: side, half circle, side, half circle. */
  const capsule = ([x0, y0]: Pt, [x1, y1]: Pt, r: number) => {
    const l = Math.hypot(x1 - x0, y1 - y0), u = [((x1 - x0) * r) / l, ((y1 - y0) * r) / l], K = 0.5523, at = (x: number, y: number, a: number, b: number) => `${x + a * u[0] - b * u[1]} ${y + a * u[1] + b * u[0]}`;
    const end = (x: number, y: number, s: number) => `${at(x, y, s * K, -s)} ${at(x, y, s, -s * K)} ${at(x, y, s, 0)} c ${at(x, y, s, s * K)} ${at(x, y, s * K, s)} ${at(x, y, 0, s)} c`;
    return `${at(x0, y0, 0, -1)} m ${at(x1, y1, 0, -1)} l ${end(x1, y1, 1)} ${at(x0, y0, 0, 1)} l ${end(x0, y0, -1)} h`;
  };
  const knots: Pt[] = [[40, 100], [50, 110], [62, 104], [70, 120]];
  const outline = `${capsule(knots[0], knots[1], 1)} ${capsule(knots[2], knots[1], 1.2)} ${capsule(knots[2], knots[3], 1.1)} f`; // the second from its far end, as it happens

  it('Füller: Mittellinie und Breite aus den Umrissen', async () => {
    const [s] = await read([{ pts: knots, w: 0.5, ap: outline }]); // /W is not the width
    expect(s.w / SCALE).toBeGreaterThan(2);
    expect(s.w / SCALE).toBeLessThan(2.4);
    const px = knots.map(([x, y]) => [x * SCALE, (400 - y) * SCALE]), i = px.map(([x, y]) => s.pts.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < 0.3));
    expect(i).toEqual([...i].sort((a, b) => a - b)); // all there, in order
    expect(i[0]).toBe(0);
    expect(i[3]).toBe(s.pts.length - 1);
  });

  it('„reduziert“ exportiert: Striche im Seiteninhalt, ohne Linien des Papiers', async () => {
    const ruled = '0.5 w 0 J 0 50 m 300 50 l S 0 90 m 300 90 l S', pen = `1.5 w 1 J 1 j ${path(wave(40, 100))} S ${path(wave(90, 100))} S`;
    expect((await read([], { paper: `${ruled} ${pen} ${outline}` })).map((s) => s.pts.length > 9)).toEqual([true, true, true]);
    expect(await read([], { paper: `${pen} 0 0 m 10 20 30 40 50 9 c h f` })).toEqual([]); // something else is there too: better read the picture
    expect(await read([], { paper: '1 w 1 J 10 10 m 10 10 l S 20 10 m 20 10 l S 30 10 m 30 10 l S' })).toEqual([]); // dotted paper
  });

  it('keine Handschrift: leer; kaputte Angaben werfen nicht', async () => {
    expect(await read([])).toEqual([]);
    expect(await read([{ lists: 'kaputt', ap: null }, { lists: [], ap: null }, { lists: [[], 'x', [5]], ap: null }])).toEqual([]);
    const half = await read([{ lists: [['a', 1, 40, 50, 60, 70, 80]], ap: null }]);
    expect(half[0].pts).toEqual([[120, 1050], [180, 990]]);
    expect(await strokesOf({ getAnnotations: () => Promise.reject(new Error('x')), getOperatorList: () => Promise.reject(new Error('x')) } as never, {} as never)).toEqual([]);
  });
});
