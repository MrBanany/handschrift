// The picture against the .goodnotes file: both are painted from their strokes and compared, for ten sheets with everything the app draws.
// GN_BILD=<folder> npx vitest run tests/gn-pruefer.test.ts writes <folder>/<sheet>-bild.pgm and -datei.pgm to look at.
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { GN_A4, cssRgba, gnHint, gnPaper, goodnotesFile } from '../src/export/goodnotes';
import type { Variant } from '../src/glyphstore/types';
import { SYMBOLS } from '../src/glyphstore/symbols';
import { SUB, SUP, clean } from '../src/renderer/clean';
import { drawPage, type Background } from '../src/renderer/draw';
import { layout, type Page, type Settings } from '../src/renderer/layout';
import { MM, XH } from '../src/template/layout';
import { readGoodnotes } from './gn-reader';

type Pt = [number, number];
interface Ink { pts: Pt[]; w: number; rgba: number[] } // mm
const K = 132 / 25.4, INK = '#203040', HEAD = '#c02010', MARK = 'rgba(255, 212, 0, 0.42)';

const SHEETS: Record<string, [string, Background]> = {
  schaltplan: ['[[schaltplan: Batterie 9V, Schalter, Amperemeter, parallel(R1=100Ω, R2=200Ω), Lampe, Voltmeter an Lampe]]', 'grid'],
  kraefte: ['[[kräfte: F_G=50N unten, F_Z=30N rechts]]\n[[kräfte: schiefe Ebene 30°, F_G, F_N, F_H, F_R]]', 'grid'],
  koerper: ['[[figur: dreieck a=5 cm b=4 cm gamma=90° c=?]]\n[[figur: quader a=4 b=3 c=2]]\n[[figur: zylinder r=2 h=5]]\n[[figur: strahlensatz ZA=3 AA\'=2 AB=4 A\'B\'=?]]\n[[figur: zahlenstrahl -3..5 A=2,5]]', 'grid'],
  baum3: ['[[baum: rot 3/5 (rot 2/4, blau 2/4); blau 2/5 (rot 3/4, blau 1/4)]]', 'grid'],
  polynom: ['[[schriftlich: (x^2 - 1) : (x - 1)]]\n[[schriftlich: 345 : 5]]\n[[dreisatz: Äpfel in kg | Preis in €; 3 | 6; 1 | 2; 5 | 10]]', 'grid'],
  paare: ['[[Ethanol]]\n[[Wasser]]\n[[CC(=O)OC]]\n[[Hexan skelett]]', 'blank'],
  hoch: ['$$f(x) = \\begin{cases} x^2 & x < 1 \\\\ 3 & x \\geq 1 \\end{cases}$$\n$$\\left[\\frac{x^3}{3}\\right]_0^2 = \\left|\\frac{8}{3}\\right| = \\left\\{\\sum_{k=1}^{4} k\\right\\}$$', 'lined'],
  figuren: ['a) Parallelogramm\n[[figur: parallelogramm a=6 b=4 alpha=60° h=?]]\nb) Trapez\n[[figur: trapez a=8 c=5 h=3,5]]\nc) Kreis\n[[figur: kreis r=3 cm]]', 'grid'],
  dreieck: ['## Aufgabe 2\n[[figur: dreieck a=7 b=3 c=5 h_c=? gamma=?]]\n[[figur: rechteck a=6 cm b=4 cm d=?]]', 'lined'],
  graph: ['f(x) = x^3 - 3x\n[[plot: f(x) = x^3 - 3x, -3..3, -4..4; H(-1|2); T(1|-2)]]', 'grid'],
  flaeche: ['[[plot: f(x)=x^2; g(x)=x+2, von -2 bis 3; Fläche zwischen -1..2; S(-1|1); P(2|4)]]\n[[plot: 1/(x-1)+2, -3..5, -2..6; x=1; Asymptote: y=2]]', 'grid'],
  baum: ['## Baumdiagramm\n[[baum: rot 3/5 (rot 2/4, blau 2/4); blau 2/5 (rot 3/4, blau 1/4)]]', 'blank'],
  schriftlich: ['a) addieren\n[[schriftlich: 345 + 278]]\nb) subtrahieren\n[[schriftlich: 1003 - 47,5]]\nc) [[schriftlich: 34 * 12]]', 'grid'],
  klammern: ['$$\\left(\\frac{a+b}{2}\\right)^2 = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$$\n$$\\frac{\\cancel{x} \\cdot 3}{\\cancel{x}} = \\boxed{3}$$\n$$\\sqrt{x^2 + 1} = \\sqrt{\\frac{1}{2}}$$', 'lined'],
  rechenweg: ['## Aufgabe 3\n2x + 4 = 10 | -4\n2x = 6 | :2\nx = 3\n**Ergebnis:** $\\boxed{x = 3}$\nProbe: 2 · 3 + 4 = 10', 'grid'],
  marker: ['# Merke\nDas ist ==wichtig== und das ==auch noch==.\n| Stoff | Masse |\n|---|---|\n| Wasser | 18 |\n| Salz | 58 |\n- eins\n- zwei', 'lined'],
  schaubild: ['Ablauf: Start -> Mitte -> Ende\n\nA -> B und A => B\n__unterstrichen__ und "Zitat"', 'blank'],
};

/** A letter with a stem and a bowl (the l: a stem alone), in the measures of a cut-out glyph. */
function glyph(key: string): Variant {
  const xh = Math.round(XH * MM), w = Math.round(xh * 0.8), baseline = 2 * xh, h = 3 * xh, alpha = new Uint8Array(w * h), r = xh * 0.28;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ring = key !== 'l' && Math.abs(Math.hypot(x - w * 0.52, y - (baseline - xh * 0.4)) - r) <= 2.5, stem = Math.abs(x - w * 0.2) <= 2.5 && y > baseline - xh && y < baseline;
    if (ring || stem) alpha[y * w + x] = 255;
  }
  return { src: key, key, w, h, alpha, baseline, strokeW: 5, entry: null, exit: null } as unknown as Variant;
}

// ---------- what the picture is painted with: a canvas that only notes its strokes ----------

function canvas() {
  const strokes: Ink[] = [];
  let t = [1, 0, 0, 1, 0, 0], paths: Pt[][] = [], dots: Ink[] = [];
  const put = (x: number, y: number): Pt => [t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]];
  const c: any = {
    setTransform: (...m: number[]) => { t = m; }, beginPath: () => { paths = []; dots = []; },
    moveTo: (x: number, y: number) => paths.push([put(x, y)]), lineTo: (x: number, y: number) => paths.at(-1)!.push(put(x, y)),
    arc: (x: number, y: number, r: number) => { dots.push({ pts: [put(x, y)], w: 2 * r, rgba: [] }); },
    stroke: () => { const k = Math.sqrt(Math.abs(t[0] * t[3] - t[1] * t[2])); for (const pts of paths) strokes.push({ pts, w: c.lineWidth * k, rgba: cssRgba(c.strokeStyle ?? '#000')! }); },
    fill: () => strokes.push(...dots),
    fillRect: () => { for (const s of strokes) s.rgba = cssRgba(c.fillStyle)!; }, // the layer is coloured at the end
    strokeRect: () => {}, fillText: () => {}, setLineDash: () => {},
    drawImage: (from: any) => strokes.push(...from.ink()),
  };
  return { width: 0, height: 0, getContext: () => c, ink: () => strokes };
}
beforeAll(() => { vi.stubGlobal('document', { createElement: canvas }); });
afterAll(() => { vi.unstubAllGlobals(); });

// ---------- painting and comparing ----------

const PX = 8, W = Math.ceil(GN_A4.w * PX), H = Math.ceil(GN_A4.h * PX);
/** Round-ended strokes as a bitmap, each widened by grow (mm). */
function paint(strokes: Ink[], grow = 0) {
  const bmp = new Uint8Array(W * H);
  for (const s of strokes) for (let i = s.pts.length > 1 ? 1 : 0; i < s.pts.length; i++) {
    const [ax, ay] = s.pts[Math.max(0, i - 1)], [bx, by] = s.pts[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, r = s.w / 2 + grow;
    for (let y = Math.max(0, Math.floor((Math.min(ay, by) - r) * PX)); y <= Math.min(H - 1, (Math.max(ay, by) + r) * PX); y++) {
      for (let x = Math.max(0, Math.floor((Math.min(ax, bx) - r) * PX)); x <= Math.min(W - 1, (Math.max(ax, bx) + r) * PX); x++) {
        const px = (x + 0.5) / PX - ax, py = (y + 0.5) / PX - ay, u = l ? Math.max(0, Math.min(1, (px * dx + py * dy) / l)) : 0;
        if ((px - u * dx) ** 2 + (py - u * dy) ** 2 <= r * r) bmp[y * W + x] = 1;
      }
    }
  }
  return bmp;
}
// plain loops: four million pixels, several times per sheet
const area = (b: Uint8Array) => { let n = 0; for (let i = 0; i < b.length; i++) n += b[i]; return n; };
const outside = (a: Uint8Array, b: Uint8Array) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] && !b[i]) n++; return n; };
/** A single straight line; the file repeats the last point where the format needs pairs. */
const straight = (s: { pts: Pt[] }) => s.pts.length === 2 || (s.pts.length === 3 && s.pts[1].every((v, i) => v === s.pts[2][i]));
const same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 0.005);

async function sheet(name: string) {
  const [text, background] = SHEETS[name], fit = gnPaper(background, 10, 20);
  const extra = new Set([...SUP, ...SUB, ...Object.keys(SYMBOLS), '–', '€']), t = clean(text, (ch) => extra.has(ch) || /[\p{L}\p{N} .,:;!?'"\-()/+*=%&@•|·°]/u.test(ch));
  const lib = new Map([...new Set([...t, ...'ABCDEMabcdefghxyPQSTH0123456789·=+-,|°αβγ'].filter((c) => !/[\s\u0001-\u001f]/.test(c)))].map((c) => [c, [glyph(c)]])), get = (src: string) => lib.get(src)![0];
  const s: Settings = { xh: 3, lineH: fit.lineH, margin: fit.margin, pageW: GN_A4.w, pageH: GN_A4.h, hasty: 0.3, seed: 7 };
  const { pages } = layout(t, lib, s);
  const file = await goodnotesFile(pages, get, INK, undefined, HEAD, 0, fit.paper, MARK), gn = readGoodnotes(file);
  const read = gn.notes.map((n) => gn.strokes(n.path).map((k): Ink => ({ pts: k.pts.map(([x, y]) => [x / K, y / K]), w: k.width / K, rgba: k.rgba })));
  const picture = pages.map((p: Page) => {
    const c = drawPage(p, { pxPerMm: 20, ink: INK, head: HEAD, mark: MARK, weight: 0, background: 'transparent', pageW: GN_A4.w, pageH: GN_A4.h, lineH: s.lineH, margin: s.margin, crop: false }, get) as never as { ink(): Ink[] };
    return c.ink().map((k) => ({ pts: k.pts.map(([x, y]): Pt => [x / 20, y / 20]), w: k.w / 20, rgba: k.rgba }));
  });
  return { pages, read, picture, file };
}

describe('GoodNotes file against the picture', () => {
  for (const name of Object.keys(SHEETS)) it(name, async () => {
    const { pages, read, picture, file } = await sheet(name);
    const num: Record<string, unknown> = { seiten: pages.length, kb: Math.round(file.length / 1024), fehlt: pages.flatMap((p) => p.missing.map((m) => m.ch)).join('') };
    pages.forEach((_, i) => {
      const f = read[i], p = picture[i];
      for (const [colour, rgba] of Object.entries({ ink: INK, head: HEAD, mark: MARK }).map(([k, v]) => [k, cssRgba(v)!] as const)) {
        const a = f.filter((s) => same(s.rgba, rgba)), b = p.filter((s) => same(s.rgba, rgba));
        if (!a.length && !b.length) continue;
        if (colour === 'mark') for (const s of b) { const [q, r] = s.pts, l = Math.hypot(r[0] - q[0], r[1] - q[1]), k = s.w / 2 / l; s.pts = [[q[0] + (r[0] - q[0]) * k, q[1] + (r[1] - q[1]) * k], [r[0] - (r[0] - q[0]) * k, r[1] - (r[1] - q[1]) * k]]; } // flat ends there, round ones here
        const A = paint(a), B = paint(b);
        num[`${i}${colour}`] = { striche: a.length, dicke: +(area(A) / area(B)).toFixed(3) };
        expect(Math.abs(area(A) / area(B) - 1), `${colour}: as thick as in the picture`).toBeLessThan(0.06);
        expect([outside(A, paint(b, 0.12)), outside(B, paint(a, 0.12))], `${colour}: nothing beside the picture's ink, nothing missing (0.12 mm)`).toEqual([0, 0]);
        expect(area(A) / W / H, 'pen strokes, never a filled area').toBeLessThan(0.03);
        if (process.env.GN_BILD) for (const [n, m] of [['datei', A], ['bild', B]] as const) writeFileSync(`${process.env.GN_BILD}/${name}-${i}${colour}-${n}.pgm`, Buffer.concat([Buffer.from(`P5 ${W} ${H} 255\n`), Buffer.from(m.map((v) => (v ? 0 : 255)))]));
      }
      // every stroke has one of the three colours or is the red box of a missing character
      expect(f.filter((s) => s.rgba[0] > 0.8 && s.rgba[1] < 0.1 && s.rgba[2] < 0.1)).toHaveLength(pages[i].missing.length);
      expect(f.every((s) => [INK, HEAD, MARK, '#d11'].some((c) => same(s.rgba, cssRgba(c)!)))).toBe(true);
      const len = (s: Ink) => s.pts.slice(1).reduce((n, q, k) => n + Math.hypot(q[0] - s.pts[k][0], q[1] - s.pts[k][1]), 0);
      for (const s of f) {
        for (const [x, y] of s.pts) expect(Math.min(x, y, GN_A4.w - x, GN_A4.h - y) - s.w / 2, 'on the paper').toBeGreaterThan(3);
        expect(s.pts.length, 'points of a stroke').toBeLessThan(6 + 4 * len(s));
      }
    });
    expect(file.length / read.flat().length, 'bytes per stroke').toBeLessThan(260);
    if (process.env.GN_BILD) writeFileSync(`${process.env.GN_BILD}/zahlen-${name}.json`, JSON.stringify(num) + '\n');
  });
});

it('draws what stands below a heading in ink, and a dashed line as dashes', async () => {
  const { read } = await sheet('dreieck'), ink = read[0].filter((s) => same(s.rgba, cssRgba(INK)!)), head = read[0].filter((s) => same(s.rgba, cssRgba(HEAD)!));
  expect(Math.max(...head.flatMap((s) => s.pts.map((p) => p[1])))).toBeLessThan(Math.min(...ink.flatMap((s) => s.pts.map((p) => p[1])))); // the heading alone is coloured
  const dashes = ink.filter(straight).map((s) => s.pts).filter(([a, b]) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); return d > 1 && d < 3.5; });
  expect(dashes.length).toBeGreaterThan(10);
});

it('puts the writing on the lines of every GoodNotes paper', async () => {
  // where GoodNotes' own papers have their lines (docs/gn-papier.md), in pt from the top
  for (const [background, lineH, first, pitch] of [['lined', 6.4, 50.25, 17.5], ['lined', 8.7, 49.75, 25], ['grid', 8, 15.75, 16], ['grid', 10, 15.75, 16], ['grid', 12, 15.75, 16]] as const) {
    const fit = gnPaper(background, lineH, 20), g = glyph('l'), text = Array(12).fill('l ll l').join('\n');
    const { pages } = layout(text, new Map([['l', [g]]]), { xh: 0.3 * lineH, lineH: fit.lineH, margin: fit.margin, pageW: GN_A4.w, pageH: GN_A4.h, hasty: 0, seed: 7 });
    const gn = readGoodnotes(await goodnotesFile(pages[0], () => g, INK, undefined, INK, 0, fit.paper));
    const feet = gn.strokes(gn.notes[0].path).filter(straight).map((s) => (Math.max(...s.pts.map((p) => p[1])) + s.width / 2) * 72 / 132); // the stems end on the line
    expect(feet.length).toBeGreaterThan(40);
    const off = feet.map((y) => y - first - pitch * Math.round((y - first) / pitch)).sort((a, b) => a - b);
    expect(Math.abs(off[off.length >> 1]), `${background} ${lineH}`).toBeLessThan(1.5); // pt, half a millimetre
  }
});

it('says so when the file has another number of pages than the preview', () => {
  expect(gnHint([], 'a4', 2, 2)).toBe('');
  expect(gnHint([], 'a4', 3, 2)).toMatch(/^In GoodNotes sind es 3 Seiten statt 2 wie in der Vorschau/);
  expect(gnHint([], 'a4', 1, 2)).toMatch(/^In GoodNotes ist es 1 Seite statt 2/);
});
