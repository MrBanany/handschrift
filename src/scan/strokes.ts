// Letters along the pen: the strokes of a word are one path in the order of writing, and every letter is a piece of it. Nothing is guessed from
// pixels, so crossing tails, loops and bars of two letters never mix.
import { centerlines } from '../export/goodnotes';
import type { PenStroke } from '../import/ink';
import type { Joint, Piece } from './letters';
import { roughWidth, type Word } from './page';

// A piece of writing as a picture of directions: SX × SY places, each with how much ink runs in which of DIR directions. Unit length, so the
// product of two says how alike they are (1 = same). Far more telling than ink alone: an e and a c, an n and a u differ in direction.
const SX = 7, SY = 13, DIR = 4, N = SX * SY * DIR, TOP = 1.9, BOTTOM = 1.6, STEP = 0.1;
export type Shape = Float32Array;
export type Shapes = Map<string, Shape[]>;

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const dot = (a: Shape, b: Shape) => { let s = 0; for (let i = 0; i < N; i++) s += a[i] * b[i]; return s; };

/** The path of a word, a point every STEP x-heights, upright (the lean taken out), in x-heights, y from the middle of the small letters (down is positive). `at`: where on its stroke. */
interface Path { x: Float32Array; y: Float32Array; c: Float32Array; s: Float32Array; stroke: Int32Array; at: Float32Array; n: number; from: number[]; k: Float32Array }
interface Cand { p: number; inside: boolean; cost: number; x: number }
/**
 * A word as one path. Its strokes stand along the line in the order of writing (`ink`), those added when the pen had already gone on (dots, bars)
 * come after them, from path point `main` on. cand: places where a letter may end, cut: the chosen ones, home: the letter of every path point.
 */
export interface Trail { word: Word; ink: PenStroke[]; path: Path; main: number; cand: Cand[]; cut: number[]; home: Int32Array; dy: number; pen: number; seen: Map<number, { v: Shape; a: number; b: number }>; like: Map<number, number>[] }

const AX = Array.from({ length: DIR }, (_, d) => [Math.cos((2 * Math.PI * d) / DIR), Math.sin((2 * Math.PI * d) / DIR)]);
function pathOf(strokes: PenStroke[], mid: number, slope: number, xh: number, shear: number): Path {
  const X: number[] = [], Y: number[] = [], C: number[] = [], S: number[] = [], T: number[] = [], A: number[] = [];
  strokes.forEach(({ pts }, id) => {
    const q = pts.map(([x, y]) => { const v = y - mid - slope * x; return [(x + shear * v) / xh, v / xh]; });
    let rest = 0, done = 0, total = 0;
    for (let i = 1; i < q.length; i++) total += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
    const step = total > STEP ? total / Math.round(total / STEP) : total || 1, add = (x: number, y: number, a: number, at: number) => { X.push(x); Y.push(y); C.push(Math.cos(2 * a)); S.push(Math.sin(2 * a)); T.push(id); A.push(at); };
    const first = X.length;
    add(q[0][0], q[0][1], q.length > 1 ? Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]) : 0, 0);
    rest = step;
    for (let i = 1; i < q.length; i++) {
      const dx = q[i][0] - q[i - 1][0], dy = q[i][1] - q[i - 1][1], l = Math.hypot(dx, dy);
      if (!l) { done++; continue; }
      let t = rest;
      for (; t <= l + 1e-6; t += step) add(q[i - 1][0] + (dx * t) / l, q[i - 1][1] + (dy * t) / l, Math.atan2(dy, dx), i - 1 + t / l);
      rest = t - l; done++;
    }
    // directions over a few points: the little wobbles of a hand don't matter
    for (let i = first; i < X.length; i++) { const a = Math.max(first, i - 1), b = Math.min(X.length - 1, i + 1), d = 2 * Math.atan2(Y[b] - Y[a], X[b] - X[a]); if (b > a) { C[i] = Math.cos(d); S[i] = Math.sin(d); } }
  });
  const from = strokes.map((_, id) => T.indexOf(id)), k = new Float32Array(X.length * DIR);
  for (let i = 0; i < X.length; i++) for (let d = 0; d < DIR; d++) k[i * DIR + d] = Math.max(0, C[i] * AX[d][0] + S[i] * AX[d][1]); // 1 = this direction, 0 = 45° off
  return { k, x: Float32Array.from(X), y: Float32Array.from(Y), c: Float32Array.from(C), s: Float32Array.from(S), stroke: Int32Array.from(T), at: Float32Array.from(A), n: X.length, from: [...from, X.length] };
}

/** Draws path points into a shape that reaches from x = a to b. */
function splat(v: Shape, P: Path, from: number, to: number, a: number, b: number, dy: number) {
  const w = Math.max(b - a, 0.45), left = (a + b - w) / 2;
  const kx = (SX - 1) / w, ky = (SY - 1) / (TOP + BOTTOM), { x: X, y: Y, k: K } = P;
  for (let i = from; i < to; i++) {
    const gx = (X[i] - left) * kx, gy = (Y[i] - dy + TOP) * ky, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    for (let m = 0; m < 4; m++) {
      const x = x0 + (m & 1), y = y0 + (m >> 1);
      if (x < 0 || y < 0 || x >= SX || y >= SY) continue;
      const q = (y * SX + x) * DIR, z = (m & 1 ? fx : 1 - fx) * (m >> 1 ? fy : 1 - fy);
      for (let d = 0; d < DIR; d++) v[q + d] += K[i * DIR + d] * z;
    }
  }
}
function finish(v: Shape): Shape {
  const t = new Float32Array(N), R = SX * DIR;
  let z = 0;
  for (let y = 0, i = 0; y < SY; y++) for (let x = 0; x < SX; x++) for (let d = 0; d < DIR; d++, i++) { // a little blur: a stroke one place off still counts as alike
    const s = 2 * v[i] + (x ? v[i - DIR] : 0) + (x < SX - 1 ? v[i + DIR] : 0) + (y ? v[i - R] : 0) + (y < SY - 1 ? v[i + R] : 0);
    t[i] = Math.sqrt(s); z += s; // root: a heavy spot does not drown the rest
  }
  z = Math.sqrt(z) || 1;
  for (let i = 0; i < N; i++) t[i] /= z;
  return t;
}

/** The shape of a single letter that stands alone (a font's letter or a saved sample). `xh`: height of its small letters in px. */
export function shapeOfGlyph(g: { alpha: Uint8Array; w: number; h: number; baseline: number }, xh: number, shear: number): Shape | null {
  const lines = centerlines(g.alpha, g.w, g.h, true).filter((l) => l.pts.length);
  if (!lines.length) return null;
  const P = pathOf(lines, g.baseline - xh / 2, 0, xh, shear), v = new Float32Array(N);
  splat(v, P, 0, P.n, Math.min(...P.x), Math.max(...P.x), 0);
  return finish(v);
}

function trail(word: Word): Trail {
  const raw = word.ink!, { mid, slope, xh, shear } = word;
  const box = raw.map(({ pts }) => {
    let x0 = Infinity, x1 = -Infinity, long = 0;
    pts.forEach(([x, y], i) => { const u = (x + shear * (y - mid - slope * x)) / xh; x0 = Math.min(x0, u); x1 = Math.max(x1, u); if (i) long += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]) / xh; });
    return { x0, x1, long };
  });
  // Dots and bars written later, when the pen had already gone on: short strokes over ink left of where the writing has got to.
  const main: number[] = [], late: number[] = [];
  let reach = -Infinity;
  raw.forEach((_, id) => {
    const b = box[id], c = (b.x0 + b.x1) / 2;
    if (b.long < 2.6 && b.x1 - b.x0 < 1.5 && c < reach - 0.35 && main.some((m) => box[m].x0 < c + 0.3 && box[m].x1 > c - 0.3)) late.push(id);
    else { main.push(id); reach = Math.max(reach, b.x1); }
  });
  // somebody went back to an earlier letter: what was written out of order is put in its place along the line
  const x = (id: number) => (box[id].long < 4 ? (box[id].x0 + box[id].x1) / 2 : box[id].x0);
  for (let i = 1; i < main.length; i++) for (let j = i; j > 0 && x(main[j]) < box[main[j - 1]].x0 - 0.3; j--) [main[j - 1], main[j]] = [main[j], main[j - 1]];
  const ink = [...main, ...late].map((id) => raw[id]), path = pathOf(ink, mid, slope, xh, shear), end = path.from[main.length];
  const t: Trail = { word, ink, path, main: end, cand: [], cut: [], home: new Int32Array(path.n).fill(-1), dy: 0, pen: median(raw.map((q) => q.w)), seen: new Map(), like: word.text.map(() => new Map()) };
  // A letter may end where the pen was lifted, and on the way to the right between two letters: best half way up the connecting stroke, so that
  // all letters end alike and fit onto each other. Crossing ink makes a place less likely.
  for (let i = 0; i < main.length; i++) {
    t.cand.push({ p: path.from[i], inside: false, cost: 0, x: path.x[path.from[i]] });
    let last = path.from[i];
    for (let p = path.from[i] + 2; p < path.from[i + 1] - 2; p++) {
      const dx = path.x[p + 1] - path.x[p - 1], dy = path.y[p + 1] - path.y[p - 1], along = dx / (Math.hypot(dx, dy) || 1);
      if (along < 0.15 || path.y[p] < -1 || path.y[p] > 0.9 || p - last < 2) continue;
      let cross = 0;
      for (let q = 1; q < end; q++) if (path.stroke[q] === path.stroke[q - 1] && (path.x[q - 1] - path.x[p]) * (path.x[q] - path.x[p]) <= 0 && Math.abs(q - p) > 2) cross++;
      t.cand.push({ p, inside: true, cost: 3.5 * Math.abs(path.y[p]) + 0.35 * Math.min(4, cross) + 0.5 * (1 - along), x: path.x[p] });
      last = p;
    }
  }
  t.cand.push({ p: end, inside: false, cost: 0, x: Math.max(...path.x.subarray(0, end)) });
  return t;
}

/** The shape of the path from a to b, with the dots and bars that stand over it. */
function shapeAt(t: Trail, from: number, to: number) {
  const key = from * 65536 + to, { path: P } = t;
  let s = t.seen.get(key);
  if (s) return s;
  let a = Infinity, b = -Infinity;
  for (let i = from; i < to; i++) { a = Math.min(a, P.x[i]); b = Math.max(b, P.x[i]); }
  const v = new Float32Array(N), late: [number, number][] = [];
  for (let k = 0; k < t.ink.length; k++) if (P.from[k] >= t.main) {
    let c = 0;
    for (let i = P.from[k]; i < P.from[k + 1]; i++) c += P.x[i] / (P.from[k + 1] - P.from[k]);
    if (c > a - 0.25 && c < b + 0.3) late.push([P.from[k], P.from[k + 1]]);
  }
  splat(v, P, from, to, a, b, t.dy);
  for (const [p, q] of late) splat(v, P, p, q, a, b, t.dy);
  t.seen.set(key, (s = { v: finish(v), a, b }));
  return s;
}

const best = (v: Shape, known: Shape[] | undefined) => (known?.length ? known.reduce((m, k) => Math.max(m, dot(v, k)), 0) : null);
interface Known { own: Map<string, Shape>; wide: Map<string, number>; long: Map<string, number>; prior: Shapes }
/** Cuts one word into its letters: the cheapest way along the path through likely ends, usual widths and known shapes. */
function cutTrail(t: Trail, k: Known, trust: number) {
  const { cand: C, word: { text } } = t, L = text.length, M = C.length, X = t.path.x, x0 = Math.min(...t.path.x.subarray(0, t.main)), total = C[M - 1].x - x0;
  const w = text.map((c) => k.wide.get(c) ?? roughWidth(c)), f = Math.max(0.6, Math.min(1.7, total / w.reduce((a, b) => a + b, 0)));
  const D = Array.from({ length: L + 1 }, () => new Float64Array(M).fill(1e9)), from = D.map(() => new Int32Array(M));
  D[0][0] = 0;
  for (let i = 1, pos = x0; i <= L; i++) {
    const c = text[i - 1], e = 0.5 * w[i - 1] * (1 + f), T = k.own.get(c), long = k.long.get(c);
    pos += f * w[i - 1];
    const P = k.prior.get(c), like = t.like[i - 1], good = D[i - 1].reduce((m, v) => Math.min(m, v), 1e9) + 16; // far behind the best way: not worth a look
    for (let j = i; j < M; j++) {
      if ((i === L) !== (j === M - 1) || (i < L && Math.abs(C[j].x - pos) > 0.25 * total + 1.5)) continue;
      let a = Infinity, b = -Infinity;
      for (let q = j - 1, p = C[j].p; q >= i - 1; q--) {
        const len = (C[j].p - C[q].p) * STEP;
        if (len > Math.max(5, 2.4 * (long ?? 5))) break;
        while (p > C[q].p) { p--; a = Math.min(a, X[p]); b = Math.max(b, X[p]); }
        const d = b - a;
        if (D[i - 1][q] > good || d > 2.2 * e + 0.6) continue;
        let cost = D[i - 1][q] + ((d - e) / (0.25 * e + 0.2)) ** 2 + (long ? 0.5 * ((len - long) / (0.25 * long + 0.3)) ** 2 : 0) + C[j].cost;
        if (cost >= D[i][j]) continue;
        if (T) cost += 14 * (1 - dot(shapeAt(t, C[q].p, C[j].p).v, T));
        if (P && cost < D[i][j]) { const id = q * M + j; let v = like.get(id); if (v === undefined) like.set(id, (v = best(shapeAt(t, C[q].p, C[j].p).v, P)!)); cost += trust * (1 - v); }
        if (cost < D[i][j]) { D[i][j] = cost; from[i][j] = q; }
      }
    }
  }
  t.cut = [];
  if (D[L][M - 1] >= 1e9) return;
  for (let i = L, j = M - 1; i > 0; i--) { t.cut[i] = C[j].p; j = from[i][j]; }
  t.cut[0] = 0;
}

/** What the writer's letters look like on average, how wide they are and how long the pen travels for them, from the cuts so far. */
function learn(trails: Trail[], k: Known) {
  const by = new Map<string, { v: Shape; d: number; len: number }[]>();
  for (const t of trails) if (t.cut.length) t.word.text.forEach((c, i) => { const s = shapeAt(t, t.cut[i], t.cut[i + 1]); if (!by.has(c)) by.set(c, []); by.get(c)!.push({ v: s.v, d: s.b - s.a, len: (t.cut[i + 1] - t.cut[i]) * STEP }); });
  k.own.clear();
  for (const [c, all] of by) {
    k.wide.set(c, (median(all.map((q) => q.d)) * all.length + roughWidth(c) * 1.5) / (all.length + 1.5));
    if (all.length < 3) continue;
    k.long.set(c, median(all.map((q) => q.len)));
    // start from the one most like the others (and like known shapes), average the better part: misread words stay out
    const some = all.slice(0, 40), score = some.map((a) => some.reduce((n, b) => n + dot(a.v, b.v), 0) / some.length + (best(a.v, k.prior.get(c)) ?? 0) * 0.5), mid = some[score.indexOf(Math.max(...score))].v;
    const near = [...all].sort((a, b) => dot(b.v, mid) - dot(a.v, mid)).slice(0, Math.max(2, Math.ceil(all.length * 0.6))), m = new Float32Array(N);
    for (const { v } of near) for (let i = 0; i < N; i++) m[i] += v[i];
    const z = Math.sqrt(dot(m, m)) || 1;
    k.own.set(c, m.map((q) => q / z));
  }
}

const SMALL = [...'abcdefghklmnopqrstuvwxyz'], DOTTED = /[ijäöüÄÖÜ]/;
const BARRED = /[tfTFEHAÄG]/; // letters whose cross stroke may come late

/** Cuts all words into letters. The words teach each other: every round knows the writer's own shapes better. */
export function cutStrokes(words: Word[], prior: Shapes): { trails: Trail[]; letters: Piece[] } {
  const trails = words.filter((w) => w.text.length <= 40).map(trail), k: Known = { own: new Map(), wide: new Map(), long: new Map(), prior };
  for (let round = 0; round < 5; round++) {
    for (const t of trails) cutTrail(t, k, round < 2 ? 14 : 7);
    learn(trails, k);
  }
  const letters: Piece[] = [];
  for (const t of trails) if (t.cut.length) {
    settle(t, k);
    t.word.text.forEach((c, i) => {
      const { v } = shapeAt(t, t.cut[i], t.cut[i + 1]), T = k.own.get(c), p = best(v, prior.get(c)), own = T ? dot(v, T) : null;
      const like = own !== null && p !== null ? 0.65 * own + 0.35 * p : own ?? p ?? 0;
      let edge: number | null = null;
      if (p !== null && SMALL.includes(c)) { const o = SMALL.filter((q) => q !== c).map((q) => best(v, prior.get(q))).filter((q): q is number => q !== null); edge = p - o.reduce((a, b) => a + b, 0) / (o.length || 1); }
      letters.push({ key: c, conf: like, edge, word: t.word, from: i, to: i + 1 });
    });
  }
  return { trails, letters };
}

/** Every path point gets its letter: the pieces between the cuts, and dots and bars where they make the letter look most like itself. */
function settle(t: Trail, k: Known) {
  const { path: P, word: { text }, cut } = t, L = text.length;
  text.forEach((_, i) => t.home.fill(i, cut[i], cut[i + 1]));
  for (let s = 0; s < t.ink.length; s++) if (P.from[s] >= t.main) {
    const a = P.from[s], b = P.from[s + 1];
    let x = 0, top = Infinity, bottom = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (let i = a; i < b; i++) { x += P.x[i] / (b - a); top = Math.min(top, P.y[i]); bottom = Math.max(bottom, P.y[i]); x0 = Math.min(x0, P.x[i]); x1 = Math.max(x1, P.x[i]); }
    const dist = (i: number) => { const q = shapeAt(t, cut[i], cut[i + 1]); return Math.max(q.a - x, x - q.b, 0) + 0.3 * Math.abs((q.a + q.b) / 2 - x); };
    const mark = bottom < -0.45 && bottom - top < 0.5 && x1 - x0 < 0.5; // a dot or a little tick above the letters
    const bar = !mark && bottom - top < 0.4 && x1 - x0 > 0.25 && x1 - x0 > 1.5 * (bottom - top) && top < -0.1; // the cross stroke of a t
    let near = text.map((_, i) => i).filter((i) => dist(i) < (mark ? 2 : bar ? 1.6 : 1.1));
    const dotted = near.filter((i) => DOTTED.test(text[i])), barred = near.filter((i) => BARRED.test(text[i]));
    if (bar) near = barred.length ? barred : near.filter((i) => dist(i) < 1.1);
    let to = -1, top1 = -Infinity;
    if (mark && dotted.length) to = dotted.reduce((m, i) => (dist(i) < dist(m) ? i : m));
    else for (let i = 0; i < L; i++) if (near.includes(i)) {
      const q = shapeAt(t, cut[i], cut[i + 1]), fit = (on: boolean) => { const v = new Float32Array(N); splat(v, P, cut[i], cut[i + 1], q.a, q.b, t.dy); if (on) splat(v, P, a, b, Math.min(q.a, x0), Math.max(q.b, x1), t.dy); const z = finish(v), T = k.own.get(text[i]); return Math.max(T ? dot(z, T) : 0, best(z, k.prior.get(text[i])) ?? 0); };
      const gain = fit(true) - fit(false) - 0.1 * dist(i);
      if (gain > top1) { top1 = gain; to = i; }
    }
    t.home.fill(to, a, b);
  }
}

/** The pen lines of letters from..to-1 of a word, in px of the word. */
export function linesOf(t: Trail, from: number, to: number): PenStroke[] {
  const { path: P, ink, home } = t, out: PenStroke[] = [];
  for (let s = 0; s < ink.length; s++) for (let i = P.from[s]; i < P.from[s + 1]; i++) {
    if (home[i] < from || home[i] >= to) continue;
    let j = i;
    while (j + 1 < P.from[s + 1] && home[j + 1] >= from && home[j + 1] < to) j++;
    const { pts, w } = ink[s], point = (at: number): [number, number] => { const q = Math.min(pts.length - 1, Math.floor(at)), f = at - q, a = pts[q], b = pts[Math.min(pts.length - 1, q + 1)]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
    // whole strokes to their very ends, cut ones up to half way to the next point
    const a = i === P.from[s] ? 0 : (P.at[i - 1] + P.at[i]) / 2, b = j === P.from[s + 1] - 1 ? pts.length - 1 : (P.at[j] + P.at[j + 1]) / 2;
    out.push({ w, pts: [point(a), ...pts.slice(Math.floor(a) + 1, Math.ceil(b)), point(b)] });
    i = j;
  }
  return out;
}

/** Where the pen ran on from letter i-1 into letter i, in px of the word, and its direction there. null = the writer lifted the pen. */
export function jointIn(t: Trail, i: number): Joint {
  if (i <= 0 || i >= t.word.text.length) return null;
  const { path: P, ink, pen } = t, p = t.cut[i], s = P.stroke[p], R = 0.3 * t.word.xh;
  if (P.stroke[p - 1] === s) {
    const { pts } = ink[s], at = (P.at[p - 1] + P.at[p]) / 2, k = Math.floor(at), a = pts[k], b = pts[Math.min(pts.length - 1, k + 1)], x = a[0] + (b[0] - a[0]) * (at - k), y = a[1] + (b[1] - a[1]) * (at - k);
    let l = k, r = Math.min(pts.length - 1, k + 1);
    while (l > 0 && Math.hypot(pts[l][0] - x, pts[l][1] - y) < R) l--;
    while (r < pts.length - 1 && Math.hypot(pts[r][0] - x, pts[r][1] - y) < R) r++;
    const dx = pts[r][0] - pts[l][0], dy = pts[r][1] - pts[l][1], d = Math.hypot(dx, dy) || 1;
    return { x, y, dx: dx / d, dy: dy / d, ink: 1 };
  }
  // lifted, but set down again on the very end of the last stroke: looks like one line and is treated as one
  const e = ink[P.stroke[p - 1]].pts, f = ink[s].pts, a = e[e.length - 1], b = f[0], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (d > 0.9 * pen) return null;
  const u = e[Math.max(0, e.length - 4)], v = f[Math.min(f.length - 1, 3)], dx = v[0] - u[0], dy = v[1] - u[1], l = Math.hypot(dx, dy) || 1;
  return dx > 0 ? { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, dx: dx / l, dy: dy / l, ink: 1 } : null;
}
