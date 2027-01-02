import { HIGH, LIFTS, connectionModel, makeConnector, type Connector, type Library } from '../connectors/connect';
import { QUOTE } from '../glyphstore/optimize';
import type { Anchor, GlyphMeta } from '../glyphstore/types';
import { MM, XH } from '../template/layout';
import { SUB, SUB_LETTERS, SUP, SUP_LETTERS } from './clean';
import { withoutWideGaps } from './gaps';
import { shape } from './formeln';
import { flat as flatFrac } from './latex';
import { decodeDiagram, diagramAsLines, planDiagram, type DiagramPlan } from './diagram';
import { ARROW, BOX, CARD, CIRC, CORNELL, DIAGRAM, EMPH, FORM, FRAC, HEAD, INDENT, MAP, MARK, NOTE, RECHNEN, ROOT, SP, STRUCT, TABLE } from './markers';
import { decodeMap, mapAsList, planMindmap, type MapPlan, type MapText } from './mindmap';
import { figurSpec, figurText, planFigur } from './figur';
import { decodePlot, parsePlot, planPlot, RAUM, type PlotPlan } from './plot';
import { planRaum } from './raum';
import { glued } from './prosa';
import { planRechnen, rechnenAsLines, type RechnenPlan } from './rechnen';
import { breakRank, breakRows, isProgram, isRel, parseStep, type Step } from './steps';
import { molecule, type Molecule } from './structure';

/** Gap between words (x-heights, ink to ink) when none was learned. */
export const DEFAULT_WORD_GAP = 1.1;

export interface Settings {
  xh: number; // x-height on the page (mm)
  lineH: number; // line spacing (mm)
  margin: number; // mm
  pageW: number; pageH: number; // mm
  hasty: number; // 0 = tidy, 1 = hasty
  seed: number;
  letterGap?: number | null; // learned gap between letters (x-heights), see glyphstore/optimize
  wordGap?: number | null; // learned gap between words (x-heights), see segmentation/style
  pen?: number | null; // learned width of the pen (mm), see segmentation/style
  cursive?: boolean; // joined-up writing: letters inside a word are always joined
  bridges?: boolean; // false: the letters bring their own joins (a joined-up font), draw no extra bridge strokes
}

/** Canvas-order affine: x' = a x + c y + e, y' = b x + d y + f. Glyph px -> page mm. */
export type Mat = [number, number, number, number, number, number];
export interface Placed { g: GlyphMeta; m: Mat; accent?: boolean } // accent: written in the heading colour
export interface Missing { ch: string; x: number; y: number; w: number; h: number }
/** A written line as plain text (alt text of the preview). */
export interface Line { text: string }
/** Highlighter stroke behind text: from (x0, y0) to (x1, y1) along its middle, h tall (mm). */
export interface Mark { x0: number; y0: number; x1: number; y1: number; h: number }
export interface Page { glyphs: Placed[]; connectors: Connector[]; missing: Missing[]; lines: Line[]; marks: Mark[]; pen?: number } // pen: how wide the pen draws (mm), see evenWidth

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tf = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const dir = (m: Mat, a: Anchor): [number, number] => {
  const x = m[0] * a.dx + m[2] * a.dy, y = m[1] * a.dx + m[3] * a.dy, l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

/** Left/right edge of the actual ink (mm), not the slanted bitmap box, so word gaps look even. */
export function inkX(g: GlyphMeta, m: Mat): [number, number] {
  let l = Infinity, r = -Infinity;
  const p = g.prof;
  if (p) for (let i = 0; i < BANDS.length; i++) { // plain loop: called for every letter of the text at every keystroke
    const y = g.baseline + BANDS[i], L = p.l[i], R = p.r[i];
    if (L != null) l = Math.min(l, m[0] * L + m[2] * y + m[4]);
    if (R != null) r = Math.max(r, m[0] * R + m[2] * y + m[4]);
  }
  if (l > r) { const xs = [[0, 0], [g.w, 0], [0, g.h], [g.w, g.h]].map(([x, y]) => tf(m, x, y)[0]); return [Math.min(...xs), Math.max(...xs)]; }
  return [l, r];
}

/** Top and bottom of the actual ink (mm), from the profile bands; the bitmap box otherwise. */
type Pt = [number, number];
/** A calculation step as planSteps() places it: at = token number -> its place (mm from base), rows = tokens that begin a new row, hang = where anything else wraps to, end = its right edge. */
interface StepPlan { tokens: string[]; at: Map<number, number>; rows: Set<number>; hang: number; end: number; base: number; tight?: boolean; need?: number } // tight: written without the empty lines between the steps; need: lines of the whole calculation (on its first step)
/** How a line pulled straight by hand is off: tilt (degrees, spread), ends that run over or stop short and their sideways move at most (x-heights), bow (share of its length). */
interface Feel { tilt: number; end: number; maxOff: number; bow: number }
/** Underlines, frames, boxes, fraction bars, arrow heads: only a hair off. */
const FINE: Feel = { tilt: 0.25, end: 0.08, maxOff: 0.12, bow: 0 };
/** Arrows and lines of a diagram, a graph's axes. */
const LINE: Feel = { tilt: 0.6, end: 0.12, maxOff: 0.35, bow: 0.006 };
/** Mind-map branches: drawn more freely, a slight bow and their own angle. */
const FREE: Feel = { tilt: 1.5, end: 0.15, maxOff: 0.7, bow: 0.035 };
/** How far a box drawn around text reaches below its last baseline, in x-heights: clear of the descenders (see diagram.ts boxBottom). */
const BOX_DOWN = 1;

export function inkY(g: GlyphMeta, m: Mat): [number, number] {
  const L = g.prof?.l ?? [], a = L.findIndex((x) => x != null);
  let z = L.length - 1;
  while (z > a && L[z] == null) z--;
  const t = a > 0 ? g.baseline + BANDS[a] - BAND / 2 : 0, u = a < 0 ? g.h : g.baseline + BANDS[z] + BAND / 2; // ink in the topmost band may go on above it (a raised digit)
  return [m[3] * t + m[5], m[3] * u + m[5]];
}

/**
 * Split a word into the largest available samples: whole word > word part (up to 5 letters, e.g. "keit") > pair > single letter.
 * rand: then a multi-letter sample is sometimes passed over for the single letters (when those all exist), so one written
 * "st" does not stand in for every s-t of the text. Kept more often the more variants of it there are.
 */
export function segment(word: string, lib: Library, rand?: () => number): string[] {
  const out: string[] = [];
  const use = (key: string) => lib.has(key) && (!rand || ![...key].every((c) => lib.has(c)) || rand() < Math.min(0.8, 0.4 + 0.15 * lib.get(key)!.length));
  for (const run of word.match(/\p{L}+|[^\p{L}]/gu) ?? []) {
    const chars = [...run];
    if (chars.length > 1 && use(run)) { out.push(run); continue; }
    for (let i = 0; i < chars.length;) {
      const len = [5, 4, 3, 2].find((n) => i + n <= chars.length && n < chars.length && use(chars.slice(i, i + n).join('')));
      if (len) { out.push(chars.slice(i, i + len).join('')); i += len; }
      else out.push(chars[i++]);
    }
  }
  return out;
}

/** Raised/lowered digits and letters, charges and the prime: small marks next to a letter, see layoutWord. */
const LOWERED = new Set([...SUB, ...Object.values(SUB_LETTERS)]);
/** A roman equation number: right behind a "|" it would read "|||". */
const ROMAN = /^[IVX]+[:.]?$/;
/** A line of a system of equations: "II: … = …", "… = … | II - I", "I + II". Only there roman numbers get their bars; when in doubt (prose, I as the current) none. */
const SYSTEM = [/^[^\p{L}\p{N}]*(?=[IVX]*I)[IVX]{1,4}'?[:)].*=/u, /=.*\|\s*(?:\d+\s*·\s*)?(?=[IVX]*I)[IVX]{1,4}(?!\p{L})/u,
  /(?<!\p{L}|(?:Kapitel|Band|Teil|Akt|Szene|Klassen?|Phasen?|Stufen?) )(?:(?=[IVX]*I)[IVX]{2,4}\s*[+\-–−]\s*(?:\d\s*·\s*)?(?=[IVX]*I)[IVX]{1,4}|I\s*[+\-–−]\s*(?:\d\s*·\s*)?(?=[IVX]*I)[IVX]{2,4})(?!\p{L})/u];
/** A roman number on its own in a sentence, "Probe in II", "x in I einsetzen": II and more behind a word like these or in a text with a system of equations, a single I only with both. A king (Wilhelm II.) has none. */
const NUMERAL = /^\(?(?=[IVX]*I)[IVX]{1,4}[):.,;!?]*$/, BEFORE = /^(?:in|aus|mit|nach|Gleichung|Zeile)$/;
const isSystem = (line: string) => SYSTEM.some((r) => r.test(line.replace(/\uF709c\d+\uF70A/g, '').replace(/[\u0010\uF70A]/g, ' '))); // behind a brace too
/** No word of the language in it: 3(x-2), P(A|B), sin(2x). There brackets and operators get room, in prose they stay as they are. */
const isMath = (w: string) => !/\p{L}{3}/u.test(w.replace(/sin|cos|tan|log|lim|max|min/g, ' '));
const SMALL = new Set([...SUP, ...SUB, ...Object.values(SUP_LETTERS), ...Object.values(SUB_LETTERS), '⁺', '⁻', "'", '′']);

/** Within this distance (mm) the same sample of a letter is not used again if another one is free. */
const COPY_ROOM = 40;

const PEN = 0.35; // mm: a ballpoint in GoodNotes, until the person's own pen was measured

interface WordItem { g: GlyphMeta; m: Mat; join: boolean; from?: Anchor; to?: Anchor }
/** Pen stroke of a formula (fraction bar, root hook and bar) from (x0, y0) to (x1, y1), mm relative to the word's baseline; c: the two control points of a curved one (a tall bracket). */
interface Bar { x0: number; y0: number; x1: number; y1: number; c?: [number, number, number, number]; deco?: boolean } // deco: belongs to a letter, makes no formula of the word

/**
 * Splits a formula at the separators that stand outside every fraction, root and FORM;
 * without a separator: into plain text and whole fractions / roots / FORMs (which may hold more inside).
 */
export function topLevel(t: string, sep?: string): string[] {
  const out = [''];
  let depth = 0;
  for (const c of t) {
    const open = c === FRAC[0] || c === ROOT[0] || c === FORM[0], close = c === FRAC[2] || c === ROOT[2] || c === FORM[2];
    if (open && !depth++ && !sep && out.at(-1)) out.push('');
    if (close) depth = Math.max(0, depth - 1);
    if (!depth && c === sep) out.push('');
    else out[out.length - 1] += c;
    if (close && !depth && !sep) out.push('');
  }
  return out;
}

const isLetter = (c: string) => /\p{L}/u.test(c);

/**
 * Joined-up writing without a detected entry/exit stroke: join at the ink nearest the baseline,
 * on the right ('r', leaving) or left ('l', arriving), pen moving up and to the right. high: nearest the x-height instead, pen moving flat (after b, o, r, v, w).
 */
function inkAnchor(g: GlyphMeta, side: 'l' | 'r', high = false): Anchor | null {
  const xs = g.prof?.[side];
  if (!xs) return null;
  // bands inside the x-height zone, the one closest to the baseline (or the x-height) first
  const order = BANDS.map((b, i) => [b, i] as const).filter(([b]) => b < 0 && b > -XH * MM).sort((a, b) => (high ? a[0] - b[0] : b[0] - a[0]));
  for (const [b, i] of order) {
    const x = xs[i];
    if (x != null) return { x, y: g.baseline + b, dx: high ? 1 : 0.85, dy: high ? 0 : -0.5, w: g.strokeW };
  }
  return null;
}

/**
 * Samples cut out of joined words end where the pen ran on. Of those, take the ones that fit here: the connecting stroke arrives as high as the
 * last letter left off, and no loose end at the start or end of a word. Other samples (template, app) all fit equally.
 */
function fitting(pool: GlyphMeta[], before: GlyphMeta | null, after: boolean, cursive: boolean): GlyphMeta[] {
  if (pool.length < 2 || !pool.some((v) => v.cut)) return pool;
  const out = !!before?.cut?.includes('r') && before.exit ? before.exit.y - before.baseline : null, size = XH * MM;
  const cost = pool.map((v) => {
    const l = !!v.cut?.includes('l'), r = !!v.cut?.includes('r');
    const left = out !== null ? (l && v.entry ? Math.min(1, (1.5 * Math.abs(v.entry.y - v.baseline - out)) / size) : 1) : l ? 0.7 : 0;
    // the joined-up sample has every letter for both kinds of joins (sample.ts joinedLetters): behind one that leaves high up the one cut out behind an o
    const turn = out !== null && l && v.src.startsWith('muster:') && v.src.includes(':o-') !== HIGH.test(before!.key) ? 1 : 0;
    return turn + left + (after ? (cursive && !r ? 0.5 : 0) : r ? 0.7 : 0);
  }), best = Math.min(...cost);
  return pool.filter((_, i) => cost[i] <= best + 0.15);
}

/** Two straight stems side by side ("In", "ni") look closer than round letters with the same gap: how much more air they want (x-heights). */
function wallAir(pg: GlyphMeta, pm: Mat, g: GlyphMeta, m: Mat): number {
  const gaps = BANDS.flatMap((b, i) => {
    const R = pg.prof?.r[i], L = g.prof?.l[i];
    return b < -XH * MM || b > 0 || R == null || L == null ? [] : [m[0] * L + m[2] * (g.baseline + b) - pm[0] * R - pm[2] * (pg.baseline + b)];
  });
  if (gaps.length < 3) return 0;
  const least = Math.min(...gaps), uneven = gaps.reduce((a, x) => a + x - least, 0) / gaps.length / (Math.hypot(m[0], m[1]) * XH * MM);
  return Math.max(0, 0.06 - 0.4 * uneven);
}

/** Band centres of GlyphMeta.prof, relative to the baseline in glyph px (see segmentation/analyze profiles). */
export const BAND = (XH * MM) * 0.35;
export const BANDS = Array.from({ length: 10 }, (_, i) => -2.6 * XH * MM + (i + 0.5) * BAND);

export function profile(alpha: Uint8Array, w: number, h: number, baseline: number): NonNullable<GlyphMeta['prof']> {
  const l: (number | null)[] = BANDS.map(() => null), r: (number | null)[] = BANDS.map(() => null);
  for (let y = 0; y < h; y++) {
    const i = Math.floor((y - baseline + 2.6 * XH * MM) / BAND);
    if (i < 0 || i >= BANDS.length) continue;
    for (let x = 0; x < w; x++) if (alpha[y * w + x] >= 128) {
      l[i] = Math.min(l[i] ?? x, x);
      r[i] = Math.max(r[i] ?? x, x);
    }
  }
  return { l, r };
}

/**
 * Smallest x shift of the next glyph so its ink clears the previous glyph's ink band by band,
 * like real letters fitting together ("T" + "e" tucks under the bar). null when profiles are missing.
 */
function opticalShift(pg: GlyphMeta, pm: Mat, g: GlyphMeta, m: Mat, skipR: number[] = [], skipL: number[] = []): number | null {
  if (!pg.prof || !g.prof) return null;
  let need = -Infinity;
  const rs = pg.prof.r, gl = g.prof.l;
  for (let i = 0; i < rs.length; i++) {
    const R = rs[i];
    if (R === null || skipR.includes(i)) continue;
    const pr = pm[0] * R + pm[2] * (pg.baseline + BANDS[i]) + pm[4];
    for (let j = Math.max(0, i - 1); j <= Math.min(BANDS.length - 1, i + 1); j++) {
      const L = gl[j];
      if (L !== null && !skipL.includes(j)) need = Math.max(need, pr - (m[0] * L + m[2] * (g.baseline + BANDS[j]) + m[4]));
    }
  }
  return need === -Infinity ? null : need;
}

/** Bands of the cross stroke of an f or t on one side: where the ink sticks out furthest around the x-height. */
function barBands(g: GlyphMeta, side: 'l' | 'r'): number[] {
  let at = -1, far = -Infinity;
  // The hook at the top of an f often reaches further than its bar, and the next letter stood in the hook: its bar is where the ink falls back to the stem right below.
  const f = side === 'r' && g.key.endsWith('f');
  BANDS.forEach((b, i) => {
    const x = g.prof?.[side][i];
    if (x == null || b <= -1.7 * XH * MM || b >= -0.45 * XH * MM) return;
    const out = f ? x - (g.prof!.r[i + 1] ?? x) : side === 'r' ? x : -x;
    if (out > far) { far = out; at = i; }
  });
  return at < 0 ? [] : side === 'r' ? [at - 1, at, at + 1] : [at, at + 1]; // on the left the top of the stem counts: a t stood in the hook of the f before it
}

/** How far the cross stroke of an f or t sticks out to the right of its stem (x-heights); the stem is read just above and below it. */
function barReach(g: GlyphMeta): number {
  const [lo, at, hi] = barBands(g, 'r'), r = g.prof?.r ?? [];
  const stem = [r[lo - 1], r[hi + 1]].filter((x) => x != null);
  return stem.length ? Math.max(0, r[at]! - stem.reduce((a, x) => a + x, 0) / stem.length) / (XH * MM) : 0;
}

/** Smallest x shift that keeps two joined small letters apart above or below the stroke that joins them at height y (glyph px from the baseline). */
function bodyShift(pg: GlyphMeta, pm: Mat, g: GlyphMeta, m: Mat, y: number): number | null {
  const size = XH * MM;
  let need = -Infinity;
  BANDS.forEach((b, i) => {
    const R = pg.prof?.r[i], L = g.prof?.l[i];
    if (R == null || L == null || b < -1.1 * size || b > 0.1 * size || Math.abs(b - y) < 0.3 * size) return;
    need = Math.max(need, pm[0] * R + pm[2] * (pg.baseline + b) + pm[4] - (m[0] * L + m[2] * (g.baseline + b) + m[4]));
  });
  return need === -Infinity ? null : need;
}

/**
 * The same placed letter written with another variant: same spot on the baseline, same slant and size.
 * shortcut: the following letters do not move, so a much wider variant can touch its neighbour; re-run the layout per word if that bothers.
 */
export function swapVariant(p: Placed, g: GlyphMeta): Placed {
  const [a, b, c, d, e, f] = p.m, r = (g.scale ?? 1) / (p.g.scale ?? 1);
  const x0 = c * p.g.baseline + e, y0 = d * p.g.baseline + f; // left end of the baseline on the page
  return { ...p, g, m: [a * r, b * r, c * r, d * r, x0 - c * r * g.baseline, y0 - d * r * g.baseline] };
}

/** Index of the letter whose box contains (x, y) mm, or -1. */
/** Index of the glyph nearest to (x, y) in mm, or -1 if none is within `reach` mm (a finger is not precise). */
export function glyphAt(page: Page, x: number, y: number, reach = 3): number {
  let best = -1, bestD = reach;
  page.glyphs.forEach(({ g, m }, i) => {
    const xs: number[] = [], ys: number[] = [];
    for (const [u, v] of [[0, 0], [g.w, 0], [0, g.h], [g.w, g.h]]) { const [px, py] = tf(m, u, v); xs.push(px); ys.push(py); }
    const d = Math.hypot(Math.max(Math.min(...xs) - x, 0, x - Math.max(...xs)), Math.max(Math.min(...ys) - y, 0, y - Math.max(...ys)));
    if (d <= bestD) { best = i; bestD = d; }
  });
  return best;
}

export function layout(text: string, library: Library, s: Settings): { pages: Page[]; missing: Set<string> } {
  text = shape(text); // exponents like x^(n+1) and tall brackets become formula parts of their own
  const lib = withoutWideGaps(library); // pairs written with a hole in them would read as a gap inside the word
  const rand = mulberry32(s.seed);
  const splitRand = mulberry32(s.seed ^ 0x2f6b); // own stream: which word parts get used does not shift every other random choice
  const lineRand = mulberry32(s.seed ^ 0x51a3); // and one for how each line sits on the ruling
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const looser = () => 1 + Math.max(-0.12, Math.min(0.28 * sig, gauss() * 0.19 * sig)); // no two gaps between words alike; wider is fine, narrower only a little, or two words read as one
  const h = s.hasty, sig0 = 0.6 + 1.4 * h, xh = s.xh;
  let sig = sig0, lineSize = 1; // both change per line, see newLine
  const s0 = xh / (XH * MM); // glyph px -> mm
  const pConnect = connectionModel(lib);
  const lastUsed = new Map<string, string>();
  const missingSet = new Set<string>();

  /** How far (mm) the nearest letter written with each sample of this key is from here: two copies close together give the computer away. */
  const copies = (key: string, x: number, word: WordItem[]) => {
    const near = new Map<string, number>(), add = (src: string, d: number) => { if (d < (near.get(src) ?? Infinity)) near.set(src, d); };
    for (const { g, m } of word) if (g.key === key) add(g.src, Math.abs(m[4] + lineX - x));
    const on = page?.glyphs ?? [];
    for (let i = on.length - 1; i >= 0; i--) {
      const { g, m } = on[i], up = y - m[3] * g.baseline - m[5];
      if (up > COPY_ROOM + s.lineH) break;
      if (g.key === key) add(g.src, Math.hypot(m[4] - x, up));
    }
    return near;
  };
  const pick = (key: string, before: GlyphMeta | null, after: boolean, x: number, word: WordItem[]): GlyphMeta => {
    const all = lib.get(key)!;
    const prev = lastUsed.get(key);
    let pool = fitting(all.length > 1 ? all.filter((v) => v.src !== prev) : all, before, after, !!s.cursive); // never the same sample twice in a row
    if (pool.length > 1) {
      const near = copies(key, x + lineX, word), far = (v: GlyphMeta) => Math.min(COPY_ROOM, near.get(v.src) ?? Infinity), best = Math.max(...pool.map(far));
      pool = pool.filter((v) => far(v) === best); // any that is far enough, else the one furthest away
    }
    const g = pool[Math.floor(rand() * pool.length)];
    lastUsed.set(key, g.src);
    return g;
  };

  const systems = text.split('\n').some((l) => l.includes('=') && isSystem(l)); // not "Kapitel I - III"
  let romans = false; // roman numbers get their bars: the line being written is one of a system of equations, or the word is such a number
  function layoutWord(word: string, size = 1) {
    const items: WordItem[] = [], missing: Missing[] = [];
    const wordSize = size * lineSize + gauss() * 0.02 * sig, wordSlant = gauss() * 0.02 * sig + 0.06 * h;
    let cursor = 0, walk = gauss() * 0.04 * xh * sig;
    let prev: { g: GlyphMeta; m: Mat; right: number; inkR: number; last: string } | null = null;

    const keys = [...segment(word, lib, splitRand)], math = isMath(word), sz = xh * size;
    /** f'(x), f'': the mark of a derivative, not the apostrophe of "geht's". */
    const isPrime = (i: number): boolean => /^['′]$/.test(keys[i] ?? '') && !isLetter([...(keys[i + 1] ?? '')][0] ?? '') && (isPrime(i - 1) || (/^\p{L}$/u.test(keys[i - 1] ?? '') && !isLetter([...(keys[i - 2] ?? '')].at(-1) ?? '')));
    /** An operator between two terms, x-2, and not the sign of a number, (-2). */
    const isOp = (i: number) => math && /^[-+=·<>]$/.test(keys[i] ?? '') && /[\p{L}\p{N})\]!]$/u.test(keys[i - 1] ?? '') && !!keys[i + 1];
    const letter = (c?: string) => !!c && isLetter(c);
    let digitTop = 0, idx: { x: number; top: number; n: number } | null = null; // the digit before (for its exponent), the index being written
    for (const [at, key] of keys.entries()) {
      if (!lib.has(key)) {
        const w = 0.7 * xh;
        missing.push({ ch: key, x: cursor + (prev ? 0.15 * xh : 0), y: -1.1 * xh, w, h: 1.4 * xh });
        missingSet.add(key);
        cursor += w + (prev ? 0.15 * xh : 0);
        prev = null;
        continue;
      }
      const first = [...key][0], next = keys[at + 1] ?? '';
      const letters = !!prev && isLetter(prev.last) && isLetter(first);
      const g = pick(key, letters ? prev!.g : null, isLetter([...next][0] ?? '') && lib.has(next), cursor, items);
      // The only sample of a letter twice in a row (nn, 00): the second is written a bit smaller and narrower or wider, leaning differently.
      const twin = prev?.g.src === g.src ? (items.length % 2 ? 1 : -1) : 0;
      const k = s0 * (g.scale ?? 1) * wordSize * (1 + gauss() * 0.025 * sig) * (twin ? 0.95 : 1);
      const sl = wordSlant + gauss() * 0.02 * sig + 0.035 * twin;
      const rot = gauss() * 0.012 * sig;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      // L = Rotate * Shear * Scale; shear leans the top to the right
      const kx = k * (1 + gauss() * 0.03 * sig) * (1 + 0.06 * twin); // a letter is never exactly as wide as last time
      // an index no taller than a small letter (the comma of x₁,₂ goes with it), a prime tall enough to see, its stroke as thin as before
      const inIndex = LOWERED.has(prev?.last ?? ''), prime = isPrime(at), low = LOWERED.has(key) || (key === ',' && LOWERED.has(prev?.last ?? '') && LOWERED.has([...next][0] ?? ''));
      // the point of s.name is easily overlooked, a small < reads as a c: both get a least height
      const inName = key === '.' && letter(prev?.last) && letter([...next][0]), larger = (to: number) => Math.max(1, Math.min(1.6, (to * sz) / (k * g.h)));
      const fx = low ? (key === ',' ? Math.min(0.65, (0.42 * sz) / (k * g.h)) : SUB.includes(key) ? Math.min(1, (0.95 * sz) / (k * g.h)) : /[\uE009-\uE022]/.test(key) ? Math.min(1, (0.85 * sz) / (k * g.h)) /* a capital: s_B read as SB */ : 1) : key === '°' ? Math.min(1, (0.65 * sz) / (k * g.h)) : inName ? larger(0.34) : /^[<>]$/.test(key) ? larger(1.2) : 1, fy = prime ? Math.max(1, Math.min(2.5, (0.75 * sz) / (k * g.h))) : fx;
      const a = cs * kx * fx, b = sn * kx * fx, c = (-sl * cs - sn - (prime ? 0.3 : 0)) * k * fy, d = (-sl * sn + cs) * k * fy;
      walk = 0.55 * walk + gauss() * 0.04 * xh * sig;
      const base: Mat = [a, b, c, d, -c * g.baseline, -d * g.baseline];
      const xs = [[0, 0], [g.w, 0], [0, g.h], [g.w, g.h]].map(([x, y]) => tf(base, x, y)[0]);
      const left = Math.min(...xs), right = Math.max(...xs);

      // Joined-up writing: join where the ink meets the baseline zone; detected stroke ends often sit inside the letter.
      // Letters cut out of joined words (src/scan/) know the exact place: both ends known = the same stroke again, no guessing.
      const outOf = !!prev?.g.cut?.includes('r'), into = !!g.cut?.includes('l'), exact = outOf && into;
      const high = !!prev && !outOf && HIGH.test(prev.last), lifted = !!prev && !outOf && LIFTS.test(prev.last); // behind a B or D the pen is lifted
      const exitA = prev && (s.cursive && !outOf ? inkAnchor(prev.g, 'r', high) ?? prev.g.exit : prev.g.exit);
      const entryA = s.cursive && !into ? inkAnchor(g, 'l', high) ?? g.entry : g.entry;
      // A stroke end found down in a descender (f, g, j) or up at an ascender would give a long slanted bridge, not a join.
      const near = (an: Anchor, gl: GlyphMeta) => an.y - gl.baseline < 0.35 * XH * MM && gl.baseline - an.y < 1.3 * XH * MM;
      // A stroke end found in the middle of a word part ("ung" at its n) is not where the pen comes in or leaves: joined there, the letters lay on top of each other.
      const SIDE = 0.5 * XH * MM, atSide = s.cursive || (outOf || !exitA || prev!.g.w - exitA.x < SIDE) && (into || !entryA || entryA.x < SIDE);
      // Printed letters are joined by an upstroke, or flat where both strokes run to the right. From the arm of an r or the bar of an f down to the foot
      // of the next letter, or to the foot of a stem, the pen is lifted: that stroke read as one more letter ("Marvia", "devin").
      const fall = exitA && entryA ? entryA.y - g.baseline - (exitA.y - prev!.g.baseline) : 0;
      const falls = !outOf && !into && fall > (exitA && entryA && Math.min(exitA.dx, entryA.dx) > 0.5 ? 0.2 : -0.15) * XH * MM;
      // Up to the left end of the bar of a t or f nobody draws a stroke either: together with the bar it read as an r ("toger ther").
      const toBar = !into && /^[ft]/.test(first) && fall < -0.2 * XH * MM && !!entryA && g.baseline - entryA.y > 0.5 * XH * MM;
      const join = !!(letters && exitA && entryA && atSide && near(exitA, prev!.g) && near(entryA, g)
        && (s.cursive && !lifted || exact || (!s.cursive && rand() < Math.min(1, pConnect(prev!.last, first) * (1 + 0.25 * h)) && !falls && !toBar)));
      let tx: number, overlap = false;
      if (join) {
        const ex = tf(prev!.m, exitA!.x, exitA!.y);
        const en = tf(base, entryA!.x, entryA!.y);
        // Joined-up letters bring their own lead-in and lead-out strokes: a longer bridge would read as a hyphen.
        const fits = exact && g.src.startsWith('muster:'); // the halves of the joined-up sample fit almost as they are: pushed apart like cut-out ones they left a dash before an l
        const down = en[1] + walk - ex[1], rise = exact ? -(exitA!.dy + entryA!.dy) / (Math.abs(exitA!.dx + entryA!.dx) || 1) : 0;
        // The same rising stroke, cut once further down and once further up: lay one over the other (down) or bridge what is missing (up).
        overlap = exact && down > 0.08 * xh && rise > 0.35;
        const gap = exact ? (rise > 0.35 ? Math.max(-0.5 * xh, Math.min(0.6 * xh, -down / Math.min(rise, 3))) : fits ? 0.08 * xh + Math.abs(down) : 0.02 * xh + 0.45 * Math.abs(down)) : s.cursive ? 0.03 * xh + 0.15 * Math.abs(en[1] + walk - ex[1])
          : Math.max(0.05 * xh, (0.18 - 0.05 * h) * xh * (1 + gauss() * 0.2 * sig)) + 0.25 * Math.abs(en[1] + walk - ex[1]);
        // Overlap limit from the ink, not the bitmap: word parts sit in wide boxes with empty space on the right.
        tx = Math.max(ex[0] + gap - en[0], exact ? -Infinity : prev!.inkR - 0.35 * xh - inkX(g, base)[0]);
        // The letters touch at the join, but a loop must not run over the previous letter's ink (the e of "me" lay in the m).
        const tuck = fits ? null : opticalShift(prev!.g, prev!.m, g, base);
        if (tuck !== null) tx = Math.max(tx, tuck + (exact ? -0.3 : s.cursive ? -0.1 : 0.06) * xh);
        // Joined-up, and the letters already touch higher up (the arm of an r, the foot of a Z): a second stroke under that came out as a wave between them.
        if (s.cursive && !exact && tuck !== null && en[0] + tx - ex[0] > 0.35 * xh) overlap = true;
        // One sample was cut right after the letter, the other right before it: then most of the stroke between them is missing and has to be drawn.
        // Joined-up, but the letters have no strokes that lead in and out: the stems of "di" stood in each other.
        const body = outOf || into || (s.cursive && !overlap) ? bodyShift(prev!.g, prev!.m, g, base, exitA!.y - prev!.g.baseline) : null;
        if (body !== null && (fits || (!outOf && !into))) tx = Math.max(tx, body + (fits ? 0.05 : 0.15) * xh);
        else if (body !== null && body + 0.2 * xh > tx) { tx = body + 0.2 * xh; if (en[0] + tx > ex[0]) overlap = false; }
      } else {
        // full stops and commas hug the word; a colon keeps a little air (its dots would touch the letter before it)
        const pf = /^[:;]/.test(first) ? 1.5 : /\p{L}|\p{N}/u.test(first) ? 1 : 0.6;
        const gap = prev ? Math.max(0.04 * xh, (0.16 - 0.06 * h) * xh * pf * (1 + gauss() * 0.25 * sig)) : 0;
        const tuck = prev ? opticalShift(prev.g, prev.m, g, base) : null;
        const room = !math || !prev ? 0 : isOp(at) || isOp(at - 1) ? (key === '·' || prev.last === '·' ? 0.34 : 0.24) * sz : /^[([]$/.test(prev.last) || /^[)\]]$/.test(first) ? 0.28 * sz : /^[([]$/.test(first) ? 0.2 * sz : 0;
        // the gap is meant from ink to ink: the pen is as wide in small writing as in big, so the letters make room for what it is wider than their own stroke
        const wider = prev ? (s.pen ?? PEN) - s0 * (prev.g.strokeW + g.strokeW) / 2 : 0, air = prev && letters ? wider + wallAir(prev.g, prev.m, g, base) * xh : 0;
        const own = Math.max(room, prev && s.letterGap != null ? Math.max(0.03 * xh, s.letterGap * (1 - 0.3 * h) * xh * pf * (1 + gauss() * 0.2 * sig)) : gap);
        tx = tuck === null ? cursor + gap - left : Math.max(tuck + own + air, cursor - left - (letters && /\p{Lu}/u.test(prev!.last) ? 0.9 : 0.6) * xh); // a small letter slips further under the roof of a T
        // The long cross stroke of an f or t does not push the next letter away ("Sto f f e"): it may run into it (a letter keeps clear of the stem), and two of them run into one.
        const barR = letters && /[ft]/.test(prev!.last), barL = letters && /[ft]/.test(first);
        if (tuck !== null && (barR || barL)) {
          const stems = opticalShift(prev!.g, prev!.m, g, base, barR ? barBands(prev!.g, 'r') : [], barL ? barBands(g, 'l') : []);
          tx = Math.min(tx, Math.max((stems ?? -Infinity) + air + (barR && barL ? Math.max(own, 0.25 * xh) : own), tuck + (barR ? 0 : wider) + (barR && barL ? -0.9 : barR && !/[iäöüj]/.test(first) ? -Math.min(0.3, barReach(prev!.g) / 2) : 0.02) * xh, cursor - left - 1.2 * xh));
        }
        // Raised and lowered marks (², ₄, ⁺, the prime) and commas keep clear of the ink next to them: an index and an exponent
        // stand side by side (SO₄²⁻), a plus does not sit on the letter, nothing tucks under a comma or a raised mark.
        const clear = !prev ? 0 : first === '(' && SMALL.has(prev.last) && !prime ? 0.45 : prime || isPrime(at - 1) ? (!prime ? 0.14 : isPrime(at - 1) ? 0.1 : 0.3) : low && key === ',' ? 0.1 : prev.last === ',' && low ? 0.16 : SMALL.has(first) && SMALL.has(prev.last) ? 0.06 : SMALL.has(first) || SMALL.has(prev.last) ? (/^[:!?]/.test(first) ? 0.28 : 0.12) : /\d/.test(first) && /[.,]/.test(prev.last) ? 0.16 : first === '|' || prev.last === '|' ? 0.34 : /^[,.;]/.test(first) ? (/\d/.test(prev.last) ? 0.14 : 0.08) : QUOTE.test(first) || QUOTE.test(prev.last) ? 0.14 : /^[:!?]/.test(first) ? 0.28 : isOp(at) || isOp(at - 1) ? 0.16 : /[ÄÖÜ]/.test(prev.last) && /[bdfhklßt\p{Lu}]/u.test(first) ? 0.15 : 0;
        if (clear) tx = Math.max(tx, prev!.inkR + clear * xh + Math.max(0, wider) - inkX(g, base)[0]);
        // don't, l'école, s.name: the sign stands between its letters, not over one of them
        const sign = inName || (!prime && key === "'") ? key : prev?.last;
        if (prev && ((sign === "'" && !isPrime(at - 1)) || (sign === '.' && (inName || (letter(first) && letter([...(keys[at - 2] ?? '')].at(-1))))))) tx = Math.max(tx, prev.inkR + 0.24 * xh - inkX(g, base)[0]);
      }
      // an exponent stands clearly above, an index clearly below the line, however low or high it was written: x² and x₂ looked the same
      // (the bitmap ends a little below the ink). A minus or a malpunkt stands at half the height of the digits: "3 · 5" read as "3.5".
      const foot = base[3] * g.h + base[5] + walk, mid = foot - (d * g.h) / 2;
      // E⁰_Kathode: behind a long index the exponent goes back over its start, not after its end
      const exp = /^[⁰¹²³⁴-⁹]$/.test(key), over: { x: number; top: number } | null = exp && idx && idx.n > 2 && LOWERED.has(prev!.last) ? idx : null;
      if (over) tx = over.x - inkX(g, base)[0] + 0.15 * xh;
      // behind a digit or over an index the exponent stands higher (3² sat halfway down the 3)
      const level = exp ? Math.min(0, Math.min(-0.6 * sz, over ? over.top - 0.1 * sz : digitTop + 0.72 * sz) - foot) : low ? (key === ',' ? 0.56 * sz - foot : Math.max(0, 0.45 * sz - foot)) : prime ? -1.25 * sz - foot : key === '°' ? Math.min(0, -1.05 * sz - foot) : key === '·' ? -0.72 * sz - mid : /^[%€&@]$/.test(key) ? Math.max(0, -foot) : key === "'" ? Math.max(0, -1.9 * sz - foot + d * g.h) : key === '-' && math ? Math.max(-0.64 * sz, Math.min(-0.45 * sz, mid)) - mid : 0;
      const m: Mat = [a, b, c, d, base[4] + tx, base[5] + walk + level];
      items.push({ g, m, join, from: join && !overlap ? exitA! : undefined, to: join && !overlap ? entryA! : undefined });
      if (low && key !== ',') idx = idx && inIndex ? { x: idx.x, top: Math.min(idx.top, inkY(g, m)[0]), n: idx.n + 1 } : { x: inkX(g, m)[0], top: inkY(g, m)[0], n: 1 };
      digitTop = /^\d$/.test(key) ? inkY(g, m)[0] : exp ? digitTop : 0;
      const before: number = prev?.inkR ?? -Infinity;
      cursor = Math.max(cursor, right + tx); // a letter tucked under the previous one must not shrink the word
      prev = { g, m, right: cursor, inkR: over ? Math.max(before, inkX(g, m)[1]) : inkX(g, m)[1], last: [...key].at(-1)! };
    }
    let inkL = Infinity, inkR = -Infinity;
    for (const it of items) { const [l, r] = inkX(it.g, it.m); inkL = Math.min(inkL, l); inkR = Math.max(inkR, r); }
    for (const ms of missing) { inkL = Math.min(inkL, ms.x); inkR = Math.max(inkR, ms.x + ms.w); }
    // roman numbers as written by hand: one stroke above and one below, a little unsteady
    const bars: Bar[] = [];
    if (romans && !missing.length) for (const m of word.matchAll(/(?<!\p{L})(?=[IVX]*I)[IVX]{1,4}(?!\p{L})/gu)) {
      const own = items.slice(m.index, m.index + m[0].length); // one item per sign here, else none
      if (own.map((it) => it.g.key).join('') !== m[0]) continue;
      const x = own.map((it) => inkX(it.g, it.m)), y = own.map((it) => inkY(it.g, it.m)), l = Math.min(...x.map((v) => v[0])) - 0.3 * xh, r = Math.max(...x.map((v) => v[1])) + 0.3 * xh;
      for (const at of [Math.min(...y.map((v) => v[0])) + 0.02 * xh, Math.max(...y.map((v) => v[1])) - 0.04 * xh]) {
        const j = () => (rand() - 0.5) * 0.14 * xh, y0 = at + j(), y1 = at + j();
        bars.push({ x0: l + j(), y0, x1: r + j(), y1, c: [l + (r - l) / 3, y0 + j(), r - (r - l) / 3, y1 + j()], deco: true });
      }
      inkL = Math.min(inkL, l); inkR = Math.max(inkR, r);
    }
    return { items, missing, inkL: Number.isFinite(inkL) ? inkL : 0, inkR: Number.isFinite(inkR) ? inkR : cursor, bars };
  }
  type Laid = ReturnType<typeof layoutWord>;

  /** Moves a laid-out word by (dx, dy) mm and adds it to `into`. */
  const put = (into: Laid, w: Laid, dx: number, dy: number) => {
    for (const it of w.items) { const m: Mat = [...it.m]; m[4] += dx; m[5] += dy; into.items.push({ ...it, m }); }
    for (const ms of w.missing) into.missing.push({ ...ms, x: ms.x + dx, y: ms.y + dy });
    for (const b of w.bars) into.bars.push({ x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy, c: b.c && [b.c[0] + dx, b.c[1] + dy, b.c[2] + dx, b.c[3] + dy], deco: b.deco });
    into.inkL = Math.min(into.inkL, w.inkL + dx); into.inkR = Math.max(into.inkR, w.inkR + dx);
  };
  const empty = (): Laid => ({ items: [], missing: [], inkL: Infinity, inkR: -Infinity, bars: [] });

  /** Several words (separated by \u0010) on one baseline, a bit closer than normal words; fractions and roots inside them are stacked and drawn, in any depth. */
  function layoutRun(text: string, size: number): Laid {
    const out = empty();
    let x = 0, prev: Laid | null = null; // the built piece right before: an exponent goes up to its top
    for (const [n, w] of topLevel(text, SP).filter(Boolean).entries()) {
      if (ROMAN.test(w) && topLevel(text, SP).filter(Boolean)[n - 1] === '|') x += 1.2 * xh * size;
      for (const p of topLevel(w).filter(Boolean)) {
        if (/^\uF709su[bp]/.test(p)) {
          const up = p[3] === 'p', inner = p.slice(5, -1), f = (inner.includes(FRAC[0]) ? 0.72 : up ? 0.64 : /\p{L}/u.test(inner) ? 0.58 : 0.5) * size, l = layoutRun(inner, f), xs = xh * size, [t, b] = extentY(l, f), [T, B] = prev ? extentY(prev, size) : [-xs, 0];
          put(out, l, (Number.isFinite(out.inkR) ? out.inkR + 0.16 * xs : 0) - l.inkL, up ? Math.min(-0.85 * xs, T + 0.55 * xs, -0.5 * xs - b) : Math.max(0.36 * xs, B - 0.05 * xs, -0.45 * xs - t));
          x = out.inkR + 0.12 * xs;
          continue;
        }
        const part = (sep: string) => { const [a = '', ...b] = topLevel(p.slice(1, p.endsWith(FRAC[2]) || p.endsWith(ROOT[2]) ? -1 : undefined), sep); return [a, b.join('')] as const; };
        const wd = p[0] === FRAC[0] ? layoutFrac(...part(FRAC[1]), '', size) : p[0] === ROOT[0] ? layoutRoot(...part(ROOT[1]), size) : p[0] === FORM[0] ? layoutForm(p, size) : layoutWord(p, size);
        put(out, wd, x - wd.inkL, 0);
        prev = wd.bars.length ? wd : null;
        x = out.inkR + 0.12 * xh * size;
      }
      x = out.inkR + (/\p{L}{4}|^(?:für|und|bei)$/u.test(w) ? 0.8 : 0.5) * xh * size; // "falls x ≥ 2": behind a real word a real gap
      prev = null;
    }
    if (!Number.isFinite(out.inkL)) { out.inkL = 0; out.inkR = 0; }
    return out;
  }

  /** Top and bottom of a laid-out piece's ink (mm, relative to its baseline); at least a small letter tall. */
  const extentY = (l: Laid, size: number): [number, number] => {
    let t = -xh * size, b = 0;
    for (const it of l.items) { const [a, c] = inkY(it.g, it.m); t = Math.min(t, a); b = Math.max(b, c); }
    for (const s of l.bars) { t = Math.min(t, s.y0, s.y1); b = Math.max(b, s.y0, s.y1); }
    return [t, b];
  };

  /**
   * A root like written by hand: a small tick, down, up, and the bar across the whole radicand, all pen strokes (so they are
   * ink in GoodNotes too); as tall and deep as what stands under it. The index of an n-th root is written small into the hook.
   */
  function layoutRoot(index: string, rad: string, size: number): Laid {
    const xs = xh * size, r = layoutRun(rad, size), ix = index ? layoutRun(index, 0.6 * size) : null;
    const [t, b] = extentY(r, size), top = t - 0.3 * xs, bot = b + 0.05 * xs;
    const ym = bot - Math.min(0.5 * (bot - top), 0.75 * xs); // where the tick starts: half way up, lower on a tall root
    const x0 = ix ? Math.max(0, ix.inkR - ix.inkL - 0.4 * xs) : 0; // a wide index pushes the hook right
    const out = empty();
    put(out, r, x0 + 1.1 * xs - r.inkL, 0);
    const end = Math.max(out.inkR, x0 + 1.6 * xs) + 0.2 * xs;
    if (ix) put(out, ix, x0 + 0.4 * xs - ix.inkR, ym - 0.45 * xs);
    const pts = [[x0 - 0.05 * xs, ym + 0.12 * xs], [x0 + 0.25 * xs, ym - 0.05 * xs], [x0 + 0.5 * xs, bot], [x0 + 0.9 * xs, top], [end, top]];
    for (let i = 0; i + 1 < pts.length; i++) out.bars.push({ x0: pts[i][0], y0: pts[i][1], x1: pts[i + 1][0], y1: pts[i + 1][1] });
    out.inkL = 0; out.inkR = end;
    return out;
  }

  /** Numerator over denominator, smaller, centred over a pen-stroke fraction bar at mid x-height; `tail` (",") follows. */
  function layoutFrac(num: string, den: string, tail: string, size: number): Laid {
    const f = 0.8 * size, n = layoutRun(num, f), d = layoutRun(den, f);
    const over = (n.bars.length || d.bars.length ? 0.35 : 0.15) * xh, W = Math.max(n.inkR - n.inkL, d.inkR - d.inkL, 0.6 * xh) + 2 * over;
    const bar = -0.45 * xh * size;
    // whatever reaches below the numerator's baseline or above ~1.3 x-heights in the denominator (a root, tall digits, a g)
    // keeps off the bar: no line through the writing
    const nDown = Math.max(0, extentY(n, f)[1] - 0.1 * xh * f);
    const dUp = Math.max(0, -extentY(d, f)[0] - 1.3 * xh * f);
    const out = empty();
    put(out, n, (W - (n.inkR - n.inkL)) / 2 - n.inkL, bar - 0.3 * xh * size - nDown);
    put(out, d, (W - (d.inkR - d.inkL)) / 2 - d.inkL, bar + 0.3 * xh * size + 1.3 * xh * f + dUp); // digits are ~1.3 x-heights tall
    out.bars.push({ x0: 0, y0: bar, x1: W, y1: bar });
    out.inkL = 0; out.inkR = Math.max(out.inkR, W);
    if (tail) { const t = layoutWord(tail, size); put(out, t, out.inkR + 0.32 * xh - t.inkL, 0); }
    return out;
  }

  /** A FORM (latex.ts): what stands over, under or around its parts is written small or drawn as pen strokes, like the fraction bar. */
  function layoutForm(token: string, size: number): Laid {
    const [kind, ...parts] = topLevel(token.slice(1, -1), FORM[1]), xs = xh * size, out = empty();
    if (!parts.length) return layoutRun('', size); // torn apart by something inside it that needs a line of its own (a graph)
    const line = (x0: number, y0: number, x1: number, y1: number, c?: Bar['c']) => { out.bars.push({ x0, y0, x1, y1, c }); out.inkL = Math.min(out.inkL, x0, x1); out.inkR = Math.max(out.inkR, x0, x1); };
    /** A bracket from T down to B, its outer side at x; d: 1 = opens, -1 = closes. */
    const edge = (c: string, x: number, d: 1 | -1, T: number, B: number) => {
      const H = B - T, bw = Math.min(0.5, 0.25 + 0.03 * (H / xs)) * xs, m = (T + B) / 2;
      if (c === '(') line(x + d * bw, T, x + d * bw, B, [x - d * 0.35 * bw, T + 0.3 * H, x - d * 0.35 * bw, B - 0.3 * H]);
      else if (c === '[') { const a = x + d * 0.05 * xs, b = x + d * 0.35 * xs; line(b, T, a, T); line(a, T, a, B); line(a, B, b, B); }
      else if (c === '{') { const b = x + d * 0.45 * xs; line(b, T, x, m, [x, T, b, m]); line(x, m, b, B, [b, m, x, B]); }
      else line(x + d * 0.15 * xs, T, x + d * 0.15 * xs, B);
    };
    if (kind === 'fence') { // brackets as tall as the fraction or matrix inside, limits behind them
      const [o, body, c, lo, up] = parts, r = layoutRun(body, size), [t, b] = extentY(r, size), T = Math.min(t - 0.1 * xs, -1.4 * xs), B = Math.max(b + 0.1 * xs, 0.25 * xs), f = 0.6 * size, pad = (o === '|' ? 0.4 : 0.55) * xs;
      put(out, r, pad - r.inkL, 0);
      const R = out.inkR + pad;
      edge(o, 0, 1, T, B);
      edge({ ')': '(', ']': '[', '}': '{' }[c] ?? c, R, -1, T, B);
      out.inkL = 0; out.inkR = R;
      if (up) { const l = layoutRun(up, f); put(out, l, R + 0.15 * xs - l.inkL, T + 0.55 * xs); }
      if (lo) { const l = layoutRun(lo, f); put(out, l, R + 0.15 * xs - l.inkL, B + 0.1 * xs); }
      return out;
    }
    if (kind === 'mix') { // 1 1/2: the fraction right behind its number
      for (const p of parts) { const r = layoutRun(p, size); put(out, r, (Number.isFinite(out.inkR) ? out.inkR + 0.2 * xs : 0) - r.inkL, 0); }
      return out;
    }
    if (kind === 'pre') { // mass and atomic number before a symbol, one above the other, their last digits in line
      const f = 0.52 * size, up = layoutRun(parts[0], f), lo = layoutRun(parts[1], f), R = Math.max(up.inkR - up.inkL, lo.inkR - lo.inkL);
      put(out, up, R - up.inkR, -0.8 * xs);
      put(out, lo, R - lo.inkR, 0.45 * xs);
      out.inkL = 0; out.inkR = R;
      return out;
    }
    if (kind === 'strike' || kind === 'cancel') { // crossed out: a word with a level stroke, a term with a slanted one
      const r = layoutRun(parts[0], size), [t, b] = extentY(r, size);
      put(out, r, -r.inkL, 0);
      const w = out.inkR;
      if (kind === 'strike') line(-0.15 * xs, /[=-]/.test(parts[0]) ? -0.1 * xs : -0.42 * xs, w + 0.15 * xs, /[=-]/.test(parts[0]) ? -0.9 * xs : -0.5 * xs); // not along the strokes of an =
      else if (/^[xvyz]$/.test(parts[0])) line(-0.45 * xs, -0.3 * xs, w + 0.45 * xs, -0.75 * xs); // flatter than the letter's own slanted stroke
      else line(-0.35 * xs, b + 0.1 * xs, w + 0.35 * xs, t - 0.2 * xs);
      return out;
    }
    const grid = /^([a-zA-Z])(\d+)$/.exec(kind);
    if (grid) {
      const ops = /[PB]/.test(grid[1]), k = ops ? grid[1].toLowerCase() : grid[1], n = +grid[2], f = (k === 'c' ? 0.95 : 0.82) * size, cells = parts.map((c) => layoutRun(c, f)), W = (l: Laid) => l.inkR - l.inkL;
      const col = Array.from({ length: n }, (_, j) => Math.max(...cells.filter((_, i) => i % n === j).map(W)));
      const base: number[] = [];
      let bot = 0;
      for (let i = 0; i < cells.length; i += n) { // rows as close as their tallest cell allows (ink heights come in bands, a bit generous)
        const ext = cells.slice(i, i + n - (ops ? 1 : 0)).map((c) => extentY(c, f));
        base.push(i ? bot - Math.min(-1.3 * xh * f, ...ext.map((e) => e[0])) + (k === 'c' ? 0.35 : cells.slice(i - n, i + n).some((c) => c.bars.length) || cells.length <= 4 * n ? 0.28 : 0) * xs : 0);
        bot = base.at(-1)! + Math.max(...ext.map((e) => e[1]));
      }
      const top = Math.min(-1.3 * xh * f, ...cells.slice(0, n).map((c) => extentY(c, f)[0])), dy = -0.5 * xs - (top + bot) / 2; // its middle at the height of an equals sign
      const T = top + dy, B = bot + dy, H = B - T, left = k === 'm' ? 0 : (k === 'c' ? 0.75 : 0.6) * xs;
      let x = left, edge = 0; // edge: where the bracket closes before a column of row steps (Gauß)
      col.forEach((w, j) => {
        if (cells.length > n && parts.every((c, i) => i % n !== j || c === '|')) line(x + w / 2, T + 0.1 * xs, x + w / 2, B - 0.1 * xs); // (A | b): one line through all rows
        else for (let i = j; i < cells.length; i += n) put(out, cells[i], x + (k === 'c' || (ops && j === n - 1) ? 0 : (w - W(cells[i])) / 2) - cells[i].inkL, base[(i - j) / n] + dy);
        x += w + (j < n - 1 ? 1.1 * xs : 0);
        if (ops && j === n - 2) { edge = x - 1.1 * xs + left; x = edge + 1.5 * xs; }
      });
      out.inkL = Math.min(out.inkL, 0);
      const bw = Math.min(0.5, 0.25 + 0.03 * (H / xs)) * xs, R = edge || (k === 'c' ? x : x + left);
      out.inkR = Math.max(out.inkR, edge ? x : R); // the bulge of a round bracket
      if (k === 'p' || k === 'n') { line(bw, T, bw, B, [-0.35 * bw, T + 0.3 * H, -0.35 * bw, B - 0.3 * H]); line(R - bw, T, R - bw, B, [R + 0.35 * bw, T + 0.3 * H, R + 0.35 * bw, B - 0.3 * H]); }
      if (k === 'b') for (const [a, b] of [[0.05 * xs, 0.35 * xs], [R - 0.05 * xs, R - 0.35 * xs]]) { line(b, T, a, T); line(a, T, a, B); line(a, B, b, B); }
      if (k === 'v' || k === 'V') for (const a of k === 'v' ? [0.15 * xs, R - 0.15 * xs] : [0, 0.25 * xs, R - 0.25 * xs, R]) line(a, T, a, B);
      if (k === 'c') { const m = (T + B) / 2; line(0.45 * xs, T, 0, m, [0, T, 0.45 * xs, m]); line(0, m, 0.45 * xs, B, [0.45 * xs, m, 0, B]); }
      return out;
    }
    if (kind === 'side') { // limits behind ∫, ] or | (drawn as a tall stroke)
      const int = parts[0][0] === '∫', sign = layoutRun(parts[0], int ? 1.35 * size : size);
      if (parts[0]) put(out, sign, -sign.inkL, int ? 0.25 * xs : 0); else line(0, -1.9 * xs, 0, 0.7 * xs);
      const [t, b] = extentY(out, size), w = out.inkR;
      const lo = layoutRun(parts[1], 0.6 * size), up = layoutRun(parts[2], 0.6 * size);
      if (parts[2]) put(out, up, w + 0.12 * xs - up.inkL, t + 0.55 * xs + Math.min(0, -0.1 * xs - extentY(up, 0.6 * size)[1]));
      if (parts[1]) put(out, lo, (int ? 0.6 * w : w) + 0.15 * xs - lo.inkL, b + 0.1 * xs);
      return out;
    }
    if (kind === 'over' || kind === 'brace') { // small writing under and over a sign (Σ, lim) or a whole part
      const big = /^[Σ∏∪∩]$/.test(parts[0]), sign = layoutRun(parts[0], big ? 1.3 * size : size);
      put(out, sign, -sign.inkL, big ? 0.3 * xs : 0);
      const [t, e] = extentY(out, size), w = out.inkR, mid = w / 2;
      let b = e;
      if (kind === 'brace') { b += 0.45 * xs; line(0, b - 0.35 * xs, mid, b, [0, b, mid, b - 0.35 * xs]); line(mid, b, w, b - 0.35 * xs, [mid, b - 0.35 * xs, w, b]); }
      for (const [i, text] of [[1, parts[1]], [2, parts[2]]] as const) {
        if (!text) continue;
        const l = layoutRun(text, 0.6 * size), [lt, lb] = extentY(l, 0.6 * size);
        put(out, l, mid - (l.inkL + l.inkR) / 2, i === 1 ? b + 0.1 * xs - lt : t - 0.15 * xs - lb);
      }
      // oxidation numbers of neighbouring atoms must not run into each other
      if (/^[+\-±–−]?\s?(?:[IVX]+|\d)$/.test(parts[2] ?? '')) { out.inkL -= 0.2 * xs; out.inkR += 0.2 * xs; }
      return out;
    }
    // bar, vec, hat, tilde, dot, ddot: over all letters of the part
    const r = layoutRun(parts[0], size);
    put(out, r, -r.inkL, 0);
    if (kind === 'nest') return out; // a fraction with fractions in it: nothing stands over it
    const w = out.inkR, y = extentY(r, size)[0] - 0.12 * xs, mid = w / 2 + 0.08 * xs; // letters lean right, so what stands on them sits a little to the right
    const W = kind === 'bar' ? Math.max(w, 0.7 * xs) : kind === 'vec' ? Math.max(w, 1 * xs) : Math.max(0.6 * xs, Math.min(w, 1.6 * xs)), l = mid - W / 2, e = mid + W / 2;
    if (kind === 'bar') line(l, y, e, y);
    else if (kind === 'vec') { const v = y - 0.12 * xs; line(l, v, e, v); line(e - 0.3 * xs, v - 0.2 * xs, e, v); line(e - 0.3 * xs, v + 0.2 * xs, e, v); }
    else if (kind === 'hat') { line(l, y, mid, y - 0.35 * xs); line(mid, y - 0.35 * xs, e, y); }
    else if (kind === 'tilde') line(l, y, e, y - 0.15 * xs, [l + W / 3, y - 0.5 * xs, e - W / 3, y + 0.35 * xs]);
    else for (const a of kind === 'ddot' ? [mid - 0.2 * xs, mid + 0.2 * xs] : [mid]) line(a, y - 0.1 * xs, a, y - 0.05 * xs, [a, y - 0.1 * xs, a, y - 0.05 * xs]);
    return out;
  }

  const pages: Page[] = [];
  let page: Page, y = 0, lineX = 0, lineStart = 0, slope = 0, amp = 0, sit = 0, phase = 0, lambda = 1;
  let rec: Line | null = null;
  let lineDown = 0; // extra lines a tall structural formula on this line reaches down into
  let formDown = false; // it was a FORM: an empty line after it is room enough and counts as one of them
  let from = { g: 0, c: 0, m: 0, k: 0 }; // where this line's ink starts in the page lists
  // How far down the fractions and roots of this line / of the line above reach (page mm): what follows keeps clear of it.
  let deep = -Infinity, prevDeep = -Infinity;
  let prevUnder = -Infinity; // the underline of the line above: a root's bar or a numerator must not touch it
  let prevInk = -Infinity; // how far the plain writing above reaches down (or where a frame starts): only a FORM is tall enough to run into it
  let underY = -Infinity; // this line's lowest underline: a bar over a letter right below would melt into it
  let deepR = -Infinity, prevDeepR = -Infinity; // and how far right they end (page mm)
  // The line above, as it was left (same page, same column): a boxed result can go back up and stand beside it.
  let prevLine: { y: number; endX: number; rightEdge: number; lineDown: number; prevDeep: number; prevDeepR: number } | null = null;
  const newPage = () => { page = { glyphs: [], connectors: [], missing: [], lines: [], marks: [] }; pages.push(page); y = s.margin + s.lineH; deep = prevDeep = prevInk = prevUnder = underY = -Infinity; prevLine = null; };
  /**
   * Ink that starts `top` mm above this line's baseline (negative) would run into a deep fraction or root above: the line moves
   * down whole lines, so it stays on the ruling. No extra air asked for: the ink heights are measured in bands and come out a bit generous.
   */
  const clearAbove = (top: number, form = false, hit = -Infinity) => {
    const need = Math.max(prevDeep, prevUnder + (top < -1.6 * xh && !heading ? (underHead ? 0.9 : 0.35) * xh : 0), hit, form ? prevInk : -Infinity, inBlock ? -Infinity : 0.4 * s.margin) - (y + top), dy = Math.ceil(need / s.lineH) * s.lineH; // nor off the top of the paper (a tall matrix)
    if (need > 0 && !inBlock && y + dy > s.pageH - s.margin && y > s.margin + 1.5 * s.lineH) carryLine(); // pushed below the last line: on to the next page
    else if (need > 0) shiftLine(dy);
  };
  let heading = false, underHead = false; // underHead: the line above is a heading, a fraction or root keeps well off its underline
  /** Everything written on this line so far gets the heading colour. */
  const accentLine = () => {
    if (!heading) return;
    for (const g of page!.glyphs.slice(from.g)) g.accent = true;
    for (const c of page!.connectors.slice(from.c)) c.accent = true;
  };
  let marginWalk = 0, rightEdge = s.pageW - s.margin, hang = 0, hangX: number | null = null;
  let colL = s.margin, colR = s.pageW - s.margin, inBlock = false, inCell = false, cellSize = 1; // the column being written: the page, one side of a card or a table cell (placeBlock)
  const newLine = (first = false) => {
    closeUnderline(); closeMark(); closeRing();
    if (!first) accentLine();
    if (rec) prevInk = Math.max(y + 0.4 * xh, underY + 0.5 * xh);
    prevUnder = underY; underHead = heading; underY = -Infinity;
    rec = null;
    const was = first ? null : { y, endX: lineX, rightEdge, lineDown, prevDeep, prevDeepR };
    if (!first) y += s.lineH * (1 + Math.max(0, lineDown));
    lineDown = 0; formDown = false; prevDeep = deep; deep = -Infinity; prevDeepR = deepR; deepR = -Infinity;
    prevLine = was;
    if (first || (!inBlock && y > s.pageH - s.margin)) newPage();
    from = { g: page!.glyphs.length, c: page!.connectors.length, m: page!.missing.length, k: page!.marks.length };
    // Writing gets a little looser towards the end of a page, and its size wanders slowly from line to line.
    sig = sig0 * (1 + 0.35 * Math.max(0, (y - s.margin) / (s.pageH - 2 * s.margin)));
    lineSize = 0.7 * lineSize + 0.3 + gauss() * 0.012 * sig;
    // Nobody starts every line at the same spot: the left edge wanders a little; the right edge ends where the next word no longer fits, sometimes earlier.
    // 0.7 mm was too little to see (a parent noticed every line starting at the same spot): about 1 mm, never far left of the margin.
    // Most of it is a slow drift over many lines, the rest the line's own: with bigger steps the edge looked like a staircase.
    marginWalk = 0.85 * marginWalk + gauss() * 0.45 * sig;
    lineStart = lineX = Math.max(colL - 1.2, colL + 1 + marginWalk + (splitRand() - 0.5) * 1.2 * sig);
    rightEdge = colR - Math.abs(gauss()) * sig; // a line ends where the next word no longer fits, not somewhere before it
    if (inCell) { lineStart = lineX = colL + rand() * 0.5 * xh; rightEdge = colR; lineSize = Math.min(lineSize, 1) * cellSize; } // no room to wander
    slope = Math.max(-0.003, Math.min(0.003, gauss() * 0.0012 * sig)); // a line may wander, but never visibly lean (0.006 leaned ~1 mm over a line)
    sit = (lineRand() - 0.5) * (inCell ? 0.1 : 0.2) * xh; // a hair above or below the ruling as a whole
    amp = 0.06 * xh * sig * rand();
    phase = rand() * 2 * Math.PI;
    lambda = 60 + 60 * rand();
  };
  /** Moves everything written on this line down by dy (mm), to make room above for a tall formula; dx moves it sideways as well. */
  const shiftLine = (dy: number, dx = 0) => {
    for (const g of page!.glyphs.slice(from.g)) { g.m[4] += dx; g.m[5] += dy; }
    for (const c of page!.connectors.slice(from.c)) for (const q of c.p) { q[0] += dx; q[1] += dy; }
    for (const ms of page!.missing.slice(from.m)) { ms.x += dx; ms.y += dy; }
    for (const k of page!.marks.slice(from.k)) { k.x0 += dx; k.x1 += dx; k.y0 += dy; k.y1 += dy; }
    if (ring) { ring.x0 += dx; ring.x1 += dx; ring.top += dy; ring.bot += dy; }
    y += dy; deep += dy; underY += dy;
  };
  /** The line written so far moves to the top of a new page (keeping its x positions). */
  // shortcut: an underline or marker still open on this line keeps its old start, molecules inside one are rare
  const carryLine = () => {
    const P = page!, g = P.glyphs.splice(from.g), c = P.connectors.splice(from.c), m = P.missing.splice(from.m), k = P.marks.splice(from.k);
    const ln = rec && P.lines.at(-1) === rec ? P.lines.splice(-1) : [];
    const y0 = y, d0 = deep;
    newPage();
    from = { g: 0, c: 0, m: 0, k: 0 };
    page!.glyphs.push(...g); page!.connectors.push(...c); page!.missing.push(...m); page!.marks.push(...k); page!.lines.push(...ln);
    const dy = y - y0;
    y = y0; deep = d0; shiftLine(dy);
  };
  let para: { rows: number; rest: string[] } | null = null; // the ordinary text line being written: its line breaks so far, the words still to come
  const letterW = (() => { const w = [...'eeeeeennnniiiissrrrraattddhhuullcgmobwfkz'].flatMap((c) => (lib.get(c) ?? []).slice(0, 2).map((g) => { const k = s0 * (g.scale ?? 1), [l, r] = inkX(g, [k, 0, 0, k, 0, 0]); return r - l; })); return w.length ? w.reduce((a, b) => a + b, 0) / w.length + (s.letterGap ?? 0.16) * xh : 0.9 * xh; })();
  /** About how wide these words come out (mm); costs no random number, so the writing stays as it is. */
  const roughW = (ws: string[]) => ws.reduce((a, w) => a + [...w.replace(/[\u0001-\u001f]/g, '')].length * letterW + (s.wordGap ?? DEFAULT_WORD_GAP) * xh, 0);
  /** Line break inside a paragraph: list items continue under their text. */
  const wrap = () => {
    // no first line of a paragraph alone at the bottom of a page, no last line alone at the top of the next: one line goes over too
    if (para && y + s.lineH * (1 + Math.max(0, lineDown)) > s.pageH - s.margin && y > s.margin + 1.5 * s.lineH && (!para.rows || (para.rows > 1 && roughW(para.rest) < 1.05 * (colR - colL)))) carryLine();
    if (para) para.rows++;
    newLine(); lineX = hangX === null ? lineStart + hang : hangX + gauss() * 0.12 * xh;
  };
  const drift = (x: number) => sit + slope * (x - lineStart) + amp * Math.sin((2 * Math.PI * x) / lambda + phase);

  // Emphasised words (bold, headings) are underlined: one pen stroke per line, pulled straight, below the letters.
  const penW = s.pen ?? PEN; // one ballpoint for everything: as wide in small writing as in big
  let twice = false;
  let closeBelow = false; // a sub-heading or label with its text right below: the underline stays up at the letters
  let under: { x0: number; x1: number; bot: number } | null = null; // bot: how far fractions in it reach below the line (mm)
  function closeUnderline() {
    if (!under) return;
    const { x0, x1, bot } = under, at = underline(x0, x1, (x) => y + drift(x), bot); // along the line's own drift, so it stays under the words
    if (twice) { const d = at - y + 0.3 * xh; pulled(x0, y + d, x1, y + d, FINE); underY = Math.max(underY, y + d); } // the result: underlined twice
    if (bot > 0.45 * xh) deep = Math.max(deep, underY); // below a fraction: what follows keeps clear of it
    under = null;
  }
  /**
   * An underline from x0 to x1 below the baseline base(x): just under the letters, or under the deepest descender (g, y, p)
   * in that stretch. One that would then reach the next line's letters stays up and leaves a gap around a single descender.
   * Never through a fraction: below its denominator (bot). Returns the height it stands at.
   */
  function underline(x0: number, x1: number, base: (x: number) => number, bot = 0): number {
    const desc: [number, number][] = [];
    let low = 0.3 * xh, deep = low; // under the other letters / under the descenders too (room for the line's lean included)
    for (const p of page!.glyphs) {
      const [t, u] = inkY(p.g, p.m), [l, r] = inkX(p.g, p.m), b = base((l + r) / 2);
      if (r < x0 || l > x1 || t > b || u < b - 0.5 * xh) continue; // only letters of this line
      if (u < b + 0.45 * xh) { low = Math.max(low, u - b + 0.25 * xh); continue; }
      // in a word written as one piece (ung) only its descender is in the way; letters taken as equally wide
      const at = [...p.g.key].findIndex((c) => /[gjpqyß]/.test(c)), n = [...p.g.key].length;
      desc.push(n > 1 && at >= 0 ? [l + ((r - l) * at) / n, l + ((r - l) * (at + 1)) / n] : [l, r]);
      deep = Math.max(deep, u - b + 0.25 * xh);
    }
    deep = Math.max(deep, low);
    // nobody pulls a long underline dead straight without a ruler: it bows a hair (at most 0.2 x-heights, so it stays clear of the letters)
    const soft: Feel = { ...FINE, bow: Math.min(0.0025 + 0.004 * h, (0.1 * xh) / (x1 - x0)) };
    if (bot > 0.45 * xh) { low = deep = Math.max(deep, bot + 0.15 * xh); desc.length = 0; }
    const at = Math.max(base(x0), base(x1)) + (deep <= s.lineH - (closeBelow ? 2.9 : 2.1) * xh ? deep : low);
    underY = Math.max(underY, at);
    if (deep <= s.lineH - (closeBelow ? 2.9 : 2.1) * xh) { pulled(x0, base(x0) + deep, x1, base(x1) + deep, soft); return at; }
    // one tail: the line stops for it; more of them would chop it into crumbs, so it is pulled through, as with a ruler
    if (desc.length > 1 && desc.some(([l]) => l < x1 - 2 * xh)) { pulled(x0, base(x0) + low, x1, base(x1) + low, soft); return at; }
    let from = x0;
    for (const [l, r] of desc.sort((a, b) => a[0] - b[0])) {
      if (l - 0.3 * xh - from > 0.8 * xh) pulled(from, base(from) + low, l - 0.3 * xh, base(l - 0.3 * xh) + low, soft);
      from = Math.max(from, r + 0.3 * xh);
    }
    if (x1 - from > 0.8 * xh) pulled(from, base(from) + low, x1, base(x1) + low, soft);
    return at;
  }
  // Circled ((text)) or boxed (\boxed{…}) words: drawn by hand around this line's piece of them.
  let ring: { box: boolean; x0: number; x1: number; top: number; bot: number; lead: boolean } | null = null; // lead: it began the line
  /** done: the box ends here (not just this line's piece of it). Returns how far the line's ink was moved sideways (mm). */
  function closeRing(done = false): number {
    if (!ring) return 0;
    const { box, lead, top: inkTop, bot: inkBot } = ring;
    let { x0, x1 } = ring;
    ring = null;
    if (box) {
      // roomy enough for what is inside (a fraction is taller than a word); corners overshoot a little, like a quick box
      const o = 0.15 * xh;
      const up = Math.min(-1.75 * xh, inkTop - y - 0.4 * xh), down = Math.max(0.7 * xh, inkBot - y + 0.4 * xh);
      // a tall box must not cut through the line above: move this line down a whole line (like a tall molecule)
      const drop = () => Math.max(0, Math.ceil((Math.max(Math.min(y - s.lineH, prevInk - 0.4 * xh) + 0.9 * xh, prevDeep + 0.5 * xh) - y - up) / s.lineH)) * s.lineH; // nor sit on a fraction's denominator there: a frame needs air
      // A boxed result under a formula with a deep fraction or root: pupils write it behind the calculation, on the same line.
      // So right after such a line it goes up there whenever it fits beside, instead of standing (or skipping a line) below.
      const left = prevLine ? prevLine.endX + 0.9 * xh : 0;
      let moved = 0;
      if (done && lead && prevLine && prevDeep > -Infinity && left + (x1 - x0) + 1.4 * xh <= prevLine.rightEdge && up > 0.9 * xh - s.lineH
        && (prevLine.y + up > prevLine.prevDeep + 0.3 * xh || left > prevLine.prevDeepR + 0.5 * xh)) { // up there it must clear the line above that one
        moved = left + 0.7 * xh - x0;
        const below = prevDeep, belowR = prevDeepR; // the formula line is this line now: what follows keeps clear of its fraction
        shiftLine(prevLine.y - y, moved);
        x0 += moved; x1 += moved;
        lineDown = Math.max(lineDown, prevLine.lineDown); prevDeep = prevLine.prevDeep; prevDeepR = prevLine.prevDeepR; deep = Math.max(deep, below); deepR = Math.max(deepR, belowR); prevLine = null;
      } else {
        if (y + drop() + down > s.pageH - 0.5 * s.margin && y > s.margin + 1.5 * s.lineH) carryLine(); // the box would run past the page bottom
        if (drop() > 0) shiftLine(drop());
      }
      const l = x0 - 0.55 * xh, r = x1 + 0.55 * xh;
      lineDown = Math.max(lineDown, Math.ceil((down - s.lineH + 1.6 * xh) / s.lineH));
      // pulled straight: about level and plumb (the line's drift taken at the box's middle), corners overshoot a little
      const top = y + drift((l + r) / 2) + up, bot = y + drift((l + r) / 2) + down;
      const oj = () => o * Math.max(0.3, 1 + 0.3 * gauss());
      pulled(l - oj(), top, r + oj(), top, FINE);
      pulled(r, top - oj(), r, bot + oj(), FINE);
      pulled(r + oj(), bot, l - oj(), bot, FINE);
      pulled(l, bot + oj(), l, top - oj(), FINE);
      return moved;
    }
    // an ellipse in one go, a bit more than once round; it widens slightly so the ends do not meet exactly
    const cx = (x0 + x1) / 2, cy = y + drift(cx) - 0.55 * xh, rx = (x1 - x0) / 2 + 0.6 * xh, ry = 1.35 * xh;
    const t0 = Math.PI * (0.9 + 0.2 * rand()), total = 2 * Math.PI + 0.3 + 0.2 * rand(), n = 5, d = total / n, k = (4 / 3) * Math.tan(d / 4);
    const at = (t: number) => { const sc = 1 + (0.07 * (t - t0)) / total; return [cx + rx * sc * Math.cos(t), cy - ry * sc * Math.sin(t), -rx * sc * Math.sin(t), -ry * sc * Math.cos(t)]; };
    for (let i = 0; i < n; i++) {
      const [ax, ay, adx, ady] = at(t0 + i * d), [bx, by, bdx, bdy] = at(t0 + (i + 1) * d);
      page!.connectors.push({ p: [[ax, ay], [ax + k * adx, ay + k * ady], [bx - k * bdx, by - k * bdy], [bx, by]], w0: penW, w1: penW });
    }
    return 0;
  }
  let mark: { x0: number; x1: number } | null = null;
  function closeMark() {
    if (!mark) return;
    const x0 = mark.x0 - 0.25 * xh, x1 = mark.x1 + 0.25 * xh;
    page!.marks.push({ x0, x1, y0: y + drift(x0) - 0.5 * xh, y1: y + drift(x1) - 0.5 * xh + gauss() * 0.05 * xh, h: 1.5 * xh });
    mark = null;
  }

  /**
   * A line pulled straight by hand (on the iPad the pen snaps it straight): no wobble, but never computer-exact. It leans
   * a little (turned about its middle, the ends move at most maxOff), its ends run over or stop short, a free one bows.
   * into: the end points at something (a box, a text) and only ever stops short of it. Returns where it really ends and its direction.
   */
  function pulled(x0: number, y0: number, x1: number, y1: number, f: Feel, o: { into?: boolean; on?: Page } = {}) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / len, uy = (y1 - y0) / len, cap = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    const t = cap((gauss() * f.tilt * Math.PI) / 180, Math.min((3 * f.tilt * Math.PI) / 180, Math.atan((f.maxOff * xh) / (len / 2)))), c = Math.cos(t), sn = Math.sin(t);
    const vx = ux * c - uy * sn, vy = ux * sn + uy * c, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const e0 = cap(gauss() * f.end, 2 * f.end) * xh, e1 = cap(gauss() * f.end, 2 * f.end) * xh * (o.into ? 0 : 1) - (o.into ? Math.abs(gauss() * f.end * xh) : 0);
    const a: Pt = [mx - vx * (len / 2 + e0), my - vy * (len / 2 + e0)], b: Pt = [mx + vx * (len / 2 + e1), my + vy * (len / 2 + e1)];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), bow = cap(gauss() * f.bow, 2 * f.bow) * d, nx = -vy * bow, ny = vx * bow;
    (o.on ?? page!).connectors.push({ p: [a, [a[0] + (b[0] - a[0]) / 3 + nx, a[1] + (b[1] - a[1]) / 3 + ny], [a[0] + (2 * (b[0] - a[0])) / 3 + nx, a[1] + (2 * (b[1] - a[1])) / 3 + ny], b], w0: penW, w1: penW });
    return { x: b[0], y: b[1], ux: vx, uy: vy };
  }
  const rule = (x0: number, y0: number, x1: number, y1: number, on = page!) => pulled(x0, y0, x1, y1, FINE, { on }); // frames: like drawn with a ruler, almost
  /** A slightly bowed, wobbly pen stroke from (x0, y0) to (x1, y1) in mm. */
  const stroke = (x0: number, y0: number, x1: number, y1: number) => {
    const j = () => gauss() * 0.03 * xh;
    x0 += j(); y0 += j(); x1 += j(); y1 += j();
    const dx = x1 - x0, dy = y1 - y0, bow = gauss() * 0.025;
    const nx = -dy * bow, ny = dx * bow;
    page!.connectors.push({ p: [[x0, y0], [x0 + dx / 3 + nx, y0 + dy / 3 + ny], [x0 + (2 * dx) / 3 + nx, y0 + (2 * dy) / 3 + ny], [x1, y1]], w0: penW, w1: penW });
  };

  /**
   * Arrows (→ ← ⇒ ⇔ ↔ ⇌) are drawn as pen strokes, so each one can have its own length: normal, long (-->) or very long (--->)
   * from clean(), a bit different every time, and as long as its label when one stands above it (->[Kat]).
   * shortcut: the head is two strokes, not the writer's own ">" sample; the label's letters are not joined up.
   */
  const FRACTION = /^\u0011([^\u0012]*)\u0012([^\u0013]*)\u0013([^\u0011]*)$/;
  const isForm = (w: string) => w.includes(ROOT[0]) || w.includes(FORM[0]);
  /** A word or formula the way it is written. */
  const layoutToken = (w: string, size: number): Laid => { const fr = isForm(w) ? null : FRACTION.exec(w); return isForm(w) ? layoutRun(w, size) : fr ? layoutFrac(fr[1], fr[2], fr[3], size) : layoutWord(flatFrac(w), size); };
  /** The pen strokes of a formula whose left end is at ox, dy below this line. */
  function drawBars(bars: Bar[], ox: number, dy: number) {
    for (const b of bars) {
      const x0 = ox + b.x0, x1 = ox + b.x1, y0 = y + drift(x0) + dy, y1 = y + drift(x1) + dy, j = () => gauss() * 0.02 * xh;
      if (b.c) page!.connectors.push({ p: [[x0, y0 + b.y0], [ox + b.c[0] + j(), y0 + b.c[1] + j()], [ox + b.c[2] + j(), y1 + b.c[3] + j()], [x1, y1 + b.y1]], w0: penW, w1: penW });
      else pulled(x0, y0 + b.y0, x1, y1 + b.y1, { ...FINE, tilt: 0.6 + 0.2 * h }); // a short fraction bar is never exactly level
    }
  }
  const ARROWS = /^(?:\u001b([^\u001c]*)\u001c)?([\u0001\u001f])?([→←⇒⇔↔⇌])$/;
  function drawArrow(am: RegExpExecArray, size: number) {
    const [, label, len, ch] = am, xs = xh * size;
    const lab = label ? layoutRun(label, 0.7 * size) : null;
    const L = Math.max((len === ARROW[1] ? 8 : len === ARROW[0] ? 5.2 : 3) * (0.8 + 0.4 * rand()) * xs, lab ? lab.inkR - lab.inkL + 1.4 * xs : 0);
    if (lineX > lineStart && lineX + L > rightEdge) wrap();
    const x0 = lineX, x1 = x0 + L, ym = (x: number, dy = 0) => y + drift(x) - 0.5 * xs + dy;
    const end = gauss() * 0.05 * xs; // the far end is never at exactly the same height
    const dbl = ch === '⇒' || ch === '⇔';
    /** Two barbs (or just the upper / lower one) leaning back from the tip. */
    const head = (tx: number, d: 1 | -1, dy = 0, only = 0) => {
      const hl = (dbl ? 0.7 : 0.55) * xs * (0.85 + 0.3 * rand()), a = (dbl ? 0.72 : 0.5) + gauss() * 0.05, bx = tx - d * hl * Math.cos(a), t = ym(tx, dy);
      for (const k of only ? [only] : [-1, 1]) stroke(bx, ym(bx, dy) + k * hl * Math.sin(a), tx, t);
    };
    const shaft = (a: number, b: number, dy = 0, tilt = 0) => stroke(a, ym(a, dy), b, ym(b, dy) + tilt);
    if (ch === '⇌') { shaft(x0, x1, -0.2 * xs, end); shaft(x1, x0, 0.2 * xs, -end); head(x1, 1, -0.2 * xs, -1); head(x0, -1, 0.2 * xs, 1); }
    else if (dbl) {
      const r = ch === '⇔' ? x0 + 0.3 * xs : x0;
      shaft(r, x1 - 0.3 * xs, -0.2 * xs, end); shaft(r, x1 - 0.3 * xs, 0.2 * xs, end);
      head(x1, 1, end); if (ch === '⇔') head(x0, -1);
    } else {
      shaft(x0, x1, 0, end);
      if (ch !== '←') head(x1, 1, end);
      if (ch !== '→') head(x0, -1);
    }
    if (lab) {
      const dx = x0 + (L - (lab.inkR - lab.inkL)) / 2 - lab.inkL, up = -0.75 * xs - Math.max(0, lab.bars.length ? extentY(lab, 0.7 * size)[1] : 0);
      for (const it of lab.items) {
        const m: Mat = [...it.m];
        m[4] += dx;
        m[5] += y + drift(m[4]) + up;
        page!.glyphs.push({ g: it.g, m });
      }
      drawBars(lab.bars, dx, up);
    }
    if (rec) rec.text += ` ${ch}`;
    else page!.lines.push(rec = { text: ch });
    lineX = x1 + Math.max(0.6 * xh, ((s.wordGap ?? DEFAULT_WORD_GAP) - 0.15 * h) * xs * looser());
  }

  /**
   * Structural formula inside the line (reactions: "[[Ethanol]] + 3 [[Sauerstoff]] → …"): bonds as pen strokes,
   * atom letters in the writer's hand, centred on the x-height. A tall molecule pushes the line down and keeps the
   * next line away.
   */
  function molGeom(mol: Molecule) {
    const xs = mol.atoms.map((a) => a.x), minX = Math.min(...xs), maxX = Math.max(...xs);
    const full = mol.atoms.some((a) => a.element === 'H'); // every H written: needs longer bonds to fit the letters
    const B = Math.min((full ? 3.2 : 2.6) * xh, (s.pageW - 2 * s.margin - 2 * xh) / Math.max(1, maxX - minX)); // bond length (mm)
    // how far each label sticks out left/right of its atom ("HO" runs left, "OH" right; capitals ~1.1 xh wide)
    const ext = mol.atoms.map((a) => {
      const w = 1.1 * xh * [...a.label].length, half = Math.min(0.4 * xh, w / 2);
      if (!a.label) return [0, 0];
      return a.label.length > a.element.length && a.dir === 'left' ? [w - half, half] : a.label.length > a.element.length && a.dir === 'right' ? [half, w - half] : [w / 2, w / 2];
    });
    const left = Math.min(...mol.atoms.map((a, i) => (a.x - minX) * B - ext[i][0]));
    const right = Math.max(...mol.atoms.map((a, i) => (a.x - minX) * B + ext[i][1]));
    const padL = -left;
    return { minX, B, padL, width: Math.max(xh, right - left) };
  }

  function placeMolecule(mol: Molecule, x0: number) {
    const ys = mol.atoms.map((a) => a.y);
    const { minX, B, padL } = molGeom(mol);
    // ink extent relative to the atom positions: a tall H or a pair's dash reach ~1.35 xh above and below their atom
    const top = Math.min(...mol.atoms.map((a, i) => ys[i] * B - (a.label ? 1.35 * xh : 0)));
    const bot = Math.max(...mol.atoms.map((a, i) => ys[i] * B + (a.label ? 1.35 * xh : 0)));
    const lift = () => Math.ceil((y - s.lineH + 0.9 * xh - (y - 0.5 * xh - (bot - top) / 2)) / s.lineH); // lines to move down: clear the previous line's descenders
    // runs past the page bottom: the whole line so far moves on to a new page (unless it already starts one)
    if (y + Math.max(0, lift()) * s.lineH - 0.5 * xh + (bot - top) / 2 > s.pageH - 0.5 * s.margin && y > s.margin + 1.5 * s.lineH) carryLine();
    const up = lift();
    if (up > 0) shiftLine(up * s.lineH); // shortcut: a molecule taller than a page still runs past the bottom, fine for school sizes
    const oy = y - 0.5 * xh - (top + bot) / 2, ox = x0 + padL - minX * B;
    lineDown = Math.max(lineDown, Math.ceil((oy + bot - (y + s.lineH - 1.6 * xh)) / s.lineH));
    deep = Math.max(deep, oy + bot); // so a tall piece in the next line (oxidation numbers) keeps off the lowest H
    const P = mol.atoms.map((a) => [ox + a.x * B, oy + a.y * B] as const);
    for (const b of mol.bonds) {
      let [x0, y0] = P[b.a], [x1, y1] = P[b.b];
      const len = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / len, uy = (y1 - y0) / len;
      // bonds stop at an oval around each letter (capitals are taller than wide)
      const gap = (i: number) => (mol.atoms[i].label ? xh / Math.hypot(ux / 0.65, uy / 1.05) : 0);
      x0 += ux * gap(b.a); y0 += uy * gap(b.a); x1 -= ux * gap(b.b); y1 -= uy * gap(b.b);
      const d = 0.13 * B, nx = -uy * d, ny = ux * d;
      if (b.order === 2 && b.inner) {
        // ring double bond: the second line sits inside the ring and is a bit shorter
        const cx = ox + b.inner.x * B, cy = oy + b.inner.y * B, side = Math.sign(nx * (cx - x0) + ny * (cy - y0)) || 1;
        stroke(x0, y0, x1, y1);
        stroke(x0 + ux * 0.15 * len + side * nx * 1.4, y0 + uy * 0.15 * len + side * ny * 1.4, x1 - ux * 0.15 * len + side * nx * 1.4, y1 - uy * 0.15 * len + side * ny * 1.4);
      } else if (b.order === 2) {
        stroke(x0 + nx, y0 + ny, x1 + nx, y1 + ny); stroke(x0 - nx, y0 - ny, x1 - nx, y1 - ny);
      } else if (b.order === 3) {
        stroke(x0, y0, x1, y1);
        stroke(x0 + nx * 1.4, y0 + ny * 1.4, x1 + nx * 1.4, y1 + ny * 1.4); stroke(x0 - nx * 1.4, y0 - ny * 1.4, x1 - nx * 1.4, y1 - ny * 1.4);
      } else stroke(x0, y0, x1, y1);
    }
    for (const r of mol.rings) {
      // aromatic ring: a circle in four pieces, like drawn in one go
      const cx = ox + r.x * B, cy = oy + r.y * B, R = r.r * B * (1 + gauss() * 0.04), k = 0.5523 * R, t0 = rand() * Math.PI * 2;
      for (let q = 0; q < 4; q++) {
        const a0 = t0 + (q * Math.PI) / 2, a1 = a0 + Math.PI / 2;
        const p0: [number, number] = [cx + R * Math.cos(a0), cy + R * Math.sin(a0)], p3: [number, number] = [cx + R * Math.cos(a1), cy + R * Math.sin(a1)];
        page!.connectors.push({ p: [p0, [p0[0] - k * Math.sin(a0), p0[1] + k * Math.cos(a0)], [p3[0] + k * Math.sin(a1), p3[1] - k * Math.cos(a1)], p3], w0: penW, w1: penW });
      }
    }
    mol.atoms.forEach((a, i) => {
      if (!a.label) return;
      const wd = layoutWord(a.label);
      // the element letter sits on the atom; H's run off to the side smiles-drawer chose
      const half = Math.min(0.4 * xh, (wd.inkR - wd.inkL) / 2);
      const dx = a.dir === 'right' && a.label.length > a.element.length ? P[i][0] - half - wd.inkL
        : a.dir === 'left' && a.label.length > a.element.length ? P[i][0] + half - wd.inkR
        : P[i][0] - (wd.inkL + wd.inkR) / 2;
      const [t0, b0] = wd.items.length ? inkY(wd.items[0].g, wd.items[0].m) : [-1.3 * xh, 0], dy = P[i][1] - (t0 + b0) / 2; // the letter's own middle on the atom, so no bond runs into a tall H
      for (const it of wd.items) { const m: Mat = [...it.m]; m[4] += dx; m[5] += dy; page!.glyphs.push({ g: it.g, m }); }
      for (const ms of wd.missing) page!.missing.push({ ...ms, x: ms.x + dx, y: ms.y + dy });
      // free electron pairs: a short dash just outside the letter, across the direction it points to
      for (const t of a.lone ?? []) {
        const c = Math.cos(t), sn = Math.sin(t), r = 1 / Math.hypot(c / Math.max(0.75 * xh, a.label === a.element ? (wd.inkR - wd.inkL) / 2 + 0.3 * xh : 0), sn / Math.max(1.15 * xh, (b0 - t0) / 2 + 0.25 * xh)), l = 0.32 * xh;
        const mx = P[i][0] + c * r, my = P[i][1] + sn * r;
        stroke(mx - sn * l, my + c * l, mx + sn * l, my - c * l);
      }
    });
  }

  /** A word wider than a whole line (a long compound, a link) is broken with a hyphen, like by hand. */
  let inset = 0; // a list item's text starts further in and wraps to there: that much less room (mm)
  const maxW = () => (inCell ? 1 : 0.85) * (colR - colL - inset); // room to spare: the real pass picks other variants and joins than the measuring one
  const strip = (x: string) => x.replace(/[\u0001-\u0006\u0014-\u0018\u001b\u001c\u001f]/g, '');
  const width = (x: string) => { const d = layoutWord(strip(x), heading ? 1.3 : 1); return d.inkR - d.inkL; };
  /** So few letters that they fit on the line, however wide they are: no need to measure. */
  const few = (tok: string) => strip(tok).length < (colR - colL - inset) / (1.5 * xh * (heading ? 1.3 : 1));
  const MOST = 400; // letters that could ever stand on one line: a pasted key of 20 000 letters would otherwise be measured whole, again and again
  const fit = (tok: string): string[] => {
    if (tok.startsWith(STRUCT[0]) && tok.endsWith(STRUCT[1]) && !molecule(tok.slice(1, -1).replaceAll(SP, ' '))) return tok.slice(1, -1).split(SP).filter(Boolean).flatMap(fit); // unknown name or broken SMILES: just written
    if (tok.includes('\u001c')) return few(tok) ? [tok] : tok.replace(/\u001b([^\u001c]*)\u001c/g, '($1) ').replace(/\u001c/g, ' ').replaceAll(SP, ' ').split(' ').filter(Boolean).flatMap(fit); // a label longer than the line stands before its arrow (half a mark left over, from an arrow inside the label, would come back here forever)
    if (tok.includes(FORM[0]) || ((tok.includes('\u0011') || tok.includes(ROOT[0])) && !inCell && !few(tok))) { // wider than the line or taller than half a page: written in words, so nothing runs off the paper
      if (few(tok) && strip(tok).length < 20 * (colR - colL) / (s.pageW - 2 * s.margin)) return [tok];
      const d = layoutToken(strip(tok), heading ? 1.3 : 1), [t, b] = extentY(d, 1);
      return d.inkR - d.inkL <= maxW() && b - t < 0.5 * s.pageH ? [tok] : flatFrac(tok).replaceAll(SP, ' ').replace(/[\u0007\u0011-\u0013\u001d\u001e\uF709-\uF70B]/g, ' ').split(' ').filter(Boolean).flatMap(fit); // (pieces of a torn formula would come back here forever)
    }
    if (tok.length < 2 || (tok.startsWith(STRUCT[0]) && tok.endsWith(STRUCT[1])) || tok.includes('\u0011') || tok.includes(ROOT[0]) || (few(tok) && strip(tok).length < 20 * (colR - colL) / (s.pageW - 2 * s.margin)) || (tok.length <= MOST && width(tok) <= maxW())) return [tok];
    let lo = 1, hi = Math.min(tok.length, MOST) - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (width(tok.slice(0, mid) + '-') <= maxW()) lo = mid; else hi = mid - 1; }
    return [tok.slice(0, lo) + '-', ...fit(tok.slice(lo))];
  };

  // Mind map (mindmap.ts plans it, this writes it): texts on line rows, the topic boxed, pen strokes out to the branches.
  const plans = new Map<string, MapPlan | null>();
  const wordGapMm = (size: number) => Math.max(0.6 * xh, (s.wordGap ?? DEFAULT_WORD_GAP) * xh * size);
  const wordW = (w: string, size: number) => { const d = layoutWord(flatFrac(strip(w)), size); return d.inkR - d.inkL; };
  const words = (text: string) => text.split(' ').filter(Boolean);
  // a little generous: the real pass picks other letters and joins than the measuring one
  const measure = (text: string, size: number) => 1.08 * (words(text).reduce((a, w) => a + wordW(w, size), 0) + 1.1 * Math.max(0, words(text).length - 1) * wordGapMm(size));
  const planOpts = () => ({ width: s.pageW - 2 * s.margin, xh, lineH: s.lineH, maxRows: Math.floor((s.pageH - 2 * s.margin) / s.lineH) - 2, wordGap: s.wordGap ?? DEFAULT_WORD_GAP, measure });
  const mapPlan = (token: string): MapPlan | null => {
    if (plans.has(token)) return plans.get(token)!;
    const t = decodeMap(token);
    const plan = t && planMindmap(t, planOpts());
    plans.set(token, plan);
    return plan;
  };
  const diaPlans = new Map<string, DiagramPlan | null>();
  const diaPlan = (token: string): DiagramPlan | null => {
    if (!diaPlans.has(token)) { const d = decodeDiagram(token); diaPlans.set(token, d && planDiagram(d, planOpts())); }
    return diaPlans.get(token)!;
  };
  /** Top and bottom of this hand's digits, from the baseline (mm): some write them nearly twice as tall as an x. */
  const digitBox = (): [number, number] => {
    const its = layoutWord('0123456789').items, mean = (f: (it: WordItem) => number) => its.reduce((a, it) => a + f(it), 0) / its.length;
    return its.length ? [mean((it) => it.m[5]), mean((it) => it.m[3] * it.g.h + it.m[5])] : [-1.3 * xh, 0];
  };
  const sumPlans = new Map<string, RechnenPlan | null>();
  const sumPlan = (token: string): RechnenPlan | null => {
    if (!sumPlans.has(token)) sumPlans.set(token, planRechnen(token, { ...planOpts(), measure: (t, size) => Math.max(...[0, 1, 2].map(() => { const d = layoutRun(t, size); return 1.04 * (d.inkR - d.inkL); })) /* the widest of three tries: other letters get picked when it is written */, digit: digitBox(), stacked: extentY(layoutRun(`${FRAC[0]}3${FRAC[1]}4${FRAC[2]}`, 1), 1) }));
    return sumPlans.get(token)!;
  };
  /** Lines of the text, a mind map or diagram that does not fit on a page as an indented list (a line of arrows) instead. */
  const expandMaps = (src: string) => src.split('\n').flatMap((line) => {
    if (line.startsWith(DIAGRAM[0])) {
      const d = decodeDiagram(line);
      return d && !diaPlan(line) ? diagramAsLines(d, HEAD, EMPH, INDENT) : d ? [line] : [];
    }
    if (line.startsWith(RECHNEN[0])) return sumPlan(line) ? [line] : rechnenAsLines(line);
    if (!line.startsWith(MAP[0])) return [line];
    const t = decodeMap(line);
    return t && !mapPlan(line) ? mapAsList(t, HEAD, EMPH, INDENT) : t ? [line] : [];
  });
  /** Not enough room below on this page for `rows` lines: start on the next one (unless we are at the top already). */
  const roomFor = (rows: number) => { if (y + rows * s.lineH > s.pageH - s.margin && y > s.margin + 1.5 * s.lineH) { lineDown = 0; y = s.pageH; newLine(); } };
  /** Texts of a mind map or diagram, each on its line row; X is the left edge, Y(row) a row's baseline. */
  function writeTexts(texts: MapText[], X: number, Y: (row: number) => number) {
    for (const t of texts) {
      const wds = t.text.split(' ').filter(Boolean).map((w) => layoutWord(flatFrac(strip(w)), t.size));
      const gaps = wds.map(() => wordGapMm(t.size) * looser());
      // a text in a box sits in its middle by the letters really written (they come out wider or narrower than measured)
      const width = wds.reduce((a, wd, i) => a + wd.inkR - wd.inkL + (i ? gaps[i - 1] : 0), 0);
      let x = X + (t.centre === undefined ? t.x : t.centre - width / 2);
      for (const [i, wd] of wds.entries()) {
        const ox = x - wd.inkL, yb = Y(t.row);
        let prevM: Mat | null = null;
        for (const it of wd.items) {
          const m: Mat = [...it.m];
          m[4] += ox; m[5] += yb;
          if (it.join && prevM && it.from && it.to && s.bridges !== false) page!.connectors.push(makeConnector(tf(prevM, it.from.x, it.from.y), dir(prevM, it.from), tf(m, it.to.x, it.to.y), dir(m, it.to), penW, penW, xh));
          page!.glyphs.push({ g: it.g, m });
          prevM = m;
        }
        for (const ms of wd.missing) page!.missing.push({ ...ms, x: ms.x + ox, y: ms.y + yb });
        x = ox + wd.inkR + gaps[i];
      }
    }
  }
  /** A box around text rows, four strokes that overshoot the corners a little (diagram.ts boxTop/boxBottom know its size). */
  function drawBox(box: MapPlan['box'], X: number, Y: (row: number) => number) {
    const k = box.size, o = 0.15 * xh;
    let l = X + box.x0, r = X + box.x1;
    let top = Y(box.row0) - 2.1 * xh * k, bot = Y(box.row1) + BOX_DOWN * xh * k;
    // tall ascenders, deep descenders or a line written wider than measured: the box grows around the ink, never through it
    for (const p of page!.glyphs) {
      const [gt, gb] = inkY(p.g, p.m), [gl, gr] = inkX(p.g, p.m), cx = (gl + gr) / 2, cy = (gt + gb) / 2;
      if (cx > l && cx < r && cy > top && cy < bot) { top = Math.min(top, gt - 0.3 * xh); bot = Math.max(bot, gb + 0.25 * xh); l = Math.min(l, gl - 0.3 * xh); r = Math.max(r, gr + 0.3 * xh); }
    }
    pulled(l - o, top, r + o, top, FINE); pulled(r, top - o, r, bot + o, FINE); pulled(r + o, bot, l - o, bot, FINE); pulled(l, bot + o, l, top - o, FINE);
  }
  /** An arrow head at (bx, by) for a shaft running in direction (ux, uy): two barbs leaning back from the tip. */
  function barbs(bx: number, by: number, ux: number, uy: number) {
    for (const k of [-1, 1]) {
      const ang = 0.45 + gauss() * 0.05, hl = 0.7 * xh * (0.85 + 0.3 * rand()), c = Math.cos(ang), sn = Math.sin(ang);
      pulled(bx - hl * (ux * c - k * uy * sn), by - hl * (k * ux * sn + uy * c), bx, by, FINE);
    }
  }
  function placeMap(p: MapPlan) {
    roomFor(p.rows);
    const X = s.margin, Y = (row: number) => y + row * s.lineH;
    writeTexts(p.texts, X, Y);
    for (const u of p.underlines) underline(u.x0 + X, u.x1 + X, () => Y(u.row));
    drawBox(p.box, X, Y);
    for (const [x0, r0, x1, r1] of p.links) pulled(X + x0, Y(r0) - 0.5 * xh, X + x1, Y(r1) - 0.55 * xh, FREE, { into: true });
    page!.lines.push({ text: p.texts.map((t) => t.text).join(' / ') });
    lineDown = Math.max(lineDown, p.rows); // the next line starts below the map
  }
  // Diagram (diagram.ts plans it): boxed texts on line rows, arrows and lines between them as pen strokes.
  function placeDiagram(p: DiagramPlan) {
    roomFor(p.rows);
    const X = s.margin, Y = (row: number) => y + row * s.lineH;
    writeTexts(p.texts, X, Y);
    for (const b of p.boxes) drawBox(b, X, Y);
    for (const k of p.strokes) {
      const e = pulled(X + k.x0, Y(k.y0), X + k.x1, Y(k.y1), LINE, { into: true }); // never into the box it points at
      if (k.head) barbs(e.x, e.y, e.ux, e.uy);
    }
    page!.lines.push({ text: p.texts.map((t) => t.text).join(' / ') });
    lineDown = Math.max(lineDown, p.rows);
  }

  // Function graph (plot.ts plans it, this draws it): axes, ticks and curves as pen strokes, numbers in the writer's own digits.
  function placePlot(p: PlotPlan) {
    const top = () => y - s.lineH + 0.6 * xh; // just below the previous line's descenders
    const cell = s.lineH / 2, onGrid = (v: number, phase: number, f: (n: number) => number) => f((v - phase) / cell - 1e-6) * cell + phase - v;
    if (top() + p.height + cell > s.pageH - s.margin && y > s.margin + 1.5 * s.lineH) { lineDown = 0; y = s.pageH; newLine(); }
    // the axes lie on lines of squared paper (boxes of half a line, as draw.ts rules them): shifted by less than a box
    let X = s.margin + Math.max(0, (s.pageW - 2 * s.margin - p.width) / 2), Y = top();
    if (p.origin) X += onGrid(X + p.origin[0], s.margin, Math.round), Y += onGrid(Y + p.origin[1], s.margin, Math.ceil);
    for (const [a, b] of p.axes) {
      const e = pulled(X + a[0], Y + a[1], X + b[0], Y + b[1], p.edges ? FINE : LINE);
      barbs(e.x, e.y, e.ux, e.uy);
    }
    for (const [a, b] of [...(p.edges ?? []), ...p.ticks]) pulled(X + a[0], Y + a[1], X + b[0], Y + b[1], FINE);
    for (const [a, b] of p.lines ?? []) pulled(X + a[0], Y + a[1], X + b[0], Y + b[1], LINE);
    for (const c of p.curves) {
      // a hand does not follow the curve exactly: the pen wanders a little around it
      let wob = 0;
      const q = c.map(([px, py], i): [number, number] => { wob = 0.7 * wob + gauss() * 0.012 * xh; return [X + px, Y + py + (i && i < c.length - 1 ? wob : 0)]; });
      // shortcut: one pen stroke per piece between two points (the GoodNotes eraser takes the curve piece by piece); merge them into one InkStroke if that bothers
      for (let i = 0; i + 1 < q.length; i++) {
        const p0 = q[Math.max(0, i - 1)], p1 = q[i], p2 = q[i + 1], p3 = q[Math.min(q.length - 1, i + 2)];
        page!.connectors.push({ p: [p1, [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2], w0: penW, w1: penW });
      }
    }
    for (const r of p.rings ?? []) for (const k of r.full ? [1, 0.66, 0.33] : [1]) { // a full one is filled by going round again, smaller
      const R = p.ringR! * k, q = [0, 1, 2, 3, 4].map((i): [number, number] => { const t = -1.9 - (i * Math.PI) / 2, g = R * (1 + (i % 4) * 0.03); return [X + r.x + g * Math.cos(t), Y + r.y + g * Math.sin(t)]; });
      for (let i = 0; i < 4; i++) { const t = -1.9 - (i * Math.PI) / 2, u = t - Math.PI / 2, h = 0.55 * R; page!.connectors.push({ p: [q[i], [q[i][0] + h * Math.sin(t), q[i][1] - h * Math.cos(t)], [q[i + 1][0] - h * Math.sin(u), q[i + 1][1] + h * Math.cos(u)], q[i + 1]], w0: penW, w1: penW }); }
    }
    let end = 0;
    for (const l of p.labels) {
      const wd = layoutWord(l.text.replace(/(?<=\p{L})_?(\d)(?!\d)/gu, (m, d: string) => (lib.has(SUB[+d]) ? SUB[+d] : m)), l.size); // N_1, P1: an index
      const dx = l.after !== undefined ? end + l.after - wd.inkL : X + l.x - (l.align === 'left' ? wd.inkL : l.align === 'right' ? wd.inkR : (wd.inkL + wd.inkR) / 2), dy = Y + l.y;
      end = dx + wd.inkR;
      for (const it of wd.items) { const m: Mat = [...it.m]; m[4] += dx; m[5] += dy; page!.glyphs.push({ g: it.g, m }); }
      for (const ms of wd.missing) page!.missing.push({ ...ms, x: ms.x + dx, y: ms.y + dy });
    }
    page!.lines.push({ text: p.text });
    lineDown = Math.max(lineDown, p.rows - 1); // the next line starts below the graph
  }

  /** Probability tree or calculation on paper (rechnen.ts plans it): digits on the squares, fractions in the branches, lines as pen strokes. */
  function placeRechnen(p: RechnenPlan) {
    roomFor(p.rows);
    clearAbove(-1.9 * xh); // below a deep fraction in the line above
    const X = s.margin, Y = y;
    for (const [x0, y0, x1, y1] of p.strokes) pulled(X + x0, Y + y0, X + x1, Y + y1, FINE);
    for (const c of p.curves ?? []) {
      const [a, b, d, e] = c.p.map(([px, py]): Pt => [X + px, Y + py]), ux = e[0] - d[0], uy = e[1] - d[1], len = Math.hypot(ux, uy) || 1;
      page!.connectors.push({ p: [a, b, d, e], w0: penW, w1: penW });
      if (c.head) barbs(e[0], e[1], ux / len, uy / len);
    }
    for (const l of p.labels) {
      const wd = layoutRun(l.text, l.size), dx = X + l.x - (l.align === 'left' ? wd.inkL : l.align === 'right' ? wd.inkR : (wd.inkL + wd.inkR) / 2), dy = Y + l.y;
      for (const b of wd.bars) pulled(dx + b.x0, dy + b.y0, dx + b.x1, dy + b.y1, FINE);
      let prevM: Mat | null = null;
      for (const it of wd.items) {
        const m: Mat = [...it.m];
        m[4] += dx; m[5] += dy;
        if (it.join && prevM && it.from && it.to && s.bridges !== false) page!.connectors.push(makeConnector(tf(prevM, it.from.x, it.from.y), dir(prevM, it.from), tf(m, it.to.x, it.to.y), dir(m, it.to), penW, penW, xh));
        page!.glyphs.push({ g: it.g, m });
        prevM = m;
      }
      for (const ms of wd.missing) page!.missing.push({ ...ms, x: ms.x + dx, y: ms.y + dy });
    }
    page!.lines.push({ text: p.text });
    lineDown = Math.max(lineDown, p.rows);
  }

  /** before: lines still to be written above the graph. It is drawn a bit smaller when that saves a new page. */
  const plotPlan = (spec: string, before = 0) => {
    const fig = figurSpec(spec), ps = fig === null ? parsePlot(spec) : null, left = Math.floor((s.pageH - s.margin - y) / s.lineH) - before;
    const o = { width: s.pageW - 2 * s.margin, xh, lineH: s.lineH, maxRows: left * s.lineH >= 65 ? left : Math.floor((s.pageH - 2 * s.margin) / s.lineH) - 2 };
    if (spec.startsWith(RAUM)) return planRaum(spec, { ...o, measure, maxRows: left >= 13 ? left : 14 }); // squeezed into the rest of a page nobody could read it
    return fig !== null ? planFigur(fig, { ...o, measure }) : ps && planPlot(ps, { ...o, measure });
  };
  /** Writes one line of the text from lineX on (newLine() has put the pen there). */
  const writeLine = (line: string, plan?: StepPlan) => {
    const system = romans = isSystem(line);
    heading = line.startsWith(HEAD); // first of all: a drawing right below a heading is not part of it (it came out in the heading's colour)
    if (line.startsWith(MAP[0])) { placeMap(mapPlan(line)!); return; }
    if (line.startsWith(DIAGRAM[0])) { placeDiagram(diaPlan(line)!); return; }
    if (line.startsWith(RECHNEN[0])) { placeRechnen(sumPlan(line)!); return; }
    const plotSpec = decodePlot(line);
    if (plotSpec !== null) {
      const p = plotPlan(plotSpec);
      if (p) { placePlot(p); return; }
      const fig = figurSpec(plotSpec);
      line = fig !== null ? figurText(fig) : plotSpec.startsWith(RAUM) ? plotSpec : `plot: ${plotSpec}`; // not a formula the app can draw: just write it
    }
    let emph = false, marking = false, ringing = false, boxing = false;
    const indent = line.length - line.replace(new RegExp(`^${INDENT}+`), '').length; // steps of a nested list item
    lineX += indent * 2 * xh;
    hang = indent * 2 * xh; hangX = null;
    if (plan) { rightEdge = colR; hangX = plan.base + plan.hang; }
    inset = plan ? 0 : Math.min(hang + (/^(?:[•\-–*]|\d{1,2}[.)]|\d{0,2}[a-z]\)) /.test(strip(line).trimStart()) ? 2.5 * xh : 0), 0.6 * (colR - colL));
    let started = false;
    const size = !heading ? 1 : line.startsWith(HEAD + HEAD) ? 1.12 : 1.3; // headings are written a bit bigger
    const toks = (plan?.tokens ?? line.split(/\s+/).filter(Boolean)).flatMap((t, k) => fit(t).map((x, n): [number, string] => [n ? -1 : k, x])), bare = toks.map((t) => strip(t[1]));
    para = plan || inBlock || heading ? null : { rows: 0, rest: [] };
    for (let [j, [k, token]] of toks.entries()) {
      if (para) para.rest = bare.slice(j);
      if (plan) {
        const at = plan.at.get(k);
        if (plan.rows.has(k)) { if (deep > y + s.lineH - 2.1 * xh) lineDown = Math.max(lineDown, 1); newLine(); /* clear of a fraction or matrix in the row above */ rightEdge = colR; lineX = plan.base + at!; }
        else if (at !== undefined) lineX = Math.max(lineX - (k ? 0.35 * xh : lineX), plan.base + at + Math.max(-0.1, Math.min(0.1, gauss() * 0.07)) * xh); // in one column by eye, not by ruler
      }
      if (token.startsWith(STRUCT[0]) && token.endsWith(STRUCT[1])) { // clean() puts spaces around it
        const spec = token.slice(1, -1).replace(/\u0010/g, ' '), mol = molecule(spec);
        if (mol) {
          const g = molGeom(mol);
          if (lineX > lineStart && lineX + g.width > rightEdge) wrap();
          placeMolecule(mol, lineX);
          if (rec) rec.text += ` ${spec}`;
          else page!.lines.push(rec = { text: spec });
          lineX += g.width + Math.max(0.6 * xh, (s.wordGap ?? DEFAULT_WORD_GAP) * xh);
          continue;
        }
        token = spec; // unknown name or broken SMILES: just write it
      }
      const am = ARROWS.exec(token);
      if (am) { drawArrow(am, size); continue; }
      const word = token.replace(/[\u0001-\u0006\u0014-\u0018\u001b\u001c\u001f]/g, '');
      if (token.includes(EMPH[0])) { emph = true; twice = token.includes(EMPH[0] + EMPH[0]); }
      if (token.includes(MARK[0])) marking = true;
      if (token.includes(CIRC[0])) ringing = true;
      if (token.includes(BOX[0])) boxing = true;
      const close = () => {
        if (token.includes(EMPH[1])) { closeUnderline(); emph = false; }
        if (token.includes(MARK[1])) { closeMark(); marking = false; }
        if (token.includes(CIRC[1]) || token.includes(BOX[1])) { const dx = closeRing(true); ringing = boxing = false; return dx; }
        return 0;
      };
      // a ring or box needs room on both sides, or it runs into the neighbouring words
      const roomAfter = token.includes(CIRC[1]) || token.includes(BOX[1]) ? 0.5 * xh : 0;
      if (!word) { lineX += close() + roomAfter; continue; }
      if ((token.includes(CIRC[0]) || token.includes(BOX[0])) && lineX > lineStart) lineX += 0.5 * xh;
      const first = lineX === lineStart + hang;
      // no two bullets look alike (a bit bigger or smaller, higher or lower), but they stand in one column: the line's wandering
      // left edge does not move them, only a hair of their own
      const bullet = first && !started && /^(?:[•\-–*]|\d{1,2}[.)])$/.test(word);
      started = true;
      if (bullet) lineX = colL + hang + 0.6 + (rand() - 0.5) * 0.3;
      romans = system || (NUMERAL.test(word) && !(/\.$/.test(word) && bare[j + 1]) /* "mit II. Klasse" */ && !/^[=≈]/.test(bare[j + 1] ?? '') /* the current: "mit I = 2 A" */ && +systems + +BEFORE.test(bare[j - 1] ?? '') > +/^\(?I(?![IVX])/.test(word));
      const wd = layoutToken(word, bullet ? size * (0.85 + 0.3 * rand()) : size), built = wd.bars.some((b) => !b.deco) || isForm(word);
      const lift = bullet ? (rand() - 0.5) * 0.2 * xh : 0;
      // "| · 2" behind a reaction (no column of steps there): it stands clearly apart from the formula
      if (!plan && word === '|' && lineX > lineStart && /^[·:*+\-–]/.test(bare[j + 1] ?? '') && !bare.slice(j + 1).includes('|') && !/\([^()]*$/.test(bare.slice(0, j).join(' ')) /* T(1 | -3) is a point */) lineX += 2 * xh;
      if (lineX > lineStart && bare[j - 1] === '|' && ROMAN.test(bare[j])) lineX += 1.2 * xh;
      // lineX is where the next word's ink starts
      let room = lineX - wd.inkL + wd.inkR;
      if (!plan && !bullet && /^[=≈≠<>≤≥+\-±·]$/.test(word) && toks[j + 1] && room > rightEdge - 15 * xh && room <= rightEdge) room += wordGapMm(1) + calcW(toks[j + 1][1]) + (toks[j + 2] && glued(bare[j + 1], bare[j + 2]) ? Math.max(roughW([bare[j + 2]]), wordGapMm(1) + calcW(toks[j + 2][1])) + xh /* and its unit, estimated on the safe side */ : 0); // "c =" never ends a line: the sign goes down with its number
      let n = j + 1;
      while (!plan && (n > j + 1 || !/^[=≈≠<>≤≥∈]$/.test(word)) /* its number: see above */ && n < j + 4 && n < bare.length && glued(bare[n - 1], bare[n])) n++; // "z. B." stays together
      // The last word of a line is squeezed in when it only just does not fit: a bit closer to the one before it and its letters narrower.
      const over = room - rightEdge, W = wd.inkR - wd.inkL;
      if (over > 0 && para && n === j + 1 && !built && !wd.bars.length && wd.items.length > 2 && lineX > lineStart + 0.5 * (colR - colL) && over <= 0.12 * xh + 0.1 * W) {
        const q = 1 - Math.max(0, over - 0.12 * xh) / W;
        lineX -= Math.min(over, 0.12 * xh);
        for (const it of wd.items) { it.m[0] *= q; it.m[2] *= q; it.m[4] *= q; }
        for (const ms of wd.missing) { ms.x *= q; ms.w *= q; }
        wd.inkL *= q; wd.inkR *= q;
      } else if (lineX > lineStart && room + roughW(bare.slice(j + 1, n)) + 0.7 * xh * (n - j - 1) > rightEdge) wrap(); // 0.7: the gaps between them may come out wider
      // plain words: up to their ascenders; with a raised bracket up to their real ink
      // So does what stands right below a fraction or its underline, many hands write digits and capitals taller; 0.25: the bands measure a bit generously.
      const below = !inCell && lineX < prevDeepR && Math.max(prevDeep, prevUnder) > y - s.lineH + 0.5 * xh;
      const [wTop, wBot] = built ? extentY(wd, size) : [word.includes('^') || below ? Math.min(-1.5 * xh * size, extentY(wd, size)[0] + (below ? 0.25 * xh : 0)) : -1.5 * xh * size, 0];
      // A fraction or root that would just touch the one above (formula, then the numbers put in) is written a little lower,
      // like a pupil squeezes it in: the line stays where it is. Only a real overlap skips a line.
      const form = word.includes(FORM[0]);
      let hit = -Infinity; // the tail of a g or y in the line above, right over the fraction
      if (built && !form && !inBlock) for (const p of page!.glyphs.slice(0, from.g)) { const [a, b] = inkX(p.g, p.m); if (b > lineX && a < lineX - wd.inkL + wd.inkR) hit = Math.max(hit, inkY(p.g, p.m)[1]); }
      const tight = Math.max(prevDeep, hit) + 0.15 * xh - (y + wTop); // under a heading's line there is no squeezing in, see clearAbove
      let nudge = built && !form && tight > 0.15 * xh && tight <= 0.75 * xh ? tight : 0;
      if (!nudge) clearAbove(wTop, form, hit);
      if (built && !inBlock && y + wBot + nudge > s.pageH - 0.4 * s.margin && y > s.margin + 1.5 * s.lineH) { carryLine(); nudge = 0; clearAbove(wTop, form); } // a tall matrix would run off the page
      if (built) deep = Math.max(deep, y + wBot + nudge);
      if (form && !inBlock) { const down = Math.ceil((wBot - s.lineH + 1.6 * xh) / s.lineH); if (down > lineDown) { lineDown = down; formDown = true; } }
      const ox = lineX - wd.inkL;
      if (built) deepR = Math.max(deepR, ox + wd.inkR);
      const plain = flatFrac(word).replace(/\u0010/g, ' ');
      if (rec) rec.text += ` ${plain}`;
      else page!.lines.push(rec = { text: plain });
      drawBars(wd.bars, ox, nudge);
      let prevM: Mat | null = null, prevG: GlyphMeta | null = null;
      for (const it of wd.items) {
        const m: Mat = [...it.m];
        m[4] += ox;
        m[5] += y + drift(m[4]) + lift + nudge;
        if (it.join && prevM && prevG && it.from && it.to && s.bridges !== false) {
          page!.connectors.push(makeConnector(
            tf(prevM, it.from.x, it.from.y), dir(prevM, it.from),
            tf(m, it.to.x, it.to.y), dir(m, it.to),
            penW, penW, xh,
          ));
        }
        page!.glyphs.push({ g: it.g, m });
        prevM = m; prevG = it.g;
      }
      for (const ms of wd.missing) page!.missing.push({ ...ms, x: ms.x + ox, y: ms.y + y + drift(ms.x + ox) });
      if (emph) under = { x0: under?.x0 ?? ox + wd.inkL, x1: ox + wd.inkR, bot: Math.max(under?.bot ?? 0, built ? wBot + nudge : 0) };
      if (marking) {
        // the highlighter runs from the first to the last letter: a comma, full stop or bracket at the edge stays plain
        let l = Infinity, r = -Infinity;
        if (!wd.missing.length) for (const it of wd.items) if (!/^[.,;:!?()"„“”»«]+$/.test(it.g.key)) { const [a, b] = inkX(it.g, it.m); l = Math.min(l, a); r = Math.max(r, b); }
        if (l > r) { l = wd.inkL; r = wd.inkR; }
        mark = { x0: mark?.x0 ?? ox + l, x1: ox + r };
      }
      if (ringing || boxing) {
        let top = ring?.top ?? Infinity, bot = ring?.bot ?? -Infinity;
        for (const p of wd.items.length ? page!.glyphs.slice(-wd.items.length) : []) { const [a, b] = inkY(p.g, p.m); top = Math.min(top, a); bot = Math.max(bot, b); }
        for (const b of wd.bars) { top = Math.min(top, y + nudge + Math.min(b.y0, b.y1)); bot = Math.max(bot, y + nudge + Math.max(b.y0, b.y1)); }
        ring = { box: boxing, x0: ring?.x0 ?? ox + wd.inkL, x1: ox + wd.inkR, top, bot, lead: ring?.lead ?? first };
      }
      const moved = close(); // a box that went up beside the line above takes the pen with it
      // people leave a bit more room after a full stop, and some after a comma: its ink is low and small, the next word would look glued on
      const sentenceEnd = /[.!?]["“”»)]*$/u.test(word) ? 0.3 * xh : /[,;:]["“”»)]*$/u.test(word) ? 0.2 * xh : 0;
      lineX = ox + moved + wd.inkR + sentenceEnd + roomAfter + Math.max(0.85 * Math.min(1, s.wordGap ?? DEFAULT_WORD_GAP) * xh, ((s.wordGap ?? DEFAULT_WORD_GAP) - 0.15 * h) * xh * size * looser());
      // a list item's wrapped lines start under its text, not under the bullet
      if (bullet || (first && !plan && /^\d{0,2}[a-z]\)$/.test(word))) hangX = lineX;
    }
  };

  // Flash cards and note boxes (cards.ts marks their lines): the lines are written into columns inside a ruled frame.
  // A block is never split over two pages: one that does not fit moves to the next page as a whole.
  // One taller than a whole page is written as plain lines instead.
  /** split: where the first of two columns ends (share of the width), or the edges of a table row's cells (page mm). Without a frame (Cornell rows) the block tiles with the next one; returns its extent then, null if it became plain lines. */
  const CELL_PAD = 0.7; // air left and right inside a table cell, in x-heights
  function placeBlock(cols: string[][], gap: boolean, split: number | number[] = 0.5, frame = true, above = 0, centre: boolean[] = []) {
    const cells = Array.isArray(split), L = s.lineH, l = s.margin, r = s.pageW - s.margin, pad = (cells ? CELL_PAD : 1.2) * xh, xs = cells ? split : cols.length > 1 ? [l, l + split * (r - l), r] : [l, r];
    const yStart = y;
    if (gap && y > s.margin + L) y += L; // a free line between the text above and the frame
    let tall = cells && cols.flat().some((c) => c.includes(FRAC[0]) || c.includes(ROOT[0])) ? 0.5 * L : 0; // a fraction in a table: the row is two lines high, its text in the middle
    if (cells) for (const w of cols.flat().join(' ').split(/\s+/)) if (w.includes(FORM[0])) tall = Math.max(tall, Math.ceil((0.05 * xh + above - extentY(layoutRun(strip(w), 1), 1)[0] - 0.7 * L) / (0.5 * L)) * 0.5 * L); // a matrix: as high as it needs
    y += tall;
    let y0 = y, end = y0 + (frame && cols.length > 1 ? L : 0); // a card is at least two lines tall
    const P = page!, at = { g: P.glyphs.length, c: P.connectors.length, m: P.missing.length, l: P.lines.length, k: P.marks.length };
    inBlock = true; inCell = cells;
    cols.forEach((lines, c) => {
      colL = xs[c] + (frame || cells || c ? pad : 0); colR = xs[c + 1] - (frame || cells || c < cols.length - 1 ? pad : 0); y = y0 - L; lineDown = 0; deep = -Infinity; if (!cells) underY = -Infinity; prevLine = null; rec = null;
      prevInk = frame ? y0 - Math.max(0.8 * L, 2.1 * xh) + 0.2 * xh : -Infinity;
      const g0 = P.glyphs.length, c0 = P.connectors.length, m0 = P.missing.length;
      underY = -Infinity; // an underline in the cell beside it does not push this one down
      const steps = cells ? [] : planSteps(lines, true);
      let base = 0;
      for (const [k, line] of lines.entries()) { newLine(); base ||= lineStart; writeLine(line, steps[k] && { ...steps[k], base }); }
      closeUnderline(); closeMark(); closeRing(); accentLine();
      if (centre[c] && P.glyphs.length > g0) { // numbers of a value table stand in the middle of their cell
        const ink = P.glyphs.slice(g0).map(({ g, m }) => inkX(g, m)), dx = (colL + colR - Math.min(...ink.map((q) => q[0])) - Math.max(...ink.map((q) => q[1]))) / 2;
        for (const q of P.glyphs.slice(g0)) q.m[4] += dx;
        for (const q of P.connectors.slice(c0)) for (const t of q.p) t[0] += dx;
        for (const q of P.missing.slice(m0)) q.x += dx;
      }
      const air = cells ? tall + 0.3 * L : frame ? 0.45 * L : L - 1.6 * xh; // below the last baseline, before the frame or the next text
      end = Math.max(end, y + lineDown * L, y + Math.ceil((deep + 0.1 * xh - air - y) / L) * L);
    });
    end += tall;
    inBlock = inCell = false; colL = l; colR = r; heading = false;
    if (end - y0 > s.pageH - 2 * s.margin - 2 * L) {
      P.glyphs.length = at.g; P.connectors.length = at.c; P.missing.length = at.m; P.lines.length = at.l; P.marks.length = at.k;
      y = yStart - L; lineDown = 0; deep = -Infinity;
      for (const line of cols.flat()) { newLine(); writeLine(line); }
      return null;
    }
    if (end > s.pageH - s.margin && y0 > s.margin + L + 0.01) {
      const g = P.glyphs.splice(at.g), c = P.connectors.splice(at.c), m = P.missing.splice(at.m), ln = P.lines.splice(at.l), k = P.marks.splice(at.k);
      newPage();
      const dy = y - y0;
      for (const x of g) x.m[5] += dy;
      for (const x of c) for (const q of x.p) q[1] += dy;
      for (const x of m) x.y += dy;
      for (const x of k) { x.y0 += dy; x.y1 += dy; }
      page!.glyphs.push(...g); page!.connectors.push(...c); page!.missing.push(...m); page!.lines.push(...ln); page!.marks.push(...k);
      y0 += dy; end += dy;
    }
    y = end; rec = null; deep = -Infinity;
    from = { g: page!.glyphs.length, c: page!.connectors.length, m: page!.missing.length, k: page!.marks.length };
    if (cells) { lineDown = 0; return { x: xs[1], top: y0 - tall - 0.7 * L, bot: end + 0.3 * L }; }
    if (!frame) { lineDown = 0; return { x: xs[1], top: y0 - 0.75 * L, bot: end + 0.25 * L }; }
    const top = y0 - Math.max(0.8 * L, 2.1 * xh), bot = end + 0.45 * L;
    rule(l, top, r, top); rule(r, top, r, bot); rule(r, bot, l, bot); rule(l, bot, l, top);
    if (cols.length > 1) rule(xs[1], top, xs[1], bot); // the fold line of a card
    lineDown = 1; // the next line keeps a line's distance from the frame
    return null;
  }

  // Short calculations, a) b) c): two beside each other like in an exercise book, instead of one long column at the left edge.
  const TASK = new RegExp(`^${HEAD}*(?:${EMPH[0]})?(?:[a-z]|\\d{1,2}[a-z]?)\\)`), CALC = /^[^•]*[=≈<>≤≥]/;
  /** Width of a calculation line with its fractions and roots the way they are written (measure() takes a fraction as 1/2 in a row). */
  const calcW = (line: string) => line.split(/\s+/).map(strip).filter(Boolean).reduce((a, w) => {
    const d = ARROWS.test(w) ? { inkL: 0, inkR: 4 * xh } : layoutToken(w, 1);
    return a + d.inkR - d.inkL + wordGapMm(1);
  }, -wordGapMm(1));
  /**
   * The steps of a calculation, as in an exercise book: their equals signs stand exactly under each other, what is done to both
   * sides ("| +3") stands in a column of its own behind them, and a long one breaks before = + - · and goes on beside the equals sign.
   * Places (mm) count from where the calculation's first line starts. undefined: an ordinary line.
   */
  function planSteps(ls: string[], task = false): (Omit<StepPlan, 'base'> | undefined)[] {
    const out: (Omit<StepPlan, 'base'> | undefined)[] = ls.map(() => undefined), max = 0.97 * (colR - colL - 1), gap = wordGapMm(1);
    for (let i = 0; i < ls.length; i++) {
      if (ls[i] && !ls[i - 1]) { let e = i; while (ls[e]) e++; if (ls.slice(i, e).some(isProgram)) { i = e; continue; } }
      const group: { i: number; p: Step; w: number[] }[] = [];
      let j = i;
      for (; j < ls.length; j++) {
        if (!ls[j] && group.length && ls[j - 1] && ls[j + 1] && parseStep(ls[j + 1])) continue; // display formulas come with an empty line between them
        const width = (p: Step) => p.tokens.map((t, n) => (ARROWS.test(strip(t)) ? 3.3 * xh + gap : strip(t) ? calcW(t) + gap + (strip(t) === '|' && ROMAN.test(strip(p.tokens[n + 1] ?? '')) ? 1.2 * xh : 0) : 0));
        let p = ls[j].startsWith(INDENT) && !task ? null : parseStep(ls[j]); // indented outside a) b): a list or program code
        if (!p || p.tokens.slice(p.start, p.eq).some((t) => ARROWS.test(strip(t)))) break; // "1 cm -> 250 m = …": no column of equals signs
        let w = width(p);
        const apart = sum(w) > max ? parseStep(ls[j], true) : null; // too long and written without spaces
        if (apart) w = width(p = apart);
        if (w.some((v) => v > max)) break; // one piece wider than the line: written like any other text, which splits it
        group.push({ i: j, p, w });
      }
      if (!group.length) continue;
      const lead = (g: (typeof group)[number]) => sum(g.w.slice(0, g.p.eq)), rest = (g: (typeof group)[number]) => sum(g.w.slice(g.p.eq, g.p.op));
      const near = group.filter((g) => lead(g) <= 0.5 * max); // one very long left side does not push all the others to the right
      const eq = group.length > 1 ? Math.max(0, ...near.map(lead)) * 1.02 : lead(group[0]);
      const left = (g: (typeof group)[number]) => (lead(g) > eq || (eq + rest(g) > max && lead(g) + rest(g) <= max) ? lead(g) : eq); // moved over it would not fit: it starts at the edge
      const ops = group.filter((g) => g.p.op < g.p.tokens.length), tight = group.length > 1 && group.every((g, k) => !k || g.i > group[k - 1].i + 1), opW = Math.max(0, ...ops.map((g) => sum(g.w.slice(g.p.op))));
      const opX = Math.min(Math.max(0, ...ops.map((g) => left(g) + rest(g))) + 1.2 * xh, Math.max(0, max - opW));
      for (const g of group) {
        const { p, w } = g, e = left(g), total = e + rest(g);
        if (lead(g) > 0.9 * max || w.some((v, k) => k > p.eq && e + w[p.eq] + v > max) || (group.length === 1 && !ops.length && total <= max)) continue; // hardly anything fits behind the equals sign: an ordinary line
        const at = new Map([[p.start, e - sum(w.slice(p.start, p.eq))], [p.eq, e]]), start = at.get(p.start)!;
        const from = (k: number) => (isRel(p.tokens[k]) ? e : breakRank(p, k) === 3 ? start : e + w[p.eq]);
        const rows = breakRows(p, w, max + gap, start - sum(w.slice(0, p.start)), from);
        for (const k of rows) at.set(k, from(k));
        const last = rows.at(-1), pen = last === undefined ? total : from(last) + sum(w.slice(last, p.op));
        if (p.op < p.tokens.length) { at.set(p.op, opX); if (pen > opX + 0.3 * xh) { if (pen + opW <= max + gap) at.delete(p.op); else rows.push(p.op); } } // no room beside it: below, in the same column
        out[g.i] = { tokens: p.tokens, at, rows: new Set(rows), hang: e + w[p.eq], end: Math.max(rows.length ? max : total, p.op < p.tokens.length ? opX + opW : 0) };
      }
      const head = out[i];
      if (head) head.need = sum(group.map((g) => (/[\u0011\uF709]/.test(ls[g.i]) ? 2 : 1) + (out[g.i]?.rows.size ?? 0))) + (tight ? 0 : j - i - group.length);
      if (tight) for (const g of group) if (out[g.i]) out[g.i]!.tight = true;
      i = j - 1;
    }
    return out;
  }
  /** The lines of the task that starts at line i, its calculation one step in under the label; null if it is something else (text, a list). */
  const taskAt = (i: number): { lines: string[]; width: number; end: number } | null => {
    if (!TASK.test(lines[i] ?? '')) return null;
    let end = i + 1;
    while (lines[end] && !TASK.test(lines[end])) end++;
    const own = lines.slice(i, end), W = s.pageW - 2 * s.margin;
    if (!own.some((l) => CALC.test(l)) || own.some((l) => /^[•\-–\u0019\u0018]|[\uF701-\uF708\uF710-\uF7FF]/.test(l) || l.includes(STRUCT[0]))) return null;
    if (own.length > 1 && /^\S+$/.test(own[0])) own.splice(0, 2, `${own[0]} ${own[1]}`); // a bare "a)" starts the calculation's first line
    const width = Math.max(...own.map((l, k) => 1.03 * calcW(l) + (k ? 2 * xh : 0))) + 2.4 * xh; // and the space between the columns
    const wide = Math.max(width, ...planSteps(own.map((l, k) => (k ? INDENT + l : l)), true).map((p) => (p ? p.end + 2.4 * xh : 0)));
    return wide > W ? null : { lines: own.map((l, k) => (k ? INDENT + l : l)), width: wide, end };
  };
  /** Edges of a table's columns (page mm): as wide as their longest cell; too wide together, they share what is left beyond each one's longest word. even: columns of a value table, all equally wide. Null: does not fit at all. */
  const tableCols = (rows: string[][], even: boolean[]): number[] | null => {
    const W = s.pageW - 2 * s.margin, room = 2 * CELL_PAD * xh + 0.25 * xh, n = rows[0].length;
    const max = (f: (c: string) => number) => Array.from({ length: n }, (_, k) => 1.15 * cellSize * Math.max(2 * xh, ...rows.map((r) => (r[k] ? f(r[k]) : 0))) + room);
    const full = max(calcW), least = max((c) => Math.max(...c.split(/\s+/).map(calcW)));
    for (const a of [full, least]) { const w = Math.max(...a.filter((_, k) => even[k])); even.forEach((e, k) => { if (e) a[k] = w; }); }
    if (rows.some((r) => r.some((c) => c.includes(STRUCT[0]))) || sum(least) > W) return null;
    const over = sum(full) - sum(least), share = over > 0 ? Math.min(1, (W - sum(least)) / over) : 1;
    return full.reduce((xs, w, k) => [...xs, xs[k] + least[k] + (w - least[k]) * share], [s.margin]);
  };
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const skipBlank = (i: number) => { while (lines[i] === '') i++; return i; };

  const GRID = new RegExp(`^${FORM[0]}[a-zA-Z]\\d`);
  const STEP = /^(?![•\-–]\s)[^:]*[=≈<>≤≥]/;
  const lines = expandMaps(text), steps = planSteps(lines);
  const LABEL_LINE = new RegExp(`^${EMPH[0]}[^${EMPH[1]}]*${EMPH[1]}:?$`);
  /** Further lines that stay with the first one of a paragraph: all of a short one (up to three lines), else the second. */
  const start = (i: number) => {
    if (/[\uF700-\uF7FF\u0006\u0019\u000E]/.test(lines[i])) return 0;
    const n = Math.ceil(roughW(lines[i].split(/\s+/).map(strip)) / (0.95 * (s.pageW - 2 * s.margin)));
    return n > 3 ? 1 : Math.max(0, n - 1);
  };
  /** Lines that must follow line i on the same page: what a heading stands over, and the first step of the calculation a text asks for. */
  const keep = (i: number): number => {
    const next = skipBlank(i + 1), own = steps[i]?.need ?? 0;
    if (own > 1) return own * s.lineH <= 0.25 * (s.pageH - 2 * s.margin) ? own - 1 : 3; // a short calculation is not torn apart; a long one begins here and goes on over the page
    if (!lines[i] || !lines[next] || !(lines[i].startsWith(HEAD) || LABEL_LINE.test(lines[i]) || (!parseStep(lines[i]) && parseStep(lines[next]) && next - i <= 2) || (strip(lines[i]).endsWith(':') && next - i <= 2))) return 0;
    return Math.min(2, next - i) + (keep(next) || (steps[next] ? 0 : start(next)));
  };
  let base: number | null = null; // where the calculation being written starts
  newLine(true);
  for (let i = 0, afterBlock = false; i < lines.length; i++) {
    const line = lines[i], kind = line.at(-1), body = (x: string) => x.slice(0, -1).trimEnd();
    if (afterBlock && !line) { afterBlock = false; continue; } // the frame already keeps its distance
    if (!line && steps[i - 1]?.tight && steps[i + 1]?.tight && !TASK.test(lines[i + 1])) continue; // every step a formula of its own: no empty line between them
    const gap = i > 0 && !afterBlock && !!lines[i - 1];
    if (!line && formDown && !lines[i + 1]?.startsWith(HEAD) && !(GRID.test(lines[i - 1] ?? '') && GRID.test(lines[i + 1] ?? ''))) lineDown--; // a matrix or system right under another: their brackets would run into each other
    const was = lineStart;
    if (i > 0) newLine();
    // the steps of a calculation stand under each other, only whole paragraphs wander
    if (i > 0 && !TASK.test(line) && STEP.test(line) && STEP.test(lines[i - 1])) { lineStart = lineX = was + gauss() * 0.1 * xh; marginWalk = lineStart - colL - 1; }
    if (keep(i) || (line.startsWith(HEAD) && i + 1 < lines.length)) roomFor(keep(i) || 1); // a heading never stays alone at the bottom of a page
    const graph = line ? decodePlot(lines[lines[i + 1] ? i + 1 : i + 2] ?? '') : null;
    if (graph !== null) roomFor((plotPlan(graph, 2)?.rows ?? 0) + 1); // "c) Graph" goes to the next page with its graph
    const drawn = line && !line.startsWith(RECHNEN[0]) ? lines[lines[i + 1] ? i + 1 : i + 2] ?? '' : '';
    if (drawn.startsWith(RECHNEN[0])) roomFor(sumPlan(drawn)!.rows + 1); // so does "a)" with its calculation
    const one = taskAt(i);
    closeBelow = !!lines[i + 1] && (line.startsWith(HEAD + HEAD) || LABEL_LINE.test(line));
    if (one) {
      base = null; // the next step is not one of a calculation above it
      const W = s.pageW - 2 * s.margin, at = skipBlank(one.end), next = taskAt(at), two = next && one.width + next.width <= W ? next : null;
      // the right one starts in the middle of the page, unless one of them needs more than half
      placeBlock([one.lines, two?.lines ?? []], gap, two ? Math.min(Math.max(0.5, one.width / W), 1 - two.width / W) : 1, false);
      i = (two ?? one).end - 1;
      if (lines[i + 1] && !taskAt(i + 1)) lineDown = Math.max(lineDown, 1); // a free line before whatever follows
      continue;
    }
    /** The following lines that end with k (an empty line between them does not end the block). */
    const take = (k: string) => {
      const out: string[] = [];
      for (; lines[i]?.endsWith(k) || (out.length && lines[i] === '' && lines[i + 1]?.endsWith(k)); i++) if (lines[i]) out.push(body(lines[i]));
      i--;
      return out;
    };
    afterBlock = kind === CARD[0] || kind === NOTE || kind === TABLE[1];
    if (kind === CARD[0]) { i++; placeBlock([[body(line)], take(CARD[1])], gap); }
    else if (kind === NOTE) placeBlock([take(NOTE)], gap);
    else if (kind === TABLE[1]) {
      const own: string[] = [];
      while (lines[i]?.endsWith(TABLE[1])) own.push(body(lines[i++])); // not take(): an empty line ends a table, the next one has its own columns
      i--;
      const cells = own.map((r) => r.split(TABLE[0]).map((c) => c.trim())), n = Math.max(...cells.map((r) => r.length));
      const rows = cells.map((r) => [...r, ...Array<string>(n - r.length).fill('')]);
      const even = rows[0].map((_, k) => k > 0 && rows.every((r) => strip(r[k]).replace(/\uF709[a-z]+\uF70A|\uF70B/g, '').length < 5 && !r[k].includes(FRAC[0])));
      let xs: number[] | null = null;
      for (const size of [0.92, 0.84, 0.76]) { cellSize = size; if ((xs = tableCols(rows, even))) break; } // a little smaller than the text, so tall letters clear the lines; too wide: smaller still, like squeezing it in by hand
      if (!xs) { // shortcut: a table wider than the page even so becomes lines "a – b"; turn the page (Querformat) or write smaller to get the lines drawn
        cellSize = 1;
        const dash = lib.has('–') ? ' – ' : ' - ';
        rows.forEach((r, k) => { if (k) newLine(); writeLine(k ? r.filter(Boolean).join(dash) : EMPH[0] + r.filter(Boolean).join(dash) + EMPH[1]); });
        continue;
      }
      let seg = null as { top: number; bot: number; on: Page } | null;
      const edges = xs, close = () => { if (seg) for (const x of edges) rule(x, seg.top, x, seg.bot, seg.on); seg = null; };
      const across = (at: number) => rule(edges[0], at, edges.at(-1)!, at);
      roomFor(2); // the header never stands alone at the bottom of a page
      rows.forEach((r, k) => {
        if (k) newLine();
        const b = placeBlock(r.map((c) => (c ? [c] : [])), k === 0 && gap, edges, false, 0, even);
        if (!b || seg?.on !== page!) close();
        if (!b) return;
        if (!seg) across(b.top + (k ? 0 : -0.1 * s.lineH));
        across(b.bot);
        if (!k) across(b.bot - 0.28 * xh); // the header: a double line, on its side: the row below needs its room
        seg = { top: seg?.top ?? b.top, bot: b.bot, on: page! };
      });
      close();
      cellSize = 1;
      lineDown = 1;
    }
    else if (kind === CORNELL[0] || kind === CORNELL[1]) {
      // Cornell notes: rows of cue | notes, one pen line between the columns on every page, the summary below a line across
      let seg = null as { x: number; top: number; bot: number; on: Page } | null;
      const close = () => { if (seg) rule(seg.x, seg.top, seg.x, seg.bot, seg.on); seg = null; };
      for (let first = true; ; first = false) {
        const cue = lines[i].endsWith(CORNELL[0]) ? [body(lines[i++])] : [];
        const b = placeBlock([cue, take(CORNELL[1])], first && gap, 0.3, false);
        if (!b || seg?.on !== page!) close();
        if (b) seg = { x: b.x, top: seg?.top ?? b.top, bot: b.bot, on: page! };
        if (!lines[i + 1]?.endsWith(CORNELL[0]) && !lines[i + 1]?.endsWith(CORNELL[1])) break;
        i++; newLine();
      }
      if (lines[i + 1]?.endsWith(CORNELL[2])) {
        i++; newLine(); newLine();
        const b = placeBlock([take(CORNELL[2])], false, 1, false);
        if (b) { rule(s.margin, b.top, s.pageW - s.margin, b.top); if (seg?.on === page!) seg.bot = b.top; }
      }
      close();
    }
    else if (steps[i]) {
      if (base === null || (!steps[i - 1] && !(steps[i - 2] && !lines[i - 1]))) base = lineStart;
      lineStart = lineX = base;
      writeLine(line, { ...steps[i]!, base });
    }
    else { if (line && !keep(i) && start(i)) roomFor(start(i)); writeLine(kind === CARD[1] || kind === CORNELL[2] ? body(line) : line); } // an answer that lost its question is just text
  }
  closeUnderline(); closeMark(); closeRing(); accentLine();
  for (const p of pages) p.pen = penW;
  return { pages, missing: missingSet };
}
