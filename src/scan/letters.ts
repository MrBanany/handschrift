import { components } from '../segmentation/analyze';
import { roughWidth, type Word } from './page';

// A letter as a small picture of fixed size: SX columns across its own width, SY rows from TOP x-heights above the middle of the small letters to
// BOTTOM below. Unit length, so the product of two of them says how alike they are (1 = same).
const SX = 14, SY = 26, TOP = 2.1, BOTTOM = 1.7;
export type Shape = Float32Array;
/** What a letter can look like, from other handwritings and from the writer's own samples. */
export type Shapes = Map<string, Shape[]>;

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const dot = (a: Shape, b: Shape) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = (v: Shape) => { const z = Math.sqrt(dot(v, v)) || 1; for (let i = 0; i < v.length; i++) v[i] /= z; return v; };

/** A word with its ink summed up along each row, so the picture of any slice is made at once. Columns follow the lean of the writing. */
export interface Strip { word: Word; n: number; left: number; col: Float64Array; sum: Float64Array[]; cand: number[]; cut: number[]; shapes: Map<number, Shape>; dy: number; pen: number; owner?: Uint8Array; labels?: Int32Array; whole?: boolean[] }

const upright = (w: Word, x: number, y: number) => x + w.shear * (y - w.mid - w.slope * x);

function rowsOf(s: Strip) {
  const { word: w, n, left } = s;
  s.sum = Array.from({ length: SY }, () => new Float64Array(n + 1));
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    const a = w.alpha[y * w.w + x];
    if (!a) continue;
    const r = Math.floor((((y - w.mid - w.slope * x) / w.xh - s.dy + TOP) / (TOP + BOTTOM)) * SY);
    if (r >= 0 && r < SY) s.sum[r][Math.min(n, Math.max(1, Math.round(upright(w, x, y)) - left + 1))] += a / 255;
  }
  for (const row of s.sum) for (let i = 1; i <= n; i++) row[i] += row[i - 1];
  s.shapes.clear();
}

function strip(word: Word): Strip {
  let a = Infinity, b = -Infinity, ink = 0, edge = 0;
  const { w, h, alpha } = word, on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x] >= 128;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) {
    const u = upright(word, x, y);
    a = Math.min(a, u); b = Math.max(b, u); ink++;
    if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) edge++;
  }
  if (!ink) { a = 0; b = 1; }
  const left = Math.floor(a), n = Math.max(2, Math.ceil(b) - left + 2), col = new Float64Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x]) col[Math.min(n - 1, Math.max(0, Math.round(upright(word, x, y)) - left))] += alpha[y * w + x] / 255;
  const even = col.map((_, i) => { let s = 0, k = 0; for (let d = -2; d <= 2; d++) if (col[i + d] !== undefined) { s += col[i + d]; k++; } return s / k; });
  // where a cut may go: the thinnest places, and between two far apart ones a regular grid
  const R = Math.max(2, Math.round(0.06 * word.xh)), step = 0.3 * word.xh, cand = [0];
  for (let i = 2; i < n - 2; i++) {
    let low = true;
    for (let d = -R; d <= R && low; d++) low = !(even[i + d] < even[i]);
    if (low && i - cand.at(-1)! >= R) cand.push(i);
  }
  for (let i = step; i < n - 3; i += step) if (cand.every((c) => Math.abs(c - i) > step / 2)) cand.push(Math.round(i));
  cand.push(n);
  const s: Strip = { word, n, left, col: even, sum: [], cand: cand.sort((p, q) => p - q), cut: [], shapes: new Map(), dy: 0, pen: Math.max(1, edge ? (2 * ink) / edge : 1) };
  rowsOf(s);
  return s;
}

function shapeAt(s: Strip, a: number, b: number): Shape {
  const key = a * 8192 + b;
  let v = s.shapes.get(key);
  if (v) return v;
  v = new Float32Array(SX * SY);
  for (let x = 0; x < SX; x++) {
    const p = Math.min(s.n - 1, Math.floor(a + ((b - a) * x) / SX)), q = Math.min(s.n, Math.max(p + 1, Math.round(a + ((b - a) * (x + 1)) / SX)));
    for (let y = 0; y < SY; y++) v[y * SX + x] = (s.sum[y][q] - s.sum[y][p]) / (q - p);
  }
  s.shapes.set(key, soften(v));
  return v;
}
/** A little blur across neighbouring cells: a stroke one cell off still counts as alike. */
function soften(v: Shape): Shape {
  const t = Float32Array.from(v);
  for (let y = 0; y < SY; y++) for (let x = 0; x < SX; x++) v[y * SX + x] = 2 * t[y * SX + x] + (x ? t[y * SX + x - 1] : 0) + (x < SX - 1 ? t[y * SX + x + 1] : 0) + (y ? t[(y - 1) * SX + x] : 0) + (y < SY - 1 ? t[(y + 1) * SX + x] : 0);
  return unit(v);
}

/** The shape of a single letter that stands alone (a font's letter or a saved sample). `xh`: height of its small letters in px. */
export function shapeOf(g: { alpha: Uint8Array; w: number; h: number; baseline: number }, xh: number, shear: number): Shape {
  const s = strip({ text: [], page: 0, line: 0, nr: 0, x: 0, y: 0, w: g.w, h: g.h, alpha: g.alpha, mid: g.baseline - xh / 2, slope: 0, xh, shear });
  return shapeAt(s, 0, s.n - 1);
}

const alike = (v: Shape, known: Shape[] | undefined) => (known?.length ? known.reduce((m, k) => Math.max(m, dot(v, k)), 0) : null);

const SMALL = [...'abcdefghklmnopqrstuvwxyz'];
/** How much the ink looks like the small letters it is not supposed to be, on average. */
function rival(v: Shape, c: string, prior: Shapes): number {
  let s = 0, n = 0;
  for (const k of SMALL) if (k !== c) { const a = alike(v, prior.get(k)); if (a !== null) { s += a; n++; } }
  return n ? s / n : 0;
}

/** Cuts one word into its letters: the cheapest way through thin places, usual widths and known shapes. */
function cutWord(s: Strip, wide: Map<string, number>, own: Map<string, Shape>, prior: Shapes, trust: number) {
  const { word: { text, xh }, cand: C, n } = s, L = text.length, N = C.length;
  const w = text.map((c) => (wide.get(c) ?? roughWidth(c)) * xh), total = w.reduce((a, b) => a + b, 0), f = Math.max(0.6, Math.min(1.6, n / total));
  const D = Array.from({ length: L + 1 }, () => new Float64Array(N).fill(1e9)), from = D.map(() => new Int32Array(N)), seen = new Map<string, number>();
  D[0][0] = 0;
  for (let i = 1, pos = 0; i <= L; i++) {
    const c = text[i - 1], e = 0.5 * w[i - 1] + 0.5 * f * w[i - 1], T = own.get(c), P = prior.get(c);
    pos += f * w[i - 1];
    for (let j = i; j < N; j++) {
      if ((i === L) !== (j === N - 1) || (i < L && Math.abs(C[j] - pos) > 0.25 * n + 1.5 * xh)) continue;
      const through = j < N - 1 ? (1.6 * s.col[C[j]]) / s.pen : 0;
      for (let q = j - 1; q >= i - 1; q--) {
        const d = C[j] - C[q];
        if (d > 2.2 * e + 0.5 * xh) break;
        if (D[i - 1][q] >= 1e9) continue;
        const id = `${c}${q},${j}`;
        let shape = seen.get(id);
        if (shape === undefined) {
          const v = shapeAt(s, C[q], C[j]);
          shape = (T ? 14 * (1 - dot(v, T)) : 0) + (P ? trust * (1 - alike(v, P)!) : 0);
          seen.set(id, shape);
        }
        const cost = D[i - 1][q] + ((d - e) / (0.22 * e + 0.14 * xh)) ** 2 + through + shape;
        if (cost < D[i][j]) { D[i][j] = cost; from[i][j] = q; }
      }
    }
  }
  s.cut = [];
  if (D[L][N - 1] >= 1e9) return;
  for (let i = L, j = N - 1; i > 0; i--) { s.cut[i] = C[j]; j = from[i][j]; }
  s.cut[0] = 0;
}

/** What the writer's letters look like on average, and how wide they are, from the cuts so far. */
function learn(strips: Strip[], wide: Map<string, number>, own: Map<string, Shape>, prior: Shapes) {
  const by = new Map<string, { v: Shape; d: number }[]>();
  for (const s of strips) if (s.cut.length) s.word.text.forEach((c, i) => { if (!by.has(c)) by.set(c, []); by.get(c)!.push({ v: shapeAt(s, s.cut[i], s.cut[i + 1]), d: (s.cut[i + 1] - s.cut[i]) / s.word.xh }); });
  own.clear();
  for (const [c, all] of by) {
    wide.set(c, (median(all.map((x) => x.d)) * all.length + roughWidth(c) * 1.5) / (all.length + 1.5));
    if (all.length < 3) continue;
    // start from the one most like the others (and like known shapes), average the better part: misread words stay out
    const some = all.slice(0, 40), score = some.map((a) => some.reduce((n, b) => n + dot(a.v, b.v), 0) / some.length + (alike(a.v, prior.get(c)) ?? 0) * 0.5), mid = some[score.indexOf(Math.max(...score))].v;
    const near = [...all].sort((a, b) => dot(b.v, mid) - dot(a.v, mid)).slice(0, Math.max(2, Math.ceil(all.length * 0.6))), t = new Float32Array(SX * SY);
    for (const { v } of near) for (let i = 0; i < t.length; i++) t[i] += v[i];
    own.set(c, unit(t));
  }
}

/** One letter in its word; conf: how sure it is that this ink is this letter (about 0..1). edge: how much more it looks like this letter than like others. lead: the same, only against the writer's own letters and the closest of them (below 0: it looks more like another one). */
export interface Piece { key: string; conf: number; edge?: number | null; lead?: number | null; word: Word; from: number; to: number }
export interface Cuts { strips: Strip[]; letters: Piece[] }

const TWINS = ['0Oo', '1Il|!ij', '.·•', ",'", '5Ss', '2Zz', 'nh', 'uü', 'aä', 'oö', 'AÄ', 'OÖ', 'UÜ', 'vu'];
/** Look the same once their size is gone: c and C, 0 and O. */
const twins = (a: string, b: string) => a.toLowerCase() === b.toLowerCase() || TWINS.some((g) => g.includes(a) && g.includes(b));

/** Cuts all words into letters. The words teach each other: every round knows the writer's own shapes better. */
export function cutLetters(words: Word[], prior: Shapes): Cuts {
  const strips = words.filter((w) => w.text.length <= 40).map(strip), wide = new Map<string, number>(), own = new Map<string, Shape>();
  for (let round = 0; round < 5; round++) {
    for (const s of strips) {
      if (round === 2 && s.cut.length) { // the middle of the line is only a good guess: shift each word up or down to where its letters fit best
        let best = -1, at = s.dy;
        for (const dy of [-0.3, -0.15, 0, 0.15, 0.3]) {
          s.dy = dy; rowsOf(s);
          const fit = s.word.text.reduce((n, c, i) => { const v = shapeAt(s, s.cut[i], s.cut[i + 1]), T = own.get(c); return n + (T ? dot(v, T) : alike(v, prior.get(c)) ?? 0); }, dy ? 0 : 0.02 * s.word.text.length);
          if (fit > best) { best = fit; at = dy; }
        }
        s.dy = at; rowsOf(s);
      }
      cutWord(s, wide, own, prior, round < 2 ? 14 : 7);
    }
    learn(strips, wide, own, prior);
  }
  const letters: Piece[] = [];
  for (const s of strips) if (s.cut.length) s.word.text.forEach((c, i) => {
    const v = shapeAt(s, s.cut[i], s.cut[i + 1]), T = own.get(c), p = alike(v, prior.get(c)), t = T ? dot(v, T) : null;
    const like = t !== null && p !== null ? 0.65 * t + 0.35 * p : t ?? p ?? 0;
    const through = (i ? s.col[s.cut[i]] : 0) + (i < s.word.text.length - 1 ? s.col[s.cut[i + 1]] : 0);
    const rest = t === null ? null : Math.max(0, ...[...own].map(([k, o]) => (twins(k, c) ? 0 : dot(v, o))));
    letters.push({ key: c, lead: rest === null ? null : t! - rest, edge: p === null || !SMALL.includes(c) ? null : p - rival(v, c, prior), conf: like - (0.06 * Math.min(3, through / s.pen)), word: s.word, from: i, to: i + 1 });
  });
  return { strips, letters };
}

const NOBODY = 254; // letter number for ink that belongs to no letter
/**
 * Does the text belong to this page at all? Any text can be laid over any ink, and the cuts even look for what fits best. But with the right text
 * the letters look clearly more like themselves than like others. Measured on 20 handwritings: right text 0.118 and up, wrong text
 * 0.087 and below; cut from pen strokes 0.113 and 0.083, but for one hand with a very strong slant (0.08).
 */
export const FITS = 0.1;
export function fitOf(letters: Piece[]): number | null {
  const e = letters.map((l) => l.edge).filter((x): x is number => x != null);
  return e.length < 20 ? null : median(e);
}

const DOTTED = /[ijäöüÄÖÜ]/, MARK = /[.,:;!?'"-]/;
/** For every pixel of the word the number of its letter + 1. A blob that lies (almost) completely in one letter goes there as a whole, others are cut through. */
function ownersOf(s: Strip): Uint8Array {
  if (s.owner) return s.owner;
  const { word: w, cut, left } = s, L = w.text.length, N = w.w * w.h;
  const slice = new Uint8Array(N), { labels, comps } = components(w.alpha.map((v) => (v >= 128 ? 1 : 0)), w.w, w.h), part = comps.map(() => new Uint32Array(L));
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    const p = y * w.w + x, u = Math.round(upright(w, x, y)) - left;
    let i = 0;
    while (i < L - 1 && u >= cut[i + 1]) i++;
    slice[p] = i;
    if (labels[p] >= 0) part[labels[p]][i]++;
  }
  const home = comps.map((c, i) => {
    const x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2;
    // dots drift to the right when writing fast: they go to the nearest letter that has dots, not to the one below them
    const level = (y - w.mid - w.slope * x) / w.xh, colon = /[:;]/.test(w.text[part[i].indexOf(Math.max(...part[i]))]) && level > -0.85;
    if (Math.max(c.x1 - c.x0, c.y1 - c.y0) < 0.5 * w.xh && level < -0.6 && !colon) {
      const u = upright(w, x, y) - left, d = (k: number) => Math.abs((cut[k] + cut[k + 1]) / 2 - u), k = w.text.map((t, j) => (DOTTED.test(t) ? j : -1)).filter((j) => j >= 0 && d(j) < 2 * w.xh);
      if (k.length) return k.reduce((a, b) => (d(b) < d(a) ? b : a));
      if (c.size < 0.12 * w.xh * w.xh && /[acemnorsuvwxz]/.test(w.text[part[i].indexOf(Math.max(...part[i]))])) return NOBODY; // a dot above a letter that has none
    }
    // both dots of a colon, even when the writing leans and they stand above the end of the last letter
    if (Math.max(c.x1 - c.x0, c.y1 - c.y0) < 0.4 * w.xh && level > -0.85 && level < 0.8) {
      const k = w.text.findIndex((t, j) => /[:;]/.test(t) && upright(w, x, y) - left > cut[j] - 0.5 * w.xh && x > w.w - 0.9 * w.xh - (w.w * (L - 1 - j)) / L);
      if (k >= 0) return k;
    }
    const m = Math.max(...part[i]);
    return m > 0.85 * c.size ? part[i].indexOf(m) : -1;
  });
  // nobody runs on from a letter into a full stop: what hangs on a letter is the end of its stroke
  const held = w.text.map((t, i) => { for (let d = 0; MARK.test(t) && d < L; d++) for (const j of [i - d, i + d]) if (j >= 0 && j < L && !MARK.test(w.text[j])) return j; return i; });
  // Joined letters are only parted where one stroke runs into the next letter. A loop or bar that reaches over the cut line stays whole:
  // ink that hangs on the neighbour and not on the letter in whose slice it lies goes to the neighbour.
  const cell = new Uint8Array(N).fill(255), at = new Int32Array(N).fill(-1), regions: { i: number; n: number }[] = [], touch = new Map<number, Map<number, number>>();
  for (let p = 0; p < N; p++) if (labels[p] >= 0 && home[labels[p]] !== NOBODY) cell[p] = home[labels[p]] >= 0 ? home[labels[p]] : held[slice[p]];
  for (let i = 0; i < L; i++) {
    const r = components(cell.map((c) => (c === i ? 1 : 0)), w.w, w.h), first = regions.length;
    r.comps.forEach((c) => regions.push({ i, n: c.size }));
    for (let p = 0; p < N; p++) if (r.labels[p] >= 0) at[p] = first + r.labels[p];
  }
  const meet = (p: number, q: number) => {
    const a = at[p], b = at[q];
    if (a < 0 || b < 0 || a === b) return;
    for (const [f, t] of [[a, b], [b, a]]) { const m = touch.get(f) ?? new Map<number, number>(); m.set(t, (m.get(t) ?? 0) + 1); touch.set(f, m); }
  };
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) { const p = y * w.w + x; if (x + 1 < w.w) meet(p, p + 1); if (y + 1 < w.h) meet(p, p + w.w); }
  const core = Array.from({ length: L }, (_, i) => regions.reduce((m, r, id) => (r.i === i && (m < 0 || r.n > regions[m].n) ? id : m), -1)), goes = regions.map((r) => r.i);
  const loose = regions.map((_, id) => id).filter((id) => core[regions[id].i] !== id && regions[id].n < 0.45 * regions[core[regions[id].i]].n && touch.has(id));
  for (let round = 0; round < 2; round++) for (const id of loose) {
    const [to] = [...touch.get(id)!].filter(([t]) => !loose.includes(t) || goes[t] !== regions[t].i).sort((a, b) => b[1] - a[1]);
    if (to) goes[id] = goes[to[0]];
  }
  const own = new Uint8Array(N);
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    const p = y * w.w + x;
    if (!w.alpha[p]) continue;
    let q = at[p] >= 0 ? p : -1;
    for (let dy = -1; dy <= 1 && q < 0; dy++) for (let dx = -1; dx <= 1 && q < 0; dx++) { // the soft edge belongs to the blob it touches
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w.w && ny < w.h && at[ny * w.w + nx] >= 0) q = ny * w.w + nx;
    }
    if (q >= 0) own[p] = 1 + goes[at[q]];
  }
  s.labels = labels; s.whole = home.map((h) => h >= 0);
  return s.owner = own;
}

/** Where two joined letters meet. `ink`: how much ink the cut went through (1 = one clean stroke). null = not joined. */
export type Joint = { x: number; y: number; dx: number; dy: number; ink: number } | null;

/** Where the pen ran on from letter i-1 into letter i: place and direction in the picture of the word, and how much ink the cut went through (1 = one clean stroke). null = the writer lifted the pen. */
export function jointOf(s: Strip, i: number): Joint {
  const own = ownersOf(s), { word: w } = s, spots: { x: number; y: number; n: number }[] = [], R = 0.3 * w.xh;
  if (i <= 0 || i >= w.text.length) return null;
  const ink = (p: number) => w.alpha[p] >= 128;
  const add = (x: number, y: number) => {
    const near = spots.find((q) => Math.abs(q.x / q.n - x) + Math.abs(q.y / q.n - y) < 1.5 * s.pen + 2);
    if (near) { near.x += x; near.y += y; near.n++; } else spots.push({ x, y, n: 1 });
  };
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) {
    const p = y * w.w + x;
    if (!ink(p) || (own[p] !== i && own[p] !== i + 1)) continue;
    for (const [dx, dy] of [[1, 0], [0, 1]]) if (x + dx < w.w && y + dy < w.h) { const q = p + dx + dy * w.w; if (ink(q) && own[q] + own[p] === 2 * i + 1) add(x + dx / 2, y + dy / 2); }
  }
  // letters can touch in several places (bars, loops): the pen went through the one between baseline and top of the small letters
  const level = (q: { x: number; y: number; n: number }) => (q.y / q.n - w.mid - w.slope * (q.x / q.n)) / w.xh;
  const on = spots.filter((q) => Math.abs(level(q)) < 0.85).sort((a, b) => b.n - a.n)[0];
  if (!on) return null;
  const x = on.x / on.n, y = on.y / on.n, side = [[0, 0, 0], [0, 0, 0]];
  for (let v = Math.max(0, Math.floor(y - R)); v <= Math.min(w.h - 1, y + R); v++) for (let u = Math.max(0, Math.floor(x - R)); u <= Math.min(w.w - 1, x + R); u++) {
    const p = v * w.w + u;
    if (!ink(p) || Math.hypot(u - x, v - y) > R || (own[p] !== i && own[p] !== i + 1)) continue;
    const t = side[own[p] - i]; t[0] += u; t[1] += v; t[2]++;
  }
  const [l, r] = side.map(([a, b, n]) => (n ? [a / n, b / n] : [x, y])), dx = Math.max(0.2 * R, r[0] - l[0]), dy = r[1] - l[1], d = Math.hypot(dx, dy) || 1;
  return { x, y, dx: dx / d, dy: dy / d, ink: spots.reduce((t, q) => t + q.n, 0) / s.pen };
}

/** The ink of letters from..to-1 of a word. */
export function maskOf(s: Strip, from: number, to: number): Uint8Array {
  const own = ownersOf(s), { word: w } = s, out = w.alpha.map((a, p) => (own[p] > from && own[p] <= to ? a : 0));
  // a cut can leave a sliver of the neighbour's stroke hanging at the edge
  const { labels, comps } = components(out.map((v) => (v >= 128 ? 1 : 0)), w.w, w.h), main = comps.reduce((m, c) => Math.max(m, c.size), 0), drop = new Set<number>();
  comps.forEach((c, i) => { if (c.size <= 0.12 * main && !s.whole![s.labels![labels.indexOf(i)]]) drop.add(i); });
  if (drop.size) for (let q = 0; q < out.length; q++) if (drop.has(labels[q])) out[q] = 0;
  return out;
}
