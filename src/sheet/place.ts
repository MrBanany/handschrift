import { inkStrokes, type InkStroke } from '../export/goodnotes';
import type { Variant } from '../glyphstore/types';
import { clean } from '../renderer/clean';
import { layout, type Settings } from '../renderer/layout';
import { FRAC, RECHNEN } from '../renderer/markers';
import type { Spot } from './detect';

/** The chosen handwriting and how it is set. */
export interface Pen { lib: Map<string, Variant[]>; get: (src: string) => Variant; s: Settings; ink: string; weight: number }
/** An answer as pen strokes, mm from the field's top left corner. */
export interface Written { strokes: InkStroke[]; missing: string[]; fits: boolean; xh: number }

/** Smallest small letters (mm) that are still easy to read, about 9 pt print; in tiny boxes a little less. */
export const MIN_XH = 1.3;
const BOX_LINE = 3.1; // line spacing in a box without lines, in x-heights
const LIFT = 0.3; // mm between the writing and the line it stands on
const HANG = 2.5; // mm a g may always hang below the last line; small writing would otherwise never fit, however short
export const isTick = (f: Spot) => !f.rows && f.w < 6 && f.h < 6;

function extent(strokes: InkStroke[]) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const { pts, w } of strokes) for (const [x, y] of pts) { x0 = Math.min(x0, x - w / 2); x1 = Math.max(x1, x + w / 2); y0 = Math.min(y0, y - w / 2); y1 = Math.max(y1, y + w / 2); }
  return { x0, x1, y0, y1 };
}

/** In a field these are signs and numbers, not the marks of a quote or a list: ">", "> 5", "- 3", "+ 4". */
const signs = (t: string) => t.replace(/^([ \t]*)>[ \t]*/gm, '$1$$>$$ ').replace(/^([ \t]*[-+])[ \t]+(?=\d[\d.,/ ]*$)/gm, '$1').trim();

/** Writes an answer into a field: as big as usual, smaller if it has to be, never over the edge (only a cross sticks out of its box a little, like a real one). fits = false: no strokes, it is too long. max: biggest small letters (mm). */
export function place(text: string, f: Spot, pen: Pen, seed = 1, max = pen.s.xh): Written {
  const has = (c: string) => pen.lib.has(c), cross = isTick(f) && text.trim().length === 1, pad = f.rows ? 0.4 : cross ? -0.5 : Math.min(1.5, 0.1 * Math.min(f.w, f.h)), W = f.w - 2 * pad, H = f.h - 2 * pad, pitch = f.rows ? f.h / f.rows : 0;
  const all = clean(signs(text), has).replace(new RegExp(`\\n{2,}(?=${RECHNEN[0]})|(?<=${RECHNEN[1]})\\n{2,}`, 'g'), '\n') /* a calculation has air of its own */, line = clean(signs(text).replace(/([^\s.,;:!?])\s*\n\s*/g, '$1, ').replace(/\s*\n\s*/g, ' '), has); // line: for a field with a single one
  let missing: string[] = [];
  const least = Math.min(f.h, pitch || f.h) < 5.5 ? 1 : MIN_XH;
  for (let xh = Math.max(least, cross ? 0.8 * H : Math.min(max, pitch ? 0.4 * pitch : 0.55 * H)); ; xh = Math.max(least, 0.94 * xh)) {
    const lineH = pitch || BOX_LINE * xh, one = f.rows === 1 || (!f.rows && H < 1.7 * lineH);
    for (const pageW of one ? [2000] : [W + 3, W]) { // a line never fills its width exactly: try with a little more first
      const r = layout(one ? line : all, pen.lib, { ...pen.s, xh, lineH, margin: 0, pageW, pageH: 5000, seed });
      missing = [...r.missing];
      const strokes = inkStrokes(r.pages[0], pen.get, pen.weight).filter((s) => !s.mark), e = extent(strokes);
      if (!strokes.length) return { strokes: [], missing, fits: true, xh };
      const w = e.x1 - e.x0, h = e.y1 - e.y0;
      const up = f.rows === 1 && line.includes(FRAC[0]) ? Math.max(LIFT, e.y1 - f.h + LIFT) : f.rows ? LIFT : 0; // a fraction stands on the line with its lower half, too
      if (w > W || (f.rows ? e.y0 - up < -0.8 || e.y1 - up > f.h + Math.max(HANG, 1.6 * xh) : h > H)) continue;
      // a calculation on squared paper: moved by whole squares only, so that every digit stays in its own
      const sq = f.squared && all.includes(RECHNEN[0]) ? pitch / 2 : 0, back = sq && -sq * Math.max(0, Math.ceil((e.x1 - f.w) / sq));
      const free = W - w, dx = sq && e.x0 + back > -0.5 ? back : pad - e.x0 + (!f.rows && f.w < 26 ? free / 2 : Math.min(free / 2, f.rows === 1 ? 1.5 : 0.5));
      const dy = f.rows ? -up : pad - e.y0 + (r.pages[0].lines.length === 1 && f.h < 18 ? (H - h) / 2 : Math.min((H - h) / 2, 1));
      return { strokes: strokes.map((s) => ({ ...s, pts: s.pts.map(([x, y]): [number, number] => [x + dx, y + dy]) })), missing, fits: true, xh };
    }
    // too long for the line even in small letters: two small rows above it, the way pupils squeeze it in, if each gets 5.5 mm and stays readable
    if (xh <= least) return f.rows === 1 && f.h >= 11 && /\S\s+\S/.test(text) ? place(text.replace(/\s*\n\s*/g, ' '), { ...f, rows: 2 }, pen, seed, max) : { strokes: [], missing, fits: false, xh };
  }
}

/** One hand writes one size: the biggest small letters (mm) for a whole page, from the size each answer could have. An answer that had to be squeezed in does not count. */
export function evenSize(sizes: number[]): number {
  const top = Math.max(...sizes);
  return Math.min(...sizes.filter((s) => s >= 0.8 * top));
}

/** How much fits into a field, in words for the AI. Measured with this handwriting, a little on the safe side. */
export function roomOf(pen: Pen): (f: Spot) => string {
  const sample = 'Die Antwort steht in einem kurzen Satz auf dem Blatt', { pages } = layout(sample, pen.lib, { ...pen.s, margin: 0, pageW: 5000, pageH: 5000, seed: 1 });
  const e = extent(inkStrokes(pages[0], pen.get)), per = (e.x1 - e.x0) / sample.length / pen.s.xh; // width of a character in x-heights
  return (f) => {
    if (isTick(f)) return 'Kästchen zum Ankreuzen: x oder [leer]';
    const pitch = f.rows ? f.h / f.rows : 0, xh = Math.max(MIN_XH, 0.85 * Math.min(pen.s.xh, pitch ? 0.4 * pitch : 0.5 * f.h)), rows = f.rows || Math.max(1, Math.floor((f.h - 2) / (BOX_LINE * xh)));
    const chars = Math.max(1, Math.floor((0.92 * (f.w - 2)) / (per * xh))), words = Math.floor((rows * chars) / 7);
    return rows === 1 || words < 2 ? `höchstens ${chars * rows} Zeichen` : `${rows} Zeilen, höchstens ${words} Wörter`;
  };
}
