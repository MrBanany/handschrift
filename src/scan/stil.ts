import { lazy, optimize } from '../glyphstore/optimize';
import type { Variant } from '../glyphstore/types';
import { inkX, layout, profile, type Settings } from '../renderer/layout';
import { summarize, WIDE, type TextStyle } from '../segmentation/style';
import type { Word } from './page';

/** mm: px per mm of a page. sure: that is its true size, not a guess from a photo. */
export interface Sheet { mm: number; sure: boolean }
/** What the pages say about the writing. Without a page of known size only the gaps, which are measured in x-heights. */
export type Learned = Partial<TextStyle> & { lines: number };
/** One line of the pages as it was written: ink only, base = row of its baseline, mm = px per mm (0: not known), xh in px. */
export interface Original { text: string; w: number; h: number; alpha: Uint8Array; base: number; mm: number; xh: number }

const PAD = 2; // px around the ink of a word, see cutPage
const START = 1; // mm the app begins a line to the right of its margin, on average (newLine in renderer/layout)
const TEMPO = 0.3; // the app's usual haste
const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];
const LETTERS = /^\p{L}+$/u;

/** The samples ready for layout(), evened out as the app does it. */
export function library(vs: Variant[]) {
  const tuned = optimize(vs, 0.4), lib = new Map<string, Variant[]>();
  for (const v of tuned.variants) { lazy(v, 'prof', () => profile(v.alpha, v.w, v.h, v.baseline)); lib.set(v.key, [...(lib.get(v.key) ?? []), v]); }
  return { ...tuned, lib };
}

/** The words of every line, from left to right. */
function linesOf(words: Word[]) {
  const by = new Map<string, Word[]>();
  for (const w of words) { const k = `${w.page}/${w.line}`; by.set(k, [...(by.get(k) ?? []), w]); }
  return [...by.values()].map((l) => l.sort((a, b) => a.x - b.x));
}

/** Size, line spacing, gaps, margin and pen of the pages the words come from. vs: the letters found, for the gap the app needs to write words as wide as these. */
export function learnStyle(words: Word[], sheets: Map<number, Sheet>, vs: Variant[]): Learned {
  const lines = linesOf(words), known = lines.filter((l) => sheets.get(l[0].page)?.sure), mid = new Map<number, number>();
  for (const p of sheets.keys()) { const xs = words.filter((w) => w.page === p).map((w) => w.x + w.w / 2); if (xs.length) mid.set(p, median(xs)); }
  const size = summarize(known.map((l) => {
    const [w] = l, { mm } = sheets.get(w.page)!;
    return { page: w.page, xh: w.xh / mm, baseline: (w.y + w.mid + w.slope * (mid.get(w.page)! - w.x) + w.xh / 2) / mm, gaps: [] };
  }).sort((a, b) => a.page - b.page || a.baseline - b.baseline));
  const pens = words.flatMap((w) => (w.ink ?? []).flatMap((s) => s.pts.map(() => s.w / sheets.get(w.page)!.mm))); // long strokes count more, a dot is no measure. A photo is too coarse to tell 0.3 from 0.4 mm
  const starts = known.map((l) => (l[0].x + PAD) / sheets.get(l[0].page)!.mm).sort((a, b) => a - b);

  const between = lines.flatMap((l) => l.slice(1).flatMap((b, i) => {
    const a = l[i], gap = (b.x - a.x - a.w + 2 * PAD) / b.xh;
    return b.nr === a.nr + 1 && LETTERS.test(a.text.join('')) && LETTERS.test(b.text.join('')) && gap > 0 && gap < WIDE ? [gap] : [];
  }));
  const wordGap = between.length > 5 ? Math.max(0.4, median(between) + 0.15 * TEMPO) : undefined, letterGap = gapLike(words, vs); // layout() takes that much off again

  return {
    lines: lines.length, pages: sheets.size,
    ...(size && { xh: size.xh, lineH: size.lineH, margin: Math.max(0, starts[Math.floor(starts.length * 0.3)] - START) }), // lists and headings start further in
    ...(pens.length > 200 && { pen: median(pens) }),
    ...(wordGap !== undefined && letterGap !== undefined && { wordGap, letterGap }),
  };
}

/** The gap between letters (x-heights) at which the app writes these words as wide as they stand on the pages. */
function gapLike(words: Word[], vs: Variant[]): number | undefined {
  const { lib } = library(vs), XH = 2.6;
  const of = words.filter((w) => w.text.length > 2 && LETTERS.test(w.text.join('')) && w.text.every((c) => lib.has(c))).slice(0, 80);
  if (of.length < 6) return undefined;
  const off = (letterGap: number) => median(of.map((w, seed) => {
    const s: Settings = { xh: XH, lineH: 12, margin: 5, pageW: 400, pageH: 60, hasty: TEMPO, seed, letterGap };
    const xs = layout(w.text.join(''), lib, s).pages[0].glyphs.map(({ g, m }) => inkX(g, m));
    return ((w.w - 2 * PAD) / w.xh - (Math.max(...xs.map((x) => x[1])) - Math.min(...xs.map((x) => x[0]))) / XH) / (w.text.length - 1);
  }));
  let gap = 0.15;
  for (let i = 0; i < 4; i++) gap = Math.min(0.8, Math.max(0.03, gap + off(gap)));
  return gap;
}

/** A line to show beside the app's own writing: as long as fits, every character of it known. */
export function bestLine(words: Word[], sheets: Map<number, Sheet>, vs: Variant[]): Original | null {
  const have = new Set(vs.map((v) => v.key));
  let best: Word[] = [], most = 0;
  for (const l of linesOf(words)) for (let i = 0; i < l.length; i++) for (let j = i, n = 0; j < l.length && (j === i || l[j].nr === l[j - 1].nr + 1) && l[j].text.every((c) => have.has(c)); j++) {
    n += l[j].text.length + 1;
    if (n > 42) break;
    if (n > most) { most = n; best = l.slice(i, j + 1); }
  }
  if (most < 10) return null;
  const x0 = best[0].x, y0 = Math.min(...best.map((w) => w.y)), W = Math.max(...best.map((w) => w.x + w.w)) - x0, H = Math.max(...best.map((w) => w.y + w.h)) - y0, alpha = new Uint8Array(W * H), [a] = best, sheet = sheets.get(a.page)!;
  for (const w of best) for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) { const p = (w.y - y0 + y) * W + w.x - x0 + x; alpha[p] = Math.max(alpha[p], w.alpha[y * w.w + x]); }
  return { text: best.map((w) => w.text.join('')).join(' '), w: W, h: H, alpha, base: a.y - y0 + a.mid + (a.slope * W) / 2 + a.xh / 2, mm: sheet.sure ? sheet.mm : 0, xh: a.xh };
}
