import type { PDFPageProxy, PageViewport } from 'pdfjs-dist';

/** One pen stroke of a page: its centre line in px of the page picture (the first pixel covers 0..1), in drawing order; w = pen width in px. */
export interface PenStroke { pts: [number, number][]; w: number }

type Pt = [number, number];
/** A stroke in PDF points, y up. curved: more than a straight line or a box. */
interface Line { pts: Pt[]; w: number; rgb: ArrayLike<number>; curved: boolean }
/** What pdf.js tells about an annotation, as far as it is used here. */
interface Note { id: string; subtype?: string; annotationFlags?: number; hasAppearance?: boolean; inkLists?: ArrayLike<number>[]; color?: ArrayLike<number> | null; borderStyle?: { rawWidth?: number } }

const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const on = ([a, b, c, d]: Pt[], t: number): Pt => { const s = 1 - t; return [0, 1].map((i) => s * s * s * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t * t * t * d[i]) as Pt; };
const times = (m: number[], n: number[]) => [0, 2, 4].flatMap((i) => [0, 1].map((k) => m[k] * n[i] + m[k + 2] * n[i + 1] + (i === 4 ? m[k + 4] : 0)));

/** A pdf.js path (0 x y = move, 1 x y = line, 2 … = curve, 4 = close) as its pieces, each a chain of Bézier curves. */
function pieces(d: ArrayLike<number>) {
  const out: { from: Pt; curves: Pt[][]; curved: boolean }[] = [];
  for (let i = 0, at: Pt = [0, 0]; i < d.length;) {
    const op = d[i++], p = Array.from({ length: [1, 1, 3, 2, 0][op] }, (_, k): Pt => [d[i + 2 * k], d[i + 2 * k + 1]]), to = p.at(-1);
    i += 2 * p.length;
    if (!to) continue;
    if (!op) out.push({ from: to, curves: [], curved: false });
    else if (out.length) { const o = out.at(-1)!; o.curves.push([at, p[0], p.at(-2) ?? to, to]); o.curved ||= op > 1; }
    at = to;
  }
  return out;
}

/** Points on a curve, about one per pt; a line needs only its end. */
const along = (c: Pt[]): Pt[] => { const n = (c[1] !== c[3] && Math.ceil(Math.min(50, far(c[0], c[1]) + far(c[1], c[2]) + far(c[2], c[3])))) || 1; return Array.from({ length: n }, (_, i) => on(c, (i + 1) / n)); };

/**
 * A pressure pen paints every bit of a stroke as an outline with round ends, each made of two arcs: those of one end come first, those of the other last.
 * Their centres and directions give the centre line of the bit. null = something else, like tape with its flat ends.
 */
function bit(curves: Pt[][]): { pts: Pt[]; w: number } | null {
  const arcs = curves.flatMap(([a, b, c, d]) => {
    const l = far(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v = [(d[0] - c[0]) / l, (d[1] - c[1]) / l], turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    const r = (0.75 * l) / Math.tan(Math.abs(turn) / 4), s = Math.sign(turn) * r, m: Pt = [a[0] - u[1] * s, a[1] + u[0] * s];
    return Math.abs(turn) > 0.8 && Math.abs(Math.hypot(...v) - 1) < 0.1 && Math.abs(far(d, m) - r) < 0.05 * r ? [{ m, r, u }] : [];
  });
  if (!arcs.length) return null;
  const q = arcs[0], last = arcs.at(-1)!, p = arcs.find((e) => far(e.m, last.m) < 0.1 * e.r)!, h = far(p.m, q.m) / 3;
  const pts = [p.m, ...along([p.m, [p.m[0] - p.u[0] * h, p.m[1] - p.u[1] * h], [q.m[0] - q.u[0] * h, q.m[1] - q.u[1] * h], q.m])];
  // rounded boxes have arcs too, but their outline does not run along this line
  return curves.every((c) => pts.some((x) => far(x, c[3]) < 1.3 * Math.max(p.r, q.r) + 1)) ? { pts, w: p.r + q.r } : null;
}

/** The bits in a row: some are outlined from their far end and need turning. */
function joined(bits: Pt[][]): Pt[] {
  const gap = (x: Pt, b = [x]) => Math.min(far(x, b[0]), far(x, b.at(-1)!)), out: Pt[] = [];
  for (const b of bits) {
    const at = out.at(-1);
    if (at ? far(at, b[0]) > far(at, b.at(-1)!) : gap(b[0], bits[1]) < gap(b.at(-1)!, bits[1])) b.reverse();
    out.push(...b);
  }
  return out;
}

/**
 * The strokes as they are painted: per annotation (key = its id) and straight on the page (key ''). GoodNotes writes each stroke twice, and only this one is exact:
 * in quick strokes /InkList leaves the ink by up to a millimetre, and /BS /W is not the width of a pressure pen.
 * [] = the annotation paints something else than a pen: a highlighter (see-through or multiplied) or tape.
 */
function painted(fn: number[], args: any[], OPS: Record<string, number>) {
  const out = new Map<string, Line[]>([['', []]]), images = new Set(Object.keys(OPS).filter((k) => /^paint.*Image/.test(k)).map((k) => OPS[k]));
  const fresh = (m = [1, 0, 0, 1, 0, 0]) => ({ m, w: 1, cap: 0, CA: 1, ca: 1, blend: false, line: '#000000', fill: '#000000' });
  let s = fresh(), stack: typeof s[] = [], id = '', forms = 0, unsure = false;
  const path = (d: Float32Array, pen: boolean) => {
    const m = s.m, k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), put = ([x, y]: Pt): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const rgb = [1, 3, 5].map((i) => parseInt((pen ? s.line : s.fill).slice(i, i + 2), 16)), clear = (pen ? s.CA : s.ca) < 0.8 || s.blend, to = out.get(id) ?? [], ps = pieces(d);
    const bits = pen || clear ? [] : ps.map((p) => bit(p.curves)).filter((b) => !!b), n = bits.reduce((sum, b) => sum + b.pts.length, 0);
    if (!pen && !clear && !n) { // a filled shape: tape is one of many pieces; a single outline may be another app's pen, then /InkList has to do
      if (!id) unsure ||= ps.some((p) => p.curved);
      if (ps.length < 2) return;
    }
    out.set(id, to);
    if (n) to.push({ pts: joined(bits.map((b) => b.pts)).map(put), w: (k * bits.reduce((sum, b) => sum + b.w * b.pts.length, 0)) / n, rgb, curved: bits.length > 1 });
    // on the page itself, lines with flat ends are drawings and rulings
    if (pen && !clear && (id || s.cap === 1)) for (const p of ps) to.push({ pts: [p.from, ...p.curves.flatMap(along)].map(put), w: s.w * k, rgb, curved: p.curved || p.curves.length > 4 });
  };
  fn.forEach((op, i) => {
    const a = args[i];
    if (op === OPS.save) stack.push({ ...s });
    else if (op === OPS.restore) s = stack.pop() ?? s;
    else if (op === OPS.transform) s.m = times(s.m, a);
    else if (op === OPS.setLineWidth) s.w = a[0];
    else if (op === OPS.setLineCap) s.cap = a[0];
    else if (op === OPS.setStrokeRGBColor) s.line = a[0];
    else if (op === OPS.setFillRGBColor) s.fill = a[0];
    else if (op === OPS.setGState) for (const [k, v] of a[0]) { if (k === 'CA' || k === 'ca') s[k as 'CA'] = v; else if (k === 'BM') s.blend = v !== 'source-over'; }
    else if (op === OPS.paintFormXObjectBegin) { stack.push({ ...s }); forms++; if (a[0]) s.m = times(s.m, a[0]); }
    else if (op === OPS.paintFormXObjectEnd) { s = stack.pop() ?? s; forms--; }
    else if (op === OPS.beginAnnotation) { id = a[0]; s = fresh(times(a[2], a[3])); stack = []; }
    else if (op === OPS.endAnnotation) id = '';
    else if (images.has(op)) unsure ||= !id;
    else if (op === OPS.constructPath && (id || !forms) && [OPS.stroke, OPS.fill, OPS.eoFill].includes(a[0]) && ArrayBuffer.isView(a[1][0])) path(a[1][0] as Float32Array, a[0] === OPS.stroke); // GoodNotes' paper is a form
  });
  // nothing on the page itself says what is handwriting, so: mostly curves, and no pictures or other shapes that could hold more of it
  const flat = out.get('')!;
  if (unsure || 2 * flat.filter((l) => l.curved).length < flat.length) out.set('', []);
  return out;
}

/** Leaves out what is no handwriting although painted like it: opaque markers (over 4 mm and far wider than the other strokes; a heading pen stays), and white or pale yellow on light paper. */
function pens(all: Line[]): Line[] {
  const mid = all.map((l) => l.w).sort((a, b) => a - b)[all.length >> 1], pale = ({ rgb: c }: Line) => 0.21 * c[0] + 0.72 * c[1] + 0.07 * c[2] > 215, dark = 2 * all.filter(pale).length > all.length; // mostly pale: dark paper
  return all.filter((l) => !(l.w > 12 && l.w > 4 * mid) && (dark || !pale(l)));
}

/** The lines of an annotation without readable appearance. pdf.js writes 0 0 for what is no number. rawWidth is /W (`width` may be a made-up 1), or 1 if there is none, as PDF wants it. */
const listed = (n: Note): Line[] => [...n.inkLists ?? []].map((l) => ({
  pts: Array.from({ length: l.length >> 1 }, (_, i): Pt => [l[2 * i], l[2 * i + 1]]).filter(([x, y]) => x || y), w: n.borderStyle?.rawWidth || 1, rgb: n.color ?? [0, 0, 0], curved: true,
}));

/**
 * The handwriting on a PDF page as strokes, [] if the PDF holds none.
 * GoodNotes: "bearbeitbar" has one Ink annotation per stroke, "reduziert" the same strokes as page content. Pencil strokes are pictures in both, so they are missing here.
 */
export async function strokesOf(page: PDFPageProxy, viewport: PageViewport): Promise<PenStroke[]> {
  try {
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const [notes, ops] = await Promise.all([page.getAnnotations() as Promise<Note[]>, page.getOperatorList()]);
    const paint = painted(ops.fnArray, ops.argsArray, OPS), ink = notes.filter((n) => n.subtype === 'Ink' && !((n.annotationFlags ?? 0) & 0x23)); // not invisible, hidden or "no view"
    const own = pens(ink.flatMap((n) => { const l = paint.get(n.id); return l && (n.hasAppearance || !l.length) ? l : listed(n); }));
    const t = viewport.transform, k = Math.hypot(t[0], t[1]);
    return (own.length ? own : pens(paint.get('')!)).map((l) => ({
      pts: l.pts.map(([x, y]) => viewport.convertToViewportPoint(x, y) as Pt).filter((p, i, all) => !i || far(p, all[i - 1]) > 0.01), w: l.w * k,
    })).filter((s) => s.pts.length && s.pts.every((p) => Number.isFinite(p[0] + p[1])));
  } catch { return []; } // then the scan reads the picture
}
