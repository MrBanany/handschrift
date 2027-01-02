// What the preview shows is what comes out: picture, PDF and GoodNotes file are compared stroke by stroke (no pixels, no browser).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GN_A4, gnPaper, goodnotesFile } from '../src/export/goodnotes';
import { fileName } from '../src/export/name';
import { toPdf } from '../src/export/pdf';
import type { GlyphMeta, Variant } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { drawPage, type Background, type DrawOpts } from '../src/renderer/draw';
import { layout, type Page, type Settings } from '../src/renderer/layout';
import { moved, randAt, type Rand } from '../src/renderer/rand';
import { inflateSync } from 'node:zlib';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { readGoodnotes } from './gn-reader';
import { ANSWERS } from './ki-answers';
import { ECHT } from './ki-echt';
import { GEMINI } from './ki-gemini';
import { MEHR } from './ki-mehr';

// ---------- a canvas that writes down what is drawn on it, in px ----------
interface Mark { w: number; colour: string; pts: [number, number][] }
function recorder() {
  const own: Mark[] = [];
  let m = [1, 0, 0, 1, 0, 0], path: [number, number][][] = [], dots: Mark[] = [];
  const at = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const ctx: Record<string, unknown> = {
    lineWidth: 1, strokeStyle: '', fillStyle: '',
    setTransform: (...v: number[]) => { m = v; },
    beginPath: () => { path = []; dots = []; },
    moveTo: (x: number, y: number) => path.push([at(x, y)]), lineTo: (x: number, y: number) => path.at(-1)!.push(at(x, y)),
    arc: (x: number, y: number, r: number) => dots.push({ w: 2 * r, colour: '', pts: [at(x, y)] }),
    stroke: () => { for (const pts of path) own.push({ w: (ctx.lineWidth as number) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), colour: ctx.strokeStyle as string, pts }); },
    fill: () => own.push(...dots),
    fillRect: () => { if (ctx.globalCompositeOperation === 'source-in') for (const o of own) o.colour = ctx.fillStyle as string; },
    drawImage: (c: { own: Mark[] }) => own.push(...c.own),
    strokeRect: (x: number, y: number, w: number, h: number) => own.push({ w: ctx.lineWidth as number, colour: ctx.strokeStyle as string, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]] }),
    setLineDash() {}, fillText() {},
  };
  return { width: 0, height: 0, own, getContext: () => ctx };
}
beforeEach(() => vi.stubGlobal('document', { createElement: recorder }));
afterEach(() => vi.unstubAllGlobals());

// ---------- a handwriting of slanted strokes, every letter a little different ----------
const KEYS = [...'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789+-=().,:;/|<>!?·*'];
const variants: Variant[] = KEYS.flatMap((key, i) => [0, 1].map((n) => {
  const w = 40 + (i % 5) * 6, h = 90, alpha = new Uint8Array(w * h);
  for (let y = 10; y < 84; y++) for (let x = 0; x < 5; x++) alpha[y * w + 8 + x + Math.round(((y - 10) * (i % 7 + n)) / 40)] = 255;
  return { src: `${key}-${n}`, key, w, h, baseline: 84, strokeW: 5, alpha, entry: { x: 10, y: 80, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 20, y: 82, dx: 0.8, dy: -0.6, w: 5 } } as Variant;
}));
const lib = new Map<string, GlyphMeta[]>(KEYS.map((k) => [k, variants.filter((v) => v.key === k)]));
const bySrc = new Map(variants.map((v) => [v.src, v])), get = (src: string) => bySrc.get(src)!;

const CASES: [string, string, Background, Rand, [number, number]][] = [
  ['fractions', ECHT.mathe6_brueche, 'lined', '', [210, 297]],
  ['table', MEHR.gpt_tabelle_formeln, 'grid', 'links', [210, 297]],
  ['graph', `${ECHT.mathe8_funktionen}\n\n[[plot: x^2 - 2x - 3, -2..4]]`, 'dots', 'rechts', [210, 297]],
  ['chemistry', ECHT.chemie9_redox, 'lined', 'rechts', [210, 297]],
  ['tree', '[[baum: rot 3/5 (rot 2/4, blau 2/4); blau 2/5 (rot 3/4, blau 1/4)]]', 'grid', 'rechts', [210, 297]],
  ['marker', '==Merke:== das ist ==wichtig für die arbeit== morgen', 'blank', 'links', [210, 297]],
  ['four answers', Object.values(ECHT).slice(9, 13).join('\n\n'), 'lined', 'links', [210, 297]],
  ['no paper', ANSWERS.ableitung, 'transparent', '', [210, 297]],
  ['mind map, A5', GEMINI.gemini_mindmap, 'dots', 'links', [148, 210]],
  ['landscape', ECHT.vorgabe_gemischt, 'blank', '', [297, 210]],
];
const LOOK = { ink: '#1c2340', head: '#c0392b', mark: 'rgba(120, 220, 120, 0.45)', weight: 1 };
const pagesOf = (text: string, s: Settings, side: Rand, w: number) => {
  const { x: rand, ...beside } = randAt(side, w, s.margin, s.lineH);
  return { rand, pages: moved(layout(clean(text, (ch) => lib.has(ch)), lib, { ...s, ...beside }), beside.dx).pages };
};
const drawn = (page: Page, o: DrawOpts) => drawPage(page, o, get) as never as ReturnType<typeof recorder>;
/** Everything drawn that is not paper, in mm. */
const ink = (c: ReturnType<typeof recorder>, px: number) => c.own.filter((o) => !/#(b9cde0|9dacbc|d6e2ed|dd9a97)/.test(o.colour)).map((o) => ({ ...o, w: o.w / px, pts: o.pts.map(([x, y]) => [x / px, y / px]) }));
const flat = (a: ReturnType<typeof ink>) => a.flatMap((o) => o.pts.flat());
/** Furthest two lists of numbers are apart (one assertion for thousands of points). */
const apart = (a: number[], b: number[]) => (a.length === b.length ? a.reduce((d, v, i) => Math.max(d, Math.abs(v - b[i])), 0) : Infinity);

for (const [name, text, background, side, [pageW, pageH]] of CASES) it(`${name}: preview, PDF page, picture and GoodNotes file show the same strokes`, async () => {
  const s: Settings = { xh: 2.6, lineH: 8.7, margin: 15, hasty: 0.3, seed: 1, pageH }, { rand, pages } = pagesOf(text, s, side, pageW);
  const o: DrawOpts = { ...LOOK, pxPerMm: 6, background: 'transparent', rand, crop: false, pageW, pageH, lineH: s.lineH, margin: s.margin };
  for (const page of pages) {
    const seen = ink(drawn(page, o), 6), sheet = drawn(page, { ...o, pxPerMm: 12, background }), print = ink(sheet, 12), cut = ink(drawn(page, { ...o, pxPerMm: 12, crop: true }), 12);
    expect(seen.length).toBeGreaterThan(5); // no empty page, the last one neither
    expect([sheet.width, sheet.height]).toEqual([12 * pageW, 12 * pageH]);
    const xs = seen.flatMap((q) => q.pts.map((p) => p[0])), ys = seen.flatMap((q) => q.pts.map((p) => p[1]));
    expect(Math.min(...xs, ...ys, pageW - Math.max(...xs), pageH - Math.max(...ys))).toBeGreaterThan(0.5); // nothing over the edge
    for (const [other, dx, dy] of [[print, 0, 0], [cut, cut[0].pts[0][0] - seen[0].pts[0][0], cut[0].pts[0][1] - seen[0].pts[0][1]]] as const) {
      expect(other.map((q) => q.colour)).toEqual(seen.map((q) => q.colour));
      expect(apart(flat(other).map((v, i) => v - (i % 2 ? dy : dx)), flat(seen))).toBeLessThan(0.01);
      expect(apart(other.map((q) => q.w), seen.map((q) => q.w))).toBeLessThan(0.06); // the thinnest lines are at least a screen pixel wide
    }
  }

  // GoodNotes has papers of its own: same text laid out on them, file read back, against the picture of that page
  const fit = gnPaper(background === 'transparent' ? 'blank' : background === 'dots' ? 'grid' : background, s.lineH, s.margin);
  const gn = pagesOf(text, { ...s, margin: fit.margin, lineH: fit.lineH, pageH: GN_A4.h }, side, GN_A4.w).pages;
  const read = readGoodnotes(await goodnotesFile(gn, get, LOOK.ink, undefined, LOOK.head, LOOK.weight, fit.paper, LOOK.mark)), U = 132 / 25.4;
  expect(read.notes).toHaveLength(gn.length);
  gn.forEach((page, i) => {
    const strokes = read.strokes(read.notes[i].path), seen = ink(drawn(page, { ...o, pxPerMm: 12, pageW: GN_A4.w, pageH: GN_A4.h }), 12);
    const letters = seen.filter((q) => q.pts.length > 1 && !/^(rgba|#d11)/.test(q.colour)), pen = strokes.slice(page.marks.length);
    // drawn by colour layer there, in reading order here: compare letter by letter within each colour
    for (const colour of [LOOK.ink, LOOK.head]) {
      const rgb = [1, 3, 5].map((k) => parseInt(colour.slice(k, k + 2), 16)), same = pen.filter((q) => rgb.every((v, k) => Math.round(q.rgba[k] * 255) === v));
      const a = letters.filter((q) => q.colour === colour), lines = page.connectors.filter((c) => !!c.accent === (colour === LOOK.head)).length;
      expect(same.length).toBe(a.length + lines); // not one stroke lost
      const ends = (p: number[][]) => [...p[0], ...p.at(-1)!];
      expect(apart(a.flatMap((_, k) => ends(same[k].pts).map((v) => v / U)), a.flatMap((q) => ends(q.pts)))).toBeLessThan(0.05);
      expect(apart(a.map((_, k) => same[k].width / U), a.map((q) => q.w))).toBeLessThan(0.02);
    }
    expect(strokes.slice(0, page.marks.length).map((q) => q.width / U)).toEqual(page.marks.map((k) => expect.closeTo(k.h, 2)));
  });
});

it('a page without paper is white in the PDF, not black', async () => {
  const canvas = { width: 3, height: 1, getContext: () => ({ getImageData: () => ({ data: Uint8ClampedArray.from([0, 0, 0, 0, 28, 35, 64, 255, 0, 0, 0, 51]) }) }) };
  const [page] = (await PDFDocument.load(await (await toPdf(1, () => canvas as never, 210, 297)).arrayBuffer())).getPages();
  const images = page.node.Resources()!.lookup(PDFName.of('XObject')) as never as { keys(): PDFName[]; lookup(k: PDFName): PDFRawStream };
  expect([...inflateSync(images.lookup(images.keys()[0]).contents)]).toEqual([255, 255, 255, 28, 35, 64, 204, 204, 204]);
});

it('file names: no emojis, and no bare task number as a topic', () => {
  const day = new Date(2027, 0, 2);
  expect(fileName(ANSWERS.tabelle)).toBe('Vergleich der Aggregatzustände');
  expect(fileName('### 1️⃣ Aufgabe 👨‍👩‍👧 Familie 🇩🇪')).toBe('Familie');
  expect(fileName('1)\na) Die Hauptstadt ist Canberra.', 'andere', day)).toBe('Hausaufgabe 2.1');
  expect(fileName('```python\nprint(3)', 'andere', day)).toBe('Hausaufgabe 2.1');
});
