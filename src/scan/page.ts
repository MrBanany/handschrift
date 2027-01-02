import { components } from '../segmentation/analyze';
import { lum, type Raster } from '../segmentation/register';
import { measureLines } from '../segmentation/style';
import type { PenStroke } from '../import/ink';
import type { Block, Line } from './transcript';

/** The ink of one transcribed word, cut from the page at x, y; `nr` counts the words of the page. `mid` is the row of the middle of the small letters at column 0, `slope` its rise per column. `ink`: its pen strokes in the order they were written, if the page came with strokes. */
export interface Word { text: string[]; page: number; line: number; nr: number; x: number; y: number; w: number; h: number; alpha: Uint8Array; mid: number; slope: number; xh: number; shear: number; ink?: PenStroke[] }
/** cost: how badly the words fit the ink, per word (upside down it is a good deal more). */
export interface PageCut { words: Word[]; wanted: number; xh: number; cost: number }

const median = (xs: ArrayLike<number>) => { const s = Float64Array.from(xs).sort(); return s.length ? s[s.length >> 1] : NaN; };

/** Rough letter widths in x-heights: enough to tell which ink belongs to which word. */
export const roughWidth = (c: string) => (/[ijl.,:;!'|]/.test(c) ? 0.4 : /[frt1I()"-]/.test(c) ? 0.65 : /[mw–→]/.test(c) ? 1.5 : /[MW]/.test(c) ? 1.9 : /[\p{Lu}]/u.test(c) ? 1.3 : 0.95);

interface Blob { size: number; x0: number; x1: number; y0: number; y1: number }
interface Group { a: number; b: number; ids: number[] }
/** col: the column of the page it lies in, from and to px. */
interface Band { mid: number; slope: number; xh: number; ids: number[]; groups: Group[]; ink: number; col: [number, number] }

/** Ink = clearly different from the paper (its most common brightness), long straight rules and frames taken out. */
function inkOf(img: Raster, maxRun: number) {
  const { width: W, height: H, data } = img, N = W * H, dark = new Uint8Array(N), hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) { dark[i] = Math.round(lum(data, i * 4)); hist[dark[i]]++; } // lum is no whole number, and hist[254.99] counts nothing
  let paper = 0;
  for (let v = 1; v < 256; v++) if (hist[v] > hist[paper]) paper = v;
  const ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) { dark[i] = Math.abs(dark[i] - paper); if (dark[i] > 75) ink[i] = 1; }
  for (let y = 0; y < H; y++) for (let x = 0, run = 0; x <= W; x++) {
    if (x < W && ink[y * W + x]) run++;
    else { if (run > maxRun) ink.fill(0, y * W + x - run, y * W + x); run = 0; }
  }
  return { dark, ink, paper };
}

/** Draws a round pen line into an 8-bit picture (soft edge); `hit` gets every pixel the line covers at least half. */
export function stamp(a: Uint8Array, W: number, H: number, { pts, w }: PenStroke, hit?: (p: number) => void) {
  const r = w / 2;
  for (let i = pts.length > 1 ? 1 : 0; i < pts.length; i++) {
    const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - r)); y <= Math.min(H - 1, Math.max(ay, by) + r + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - r)); x <= Math.min(W - 1, Math.max(ax, bx) + r + 1); x++) {
      const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0, v = 255 * Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x - ax - t * dx, y - ay - t * dy))), p = y * W + x;
      if (v > a[p]) a[p] = v;
      if (hit && v >= 128) hit(p);
    }
  }
}

/** The ups and downs of a pen stroke: [x, top, bottom] of each. Wobbles smaller than the pen don't count. */
function swings({ pts, w }: PenStroke): [number, number, number][] {
  const out: [number, number, number][] = [], t = 0.9 * w;
  let turn = pts[0], low = turn, high = turn, dir = 0;
  const add = (q: [number, number]) => { out.push([(turn[0] + q[0]) / 2, Math.min(turn[1], q[1]), Math.max(turn[1], q[1])]); turn = q; };
  for (const q of pts) {
    if (dir >= 0) { if (q[1] > high[1]) high = q; if (high[1] - q[1] > t) { if (dir) add(high); else turn = high; dir = -1; low = q; } }
    if (dir <= 0) { if (q[1] < low[1]) low = q; if (q[1] - low[1] > t) { if (dir) add(low); else turn = low; dir = 1; high = q; } }
  }
  add(pts[pts.length - 1]);
  return out;
}

/**
 * Height of the small letters, the rows they fill, and how far apart the lines are, from the movement of the pen: most ups and downs of a pen are
 * exactly as tall as a small letter, in any handwriting and however much loops and tails of two lines get in each other's way.
 */
function measureStrokes(strokes: PenStroke[], W: number, H: number, usual = 0) {
  const all = strokes.flatMap(swings), pen = median(strokes.map((s) => s.w)), n = 140, seen = new Float64Array(n);
  for (const [, a, b] of all) if (b > a) for (let i = 0; i < n; i++) { const e = (1 + 0.03 * i - Math.log(b - a)) / 0.13; if (Math.abs(e) < 3) seen[i] += Math.exp((-e * e) / 2); }
  const tall = usual ? usual - pen : Math.exp(1 + 0.03 * seen.indexOf(Math.max(...seen))), zone = new Uint8Array(W * H), rows = new Float64Array(H);
  const small = all.filter(([, a, b]) => Math.abs((b - a) / tall - 1) < 0.25);
  // a heading is written larger: tall strokes with no small ones beside them are its small letters
  const large = all.filter(([x, a, b]) => b - a >= 1.25 * tall && b - a < 2.4 * tall && small.reduce((n, [u, c, d]) => n + (Math.abs(u - x) < 12 * tall && Math.abs(c + d - a - b) < 2 * tall ? 1 : 0), 0) < 3);
  for (const [x, a, b] of [...small, ...large]) for (let y = Math.max(0, Math.round(a)); y <= Math.min(H - 1, b); y++) { rows[y]++; for (let u = Math.max(0, Math.round(x) - 3); u <= Math.min(W - 1, x + 3); u++) zone[y * W + u] = 1; }
  let pitch = 0, best = 0;
  for (let d = Math.round(1.7 * tall); d < 6 * tall; d++) { let s = 0; for (let y = d; y < H; y++) s += rows[y] * rows[y - d]; if (s > 1.05 * best) { best = s; pitch = d; } }
  return { xh: tall + pen, pitch, zone };
}

/** The same as inkOf and components together, for a page that came with its pen strokes: every stroke is a blob of its own, even where lines touch. */
function inkFrom(strokes: PenStroke[], W: number, H: number) {
  const dark = new Uint8Array(W * H), labels = new Int32Array(W * H).fill(-1);
  const blobs = strokes.map((s, id) => {
    const b = { size: 0, x0: W, x1: 0, y0: H, y1: 0 };
    stamp(dark, W, H, s, (p) => {
      if (labels[p] === id) return;
      const x = p % W, y = (p - x) / W;
      labels[p] = id; b.size++;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
    });
    return b;
  });
  return { dark, labels, blobs };
}

/** Rise per column of the lines: the angle at which the rows of these pixels are the most uneven. */
function turnOf(px: number[], W: number, H: number, most: number, step: number) {
  const pad = Math.ceil(most * W) + 2;
  let turn = 0, best = -1;
  for (let t = -most; t <= most + 0.0001; t += step) {
    const rows = new Float64Array(H + 2 * pad);
    for (const i of px) rows[Math.round(((i / W) | 0) - t * ((i % W) - W / 2)) + pad]++;
    let v = 0;
    for (let y = 1; y < rows.length; y++) v += (rows[y] + rows[y - 1]) ** 2;
    if (v > best * 1.01) { best = v; turn = t; }
  }
  return turn;
}

/** Where the lines run: the rows in which the small letters pile up, each with its own slight slope. Finds too many rather than too few. */
function findBands(ink: Uint8Array, W: number, H: number, blobs: Blob[], xh: number, pitch: number, col: [number, number]): Band[] {
  // turn of the whole page: the angle at which the rows are the most uneven
  const px: number[] = [];
  for (let i = 0; i < ink.length; i += 7) if (ink[i] && i % W >= col[0] && i % W < col[1]) px.push(i);
  const turn = turnOf(px, W, H, 0.04, 0.004);
  const rows = new Float64Array(H), r = Math.round(xh / 2);
  for (const i of px) { const y = Math.round(((i / W) | 0) - turn * ((i % W) - W / 2)); if (y >= 0 && y < H) rows[y]++; }
  const sum = rows.map((_, y) => { let s = 0; for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) s += rows[k]; return s; });
  const order = [...sum.keys()].filter((y) => sum[y] > (0.25 * xh * xh) / 7).sort((a, b) => sum[b] - sum[a]), peaks: number[] = [];
  for (const y of order) if (peaks.every((p) => Math.abs(p - y) > Math.max(1.5 * xh, 0.6 * pitch))) peaks.push(y);
  const bands: Band[] = peaks.sort((a, b) => a - b).map((y) => ({ mid: y - (turn * W) / 2, slope: turn, xh, ids: [], groups: [], ink: 0, col }));
  if (!bands.length) return [];
  const big = blobs.map((_, i) => i).filter((i) => { const b = blobs[i], x = (b.x0 + b.x1) / 2; return x >= col[0] && x < col[1] && b.y1 - b.y0 + 1 >= 0.5 * xh && !drawing(b, xh); });
  for (let round = 0; round < 3; round++) {
    for (const b of bands) b.ids = [];
    for (const i of big) near(bands, blobs[i]).ids.push(i);
    for (const b of bands) { // re-fit the line through the blobs that are just as tall as small letters
      const pts = b.ids.map((i) => blobs[i]).filter((c) => c.y1 - c.y0 + 1 < 1.45 * xh && c.y1 - c.y0 + 1 > 0.6 * xh).map((c) => [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, c.x1 - c.x0 + 1]);
      if (pts.length < 4 || Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])) < 15 * xh) continue;
      const slopes: number[] = [];
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (Math.abs(pts[j][0] - pts[i][0]) > 6 * xh) slopes.push((pts[j][1] - pts[i][1]) / (pts[j][0] - pts[i][0]));
      if (slopes.length < 6) continue;
      b.slope = Math.max(turn - 0.03, Math.min(turn + 0.03, median(slopes)));
      b.mid = median(pts.map((p) => p[1] - b.slope * p[0]));
    }
  }
  return bands;
}
const drawing = (b: Blob, xh: number) => b.y1 - b.y0 + 1 > 6.5 * xh || (b.x1 - b.x0 + 1 > 9 * xh && b.y1 - b.y0 + 1 > 4.5 * xh);
const away = (l: Band, x: number, y: number) => (x < l.col[0] || x >= l.col[1] ? Infinity : Math.abs(l.mid + l.slope * x - y));
const near = (bands: Band[], b: Blob) => bands.reduce((m, l) => (away(l, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) < away(m, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) ? l : m));

/** Blobs of a line left to right; what overlaps in the zone of the small letters is one group (a letter, or a joined-up word). */
function group(band: Band, blobs: Blob[], labels: Int32Array, W: number, shear: number, penned: boolean) {
  const { xh } = band, spans = band.ids.map((id) => {
    const b = blobs[id];
    let a = Infinity, z = -Infinity, wa = Infinity, wz = -Infinity;
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (labels[y * W + x] === id) {
      const v = y - band.mid - band.slope * x, u = x + shear * v;
      wa = Math.min(wa, u); wz = Math.max(wz, u);
      if (v > -0.9 * xh && v < 0.6 * xh) { a = Math.min(a, u); z = Math.max(z, u); }
    }
    return { a: z < a ? wa : a, b: z < a ? wz : z, id, zone: z >= a };
  }).sort((p, q) => p.a - q.a);
  band.groups = [];
  for (const s of spans.filter((s) => s.zone)) {
    const g = band.groups.at(-1);
    // strokes are known one by one: a tail that reaches under the next word does not tie the two together
    if (g && (penned ? Math.min(g.b, s.b) - s.a > 0.5 * Math.min(g.b - g.a, s.b - s.a) : s.a <= g.b + 1)) { g.b = Math.max(g.b, s.b); g.ids.push(s.id); } else band.groups.push({ a: s.a, b: s.b, ids: [s.id] });
  }
  for (const s of spans.filter((s) => !s.zone)) { // i-dots, umlaut dots, quotes: to the group below them, alone if there is none
    const c = (s.a + s.b) / 2, d = (g: Group) => Math.max(g.a - c, 0, c - g.b);
    const g = band.groups.length ? band.groups.reduce((m, q) => (d(q) < d(m) ? q : m)) : null;
    if (g && d(g) < 0.6 * xh) g.ids.push(s.id); else { band.groups.push({ a: s.a, b: s.b, ids: [s.id] }); band.groups.sort((p, q) => p.a - q.a); }
  }
  band.ink = band.ids.reduce((n, id) => n + blobs[id].size, 0);
}

const MAX_WORDS = 24, CAP = 6; // a word that fits badly costs at most CAP, so one misread word does not push its neighbours off
/** Best way to read words i, i+1, … off one line: cost[k] when k words use up all its ink, and the group range of each. */
function readBand(band: Band, text: (string | null)[], wide: number[], i: number, f: number) {
  const g = band.groups, n = g.length, { xh } = band;
  const room = g[n - 1].b - g[0].a, ws: number[] = [];
  for (let k = i, s = 0; k < text.length && ws.length < MAX_WORDS && s < 1.7 * room + 4 * xh; k++) { ws.push(wide[k] * f * xh); s += wide[k] * f * xh; }
  const m = ws.length, INF = 1e9, D = Array.from({ length: m + 1 }, () => new Float64Array(n + 1).fill(INF)), from = D.map(() => new Int32Array(n + 1)), skip = D.map(() => new Uint8Array(n + 1));
  const own = g.map((q) => 0.6 + (0.5 * (q.b - q.a)) / xh); // ink left unread: a stray mark is cheap, a word is not
  const lead = (j: number) => { let s = 0; for (let q = 0; q < j; q++) s += own[q]; return Math.min(s, 5); }; // a column or a note beside the text
  for (let j = 0; j <= n; j++) { D[0][j] = lead(j); skip[0][j] = 1; }
  for (let k = 1; k <= m; k++) {
    const t = text[i + k - 1], e = ws[k - 1];
    for (let j = 0; j <= n; j++) {
      if (j && D[k][j - 1] + own[j - 1] < D[k][j]) { D[k][j] = D[k][j - 1] + own[j - 1]; skip[k][j] = 1; }
      if (t === null && D[k - 1][j] + 1 < D[k][j]) { D[k][j] = D[k - 1][j] + 1; from[k][j] = j; skip[k][j] = 0; }
      for (let q = j - 1, inner = 0; q >= 0; q--) {
        const w = g[j - 1].b - g[q].a;
        if (q < j - 1) inner += Math.max(0, (g[q + 1].a - g[q].b) / xh - 0.35) ** 2 * 12;
        if (w > (t === null ? 14 * xh : 2 * e + 1.2 * xh)) break;
        if (D[k - 1][q] >= INF) continue;
        const gap = q ? (g[q].a - g[q - 1].b) / xh : 1;
        const fit = t === null ? 0.6 : Math.min(CAP, ((w - e) / (0.22 * e + 0.35 * xh)) ** 2 + inner);
        const c = D[k - 1][q] + fit + 5 * Math.max(0, 0.7 - gap) ** 2;
        if (c < D[k][j]) { D[k][j] = c; from[k][j] = q; skip[k][j] = 0; }
      }
    }
  }
  const tail = (k: number) => { // the rest of the line may be a side note, too
    let best = D[k][n], at = n;
    for (let j = n - 1, s = 0; j >= 0; j--) { s += own[j]; if (D[k][j] + Math.min(s, 5) < best) { best = D[k][j] + Math.min(s, 5); at = j; } }
    return { best, at };
  };
  const ends = Array.from({ length: m + 1 }, (_, k) => tail(k));
  const ranges = (k: number) => { const out: [number, number][] = []; for (let j = ends[k].at; k > 0;) { if (skip[k][j]) { j--; continue; } out[k - 1] = [from[k][j], j]; j = from[k][j]; k--; } return out; };
  return { cost: ends.map((e) => e.best), ranges };
}

/**
 * Lays the transcribed words over the lines on the page. Line breaks of the transcript are a strong hint, not a must: an AI sometimes joins two
 * lines or leaves one out, and there are drawings between the lines that nobody transcribed.
 */
function assign(bands: Band[], lines: Line[], f: number, rows: number, keep = 40) {
  const text = lines.flat(), starts = new Set([0]);
  lines.reduce((n, l) => { starts.add(n + l.length); return n + l.length; }, 0);
  const wide = text.map((w) => (w === null ? 3 : [...w].reduce((s, c) => s + roughWidth(c) + 0.12, -0.12)));
  const T = text.length, brk = (p: number) => (starts.has(p) ? 0 : rows), inkRef = median(bands.map((b) => b.ink));
  let E = new Float64Array(T + 1).fill(1e9);
  E[0] = 0;
  const back: { from: Int32Array; ranges: Map<number, [number, number][]> }[] = [], skipWords = (e: Float64Array, src: Int32Array) => { for (let i = 0; i < T; i++) { const c = e[i] + (text[i] === null ? 0.1 : 2.2); if (c < e[i + 1]) { e[i + 1] = c; src[i + 1] = -1; } } };
  const first = new Int32Array(T + 1).fill(-1);
  skipWords(E, first);
  for (const b of bands) {
    const next = new Float64Array(T + 1).fill(1e9), from = new Int32Array(T + 1).fill(-2), ranges = new Map<number, [number, number][]>();
    const low = E.reduce((a, c) => Math.min(a, c), Infinity);
    for (let i = 0; i <= T; i++) { const c = E[i] + 0.8 + Math.min(9, (9 * b.ink) / inkRef); if (c < next[i]) { next[i] = c; from[i] = i; } }
    if (b.groups.length) for (let i = 0; i < T; i++) {
      if (E[i] > low + keep) continue;
      const r = readBand(b, text, wide, i, f);
      for (let k = 1; k < r.cost.length; k++) {
        const c = E[i] + r.cost[k] + brk(i) + brk(i + k);
        if (c < next[i + k]) { next[i + k] = c; from[i + k] = i; ranges.set(i + k, r.ranges(k)); }
      }
    }
    skipWords(next, from);
    back.push({ from, ranges });
    E = next;
  }
  const placed: { band: number; word: number; range: [number, number] }[] = [];
  for (let b = bands.length - 1, i = T; b >= 0; b--) {
    while (back[b].from[i] === -1) i--;
    const p = back[b].from[i];
    if (p !== i) back[b].ranges.get(i)!.forEach((range, k) => placed.push({ band: b, word: p + k, range }));
    i = p;
  }
  return { cost: E[T], placed, wide };
}

/** Lean of the writing: the shear that leaves the most empty columns. */
function lean(bands: Band[], blobs: Blob[], labels: Int32Array, W: number) {
  const pts: number[] = [], vs: number[] = [], line: number[] = [];
  bands.forEach((b, n) => { for (const id of b.ids) { const c = blobs[id]; for (let y = c.y0; y <= c.y1; y += 2) for (let x = c.x0; x <= c.x1; x++) if (labels[y * W + x] === id) { pts.push(x); vs.push(y - b.mid - b.slope * x); line.push(n); } } });
  let shear = 0, best = -1;
  for (let t = -0.4; t <= 0.91; t += 0.05) {
    const col = new Float32Array((W + 800) * bands.length);
    let v = 0;
    for (let i = 0; i < pts.length; i++) { const u = Math.round(pts[i] + t * vs[i]) + 400; if (u >= 0 && u < W + 800) col[line[i] * (W + 800) + u]++; }
    for (const c of col) v += c * c;
    if (v > best) { best = v; shear = t; }
  }
  return shear;
}

/**
 * Dots, bars and commas go to the word they were written with. The pen tells: they come right after a stroke of their word (or some strokes later,
 * when it is finished), so of the words close by, the one written just before or after counts more than the one that happens to lie nearest.
 */
function sortMarks(strokes: PenStroke[], blobs: Blob[], idsOf: Map<number, Set<number>>, xhOf: Map<number, number>) {
  const big = (id: number, xh: number) => Math.max(blobs[id].x1 - blobs[id].x0, blobs[id].y1 - blobs[id].y0) > 0.75 * xh, home = new Int32Array(strokes.length).fill(-1);
  for (const [word, ids] of idsOf) for (const id of ids) home[id] = word;
  const firm = home.map((w, id) => (w >= 0 && big(id, xhOf.get(w)!) ? w : -1)), moves: [number, number][] = [];
  const box = new Map([...idsOf].map(([word, ids]) => [word, [...ids].filter((id) => firm[id] === word)]));
  for (let id = 0; id < strokes.length; id++) {
    if (firm[id] >= 0 || (home[id] >= 0 && !box.get(home[id])!.length)) continue; // a dash is a word of its own
    let p = id - 1, q = id + 1;
    while (p >= 0 && firm[p] < 0) p--;
    while (q < strokes.length && firm[q] < 0) q++;
    const c = blobs[id], x = (c.x0 + c.x1) / 2, y = (c.y0 + c.y1) / 2;
    let best = Infinity, to = -1;
    for (const word of new Set([firm[p] ?? -1, firm[q] ?? -1, home[id]])) {
      if (word < 0) continue;
      const xh = xhOf.get(word)!;
      if (big(id, 1.6 * xh)) continue;
      let d = Infinity;
      for (const o of box.get(word)!) for (const [u, v] of strokes[o].pts) d = Math.min(d, Math.hypot(u - x, 0.7 * (v - y)));
      d = d / xh + (word === firm[p] ? 0 : word === firm[q] ? 0.5 : 1);
      if (d < best) { best = d; to = word; }
    }
    if (to >= 0 && best < 1.9 && to !== home[id]) moves.push([id, to]);
  }
  for (const [id, to] of moves) { if (home[id] >= 0) idsOf.get(home[id])!.delete(id); idsOf.get(to)!.add(id); }
}

function measurePixels(img: Raster, pxPerMm: number, usual = 0) {
  const measured = measureLines(img, pxPerMm), xh = usual || (measured.length ? median(measured.map((l) => l.xh)) : 2.6) * pxPerMm;
  const steps = measured.slice(1).map((l, i) => (l.baseline - measured[i].baseline) * pxPerMm), pitch = steps.length > 1 ? Math.min(6 * xh, median(steps)) : 0;
  const { dark, ink } = inkOf(img, 3.2 * xh), { labels, comps: blobs } = components(ink, img.width, img.height);
  return { dark, zone: ink, labels, blobs, xh, pitch };
}

/** Where the page falls into columns: the middles of the widest gaps that no writing crosses. */
function gapsIn(blobs: Blob[], W: number, xh: number, n: number): number[] {
  const full = new Uint8Array(W), gaps: [number, number][] = [];
  for (const b of blobs) if (b.y1 - b.y0 + 1 >= 0.5 * xh && !drawing(b, xh)) full.fill(1, b.x0, b.x1 + 1);
  for (let x = full.indexOf(1), from = -1; x >= 0 && x < W; x++) if (full[x]) { if (from >= 0) gaps.push([from, x]); from = -1; } else if (from < 0) from = x;
  return gaps.filter(([a, b]) => b - a > 1.2 * xh).sort((p, q) => q[1] - q[0] - p[1] + p[0]).slice(0, n).map(([a, b]) => (a + b) / 2).sort((a, b) => a - b);
}

/** Finds every transcribed word on the page. Words whose ink does not fit the text are left out. `strokes`: the pen strokes of the page if it has them, the picture is not looked at then. `columns`: the words run down one column after the other. `rows`: what a line costs that ends elsewhere than in the transcript. */
export function cutPage(img: { width: number; height: number; data?: Uint8ClampedArray }, pxPerMm: number, lines: Line[], page = 1, strokes?: PenStroke[], usual = 0, columns = 1, rows = 2): PageCut {
  const { width: W, height: H } = img, wanted = lines.flat().filter(Boolean).length;
  const none = { words: [], wanted, xh: 0, cost: Infinity }, drawn = strokes ? { ...measureStrokes(strokes, W, H, usual), ...inkFrom(strokes, W, H) } : measurePixels(img as Raster, pxPerMm, usual);
  const { dark, zone: ink, labels, blobs, xh, pitch } = drawn;
  const cuts = [0, ...(columns > 1 ? gapsIn(blobs, W, xh, columns - 1) : []), W];
  if (cuts.length <= columns) return none;
  const bands = cuts.slice(1).flatMap((to, i) => findBands(ink, W, H, blobs, xh, pitch, [cuts[i], to]));
  if (!bands.length || !wanted) return none;

  // marks smaller than a letter (dots, commas, accents) belong to the line of the nearest letter
  const speck = 0.012 * xh * xh, big = bands.flatMap((b, n) => b.ids.map((id) => [id, n]));
  blobs.forEach((s, id) => {
    if (s.y1 - s.y0 + 1 >= 0.5 * xh || s.size < speck || s.x1 - s.x0 > 4 * xh) return;
    let d = 1.6 * xh, at = -1;
    for (const [q, n] of big) { const b = blobs[q], dx = Math.max(b.x0 - s.x1, s.x0 - b.x1, 0), dy = Math.max(b.y0 - s.y1, s.y0 - b.y1, 0), e = Math.hypot(dx, 1.3 * dy); if (e < d) { d = e; at = n; } }
    const own = near(bands, s), alone = away(own, (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2) < 0.7 * xh; // a dash between two words
    if (alone) own.ids.push(id); else if (at >= 0) bands[at].ids.push(id);
  });
  const shear = lean(bands, blobs, labels, W);
  for (const b of bands) { b.xh = zone(b, blobs, labels, W, xh); group(b, blobs, labels, W, shear, !!strokes); }
  const live = bands.filter((b) => b.groups.length);
  if (!live.length) return none;

  // the writer's width: try a few, then take what the placed words really measure
  let run = [0.75, 1, 1.3].map((f) => ({ f, ...assign(live, lines, f, rows, 15) })).reduce((a, b) => (b.cost < a.cost ? b : a));
  for (let round = 0; round < 2; round++) {
    const ratio = run.placed.filter((p) => run.wide[p.word] > 2.5).map((p) => { const b = live[p.band]; return (b.groups[p.range[1] - 1]?.b - b.groups[p.range[0]]?.a) / (run.wide[p.word] * b.xh); }).filter((r) => r > 0);
    const f = ratio.length > 5 ? Math.max(0.4, Math.min(2.2, median(ratio))) : run.f;
    const again = { f, ...assign(live, lines, f, rows) };
    if (again.cost <= run.cost || round === 0) run = again;
  }

  const text = lines.flat(), out: Word[] = [], taken = new Set(run.placed.flatMap(({ band, range }) => Array.from({ length: range[1] - range[0] }, (_, i) => `${band}/${range[0] + i}`)));
  const places = run.placed.filter(({ word, range }) => text[word] && range[0] !== range[1]), idsOf = new Map<number, Set<number>>();
  for (const { band, word, range } of places) {
    const t = text[word]!, b = live[band];
    // a full stop or colon often stands a little apart and is so small that the word fits without it, too
    for (let j = range[1], n = 0; /[.,:;!?]$/.test(t) && n < 2 && j < b.groups.length && !taken.has(`${band}/${j}`); j++, n++) {
      const g = b.groups[j];
      if (g.a - b.groups[j - 1].b > 0.9 * b.xh || g.ids.some((id) => Math.max(blobs[id].x1 - blobs[id].x0, blobs[id].y1 - blobs[id].y0) > 0.6 * b.xh)) break;
      range[1] = j + 1;
    }
    idsOf.set(word, new Set(b.groups.slice(...range).flatMap((g) => g.ids)));
  }
  if (strokes) sortMarks(strokes, blobs, idsOf, new Map(places.map((p) => [p.word, live[p.band].xh])));
  for (const { band, word } of places) {
    const t = text[word]!, b = live[band], ids = idsOf.get(word)!;
    if (!ids.size) continue;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (const id of ids) { const c = blobs[id]; x0 = Math.min(x0, c.x0); x1 = Math.max(x1, c.x1); y0 = Math.min(y0, c.y0); y1 = Math.max(y1, c.y1); }
    x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(W - 1, x1 + 2); y1 = Math.min(H - 1, y1 + 2);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, alpha = new Uint8Array(w * h), deep = new Uint32Array(256), place = { text: [...t], page, line: band, nr: word, x: x0, y: y0, w, h, alpha, mid: b.mid + b.slope * x0 - y0, slope: b.slope, xh: b.xh, shear };
    if (strokes) {
      const own = [...ids].sort((p, q) => p - q).map((id): PenStroke => ({ w: strokes[id].w, pts: strokes[id].pts.map(([x, y]) => [x - x0, y - y0]) }));
      for (const s of own) stamp(alpha, w, h, s);
      out.push({ ...place, ink: own });
      continue;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y + y0) * W + x + x0; if (ids.has(labels[p])) deep[dark[p]]++; }
    let pen = 255, n = 0;
    for (const all = deep.reduce((s, v) => s + v, 0); pen > 76 && n < 0.3 * all; pen--) n += deep[pen]; // how dark this pen is: a green one is no fainter than a black one
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y + y0) * W + x + x0;
      // the word's own ink and the soft edge around it, nothing of its neighbours
      const mine = ids.has(labels[p]) || (labels[p] < 0 && ((x > 0 && ids.has(labels[p - 1])) || (x < w - 1 && ids.has(labels[p + 1])) || (y > 0 && ids.has(labels[p - W])) || (y < h - 1 && ids.has(labels[p + W]))));
      if (mine) alpha[y * w + x] = Math.max(0, Math.min(255, ((dark[p] - 0.2 * pen) / (0.65 * pen)) * 255));
    }
    out.push(place);
  }
  return { words: out, wanted, xh, cost: run.cost / wanted };
}

/** The picture turned about its middle until lines that rise by `turn` are level. */
function level(img: Raster, turn: number, paper: number) {
  const { width: W, height: H, data } = img, out = new Uint8ClampedArray(W * H * 4).fill(255), l = Math.hypot(1, turn), c = 1 / l, s = turn / l;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = W / 2 + c * (x - W / 2) - s * (y - H / 2), v = H / 2 + s * (x - W / 2) + c * (y - H / 2), a = Math.floor(u), b = Math.floor(v), o = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) {
      if (a < 0 || b < 0 || a >= W - 1 || b >= H - 1) { out[o + k] = paper; continue; }
      const p = (b * W + a) * 4 + k, f = u - a, g = v - b;
      out[o + k] = (1 - g) * ((1 - f) * data[p] + f * data[p + 4]) + g * ((1 - f) * data[p + W * 4] + f * data[p + W * 4 + 4]);
    }
  }
  return { width: W, height: H, data: out };
}

/** Boxes for the columns of a table the AI sent without places, and for the lines above and below it: null if the page does not fall into that many columns. */
function tableBoxes(all: Block[], lines: Line[], blobs: Blob[], W: number, H: number, xh: number): Block[] | null {
  const first = all.findIndex((b) => b.col), n = all[first].col![1], rest = all[first + n], big = blobs.filter((b) => b.y1 - b.y0 + 1 >= 0.5 * xh && !drawing(b, xh));
  const rows = new Uint8Array(H), runs: [number, number][] = [];
  for (const b of big) rows.fill(1, b.y0, b.y1 + 1);
  for (let y = 0, from = -1; y <= H; y++) if (rows[y]) { if (from < 0) from = y; } else if (from >= 0) { runs.push([from, y]); from = -1; }
  const above = all[first].from, below = rest ? lines.length - rest.from : 0;
  if (runs.length <= above + below) return null;
  const top = above ? runs[above][0] - 2 : 0, bottom = below ? runs[runs.length - below - 1][1] + 2 : H, cuts = gapsIn(big.filter((b) => b.y0 >= top && b.y1 <= bottom), W, xh, n - 1);
  if (cuts.length < n - 1) return null;
  const x = [0, ...cuts, W].map((v) => v / W);
  return all.map((b, k) => ({ ...b, box: k < first ? [0, 0, 1, top / H] : b.col ? [x[b.col[0]], top / H, x[b.col[0] + 1], bottom / H] : [0, bottom / H, 1, 1] }));
}

/**
 * A page that is not simply written line below line: every block is looked for on its own, in the part of the page the AI named. It only names it roughly, and
 * on a photo the app has cut off the table since, so the part is widened in steps until the words fit the ink. What fits nowhere is looked for once more in
 * the ink that is left: the AI may have joined two blocks, forgotten the line before one or named a wrong place.
 */
export function cutBlocks(img: Parameters<typeof cutPage>[0], pxPerMm: number, lines: Line[], blocks: Block[], page = 1, strokes?: PenStroke[]): PageCut {
  const { width: W, height: H } = img, whole: Block['box'] = [0, 0, 1, 1];
  let all = blocks[0].from ? [{ from: 0, box: whole } as Block, ...blocks] : blocks;
  const inside = (ink: PenStroke[], [l, t, r, b]: number[]) => ink.filter(({ pts }) => { const [x, y] = pts[pts.length >> 1]; return x >= l && y >= t && x < r && y < b; });
  const part = ({ box: [l, t, r, b] }: Block, more: number, from = img, ink = strokes) => {
    const x0 = Math.max(0, Math.round((l - more) * W)), y0 = Math.max(0, Math.round((t - more) * H)), w = Math.min(W, Math.round((r + more) * W)) - x0, h = Math.min(H, Math.round((b + more) * H)) - y0;
    if (w < 8 || h < 8) return null;
    if (ink) return { x0, y0, img: { width: w, height: h }, ink: inside(ink, [x0, y0, x0 + w, y0 + h]).map((s) => ({ ...s, pts: s.pts.map(([x, y]): [number, number] => [x - x0, y - y0]) })) };
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) data.set(from.data!.subarray(((y + y0) * W + x0) * 4, ((y + y0) * W + x0 + w) * 4), y * w * 4);
    return { x0, y0, img: { width: w, height: h, data } };
  };
  const size = strokes ? measureStrokes(strokes, W, H).xh : median(all.flatMap((b) => { const p = part(b, 0.02); return p ? measureLines(p.img as Raster, pxPerMm).map((l) => l.xh * pxPerMm) : []; })) || 2.6 * pxPerMm;
  // a drawing or the frame of a table cut through at the edge of a part would pass for a letter
  let blobs: Blob[], paper = 255;
  if (strokes) {
    strokes = strokes.filter(({ pts }) => { const [xs, ys] = [0, 1].map((i) => pts.map((q) => q[i])), b = { size: 0, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; return !drawing(b, size) && !(b.x1 - b.x0 > 9 * size && b.y1 - b.y0 < 0.08 * (b.x1 - b.x0)); });
    blobs = inkFrom(strokes, W, H).blobs;
  } else {
    const found = inkOf(img as Raster, 3.2 * size), { labels, comps } = components(found.ink, W, H), data = img.data!.slice();
    paper = found.paper; blobs = comps;
    for (let i = 0; i < labels.length; i++) if (labels[i] >= 0 && drawing(comps[labels[i]], size)) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = paper;
    img = { width: W, height: H, data };
  }
  if (all.some((b) => b.col)) { const boxes = tableBoxes(all, lines, blobs, W, H, size); if (!boxes) return { words: [], wanted: lines.flat().filter(Boolean).length, xh: size, cost: Infinity }; all = boxes; }

  const attempt = (all: Block[], usual: number): PageCut => {
    const texts = all.map((b, k) => lines.slice(b.from, all[k + 1]?.from)), cuts = all.map((b, k): PageCut => {
      let best: PageCut | null = null;
      const look = (p: ReturnType<typeof part>, columns = 1, turn = 0) => {
        if (!p || (p.ink && !p.ink.length)) return;
        const c = cutPage(p.img, pxPerMm, texts[k], page, p.ink, usual, columns, all[k].col ? 0.3 : 2), { width: w, height: h } = p.img, l = Math.hypot(1, turn);
        if (best && c.cost >= best.cost) return;
        const back = (q: Word) => { const u = q.x + q.w / 2 - w / 2, v = q.y + q.h / 2 - h / 2; return { x: Math.round(w / 2 + (u - turn * v) / l - q.w / 2), y: Math.round(h / 2 + (turn * u + v) / l - q.h / 2) }; };
        best = { ...c, words: c.words.map((q) => { const at = turn ? back(q) : q; return { ...q, x: at.x + p.x0, y: at.y + p.y0 }; }) };
      };
      for (const more of [0.02, 0.06, 0.12, 0.2]) { look(part(b, more)); if (best && (best as PageCut).cost < 0.15) break; }
      if (!best || (best as PageCut).cost > 0.4) { // a note written at an angle
        const p = part(b, 0.03);
        if (p) {
          const { width: w, height: h } = p.img, ink = p.ink ? inkFrom(p.ink, w, h).dark.map((v) => (v > 127 ? 1 : 0)) : inkOf(p.img as Raster, 3.2 * usual).ink, px: number[] = [];
          for (let i = 0; i < ink.length; i += 7) if (ink[i]) px.push(i);
          const turn = turnOf(px, w, h, 0.36, 0.02), l = Math.hypot(1, turn);
          if (Math.abs(turn) > 0.03) look(p.ink ? { ...p, ink: p.ink.map((s) => ({ ...s, pts: s.pts.map(([x, y]): [number, number] => [w / 2 + (x - w / 2 + turn * (y - h / 2)) / l, h / 2 + (y - h / 2 - turn * (x - w / 2)) / l]) })) } : { ...p, img: level(p.img as Raster, turn, paper) }, 1, turn);
        }
      }
      return best ?? { words: [], wanted: 0, xh: usual, cost: 9 };
    });
    const lost = cuts.map((c, k) => k).filter((k) => cuts[k].cost > 0.6);
    if (lost.length) {
      const used = new Uint8Array(W * H);
      cuts.forEach((c) => { if (c.cost < 0.4) for (const w of c.words) w.alpha.forEach((a, i) => { const x = w.x + (i % w.w), y = w.y + ((i / w.w) | 0); if (a && x >= 0 && y >= 0 && x < W && y < H) used[y * W + x] = 1; }); });
      const ink = strokes?.filter(({ pts }) => { const on = pts.filter(([x, y]) => used[Math.round(y) * W + Math.round(x)]).length; return on < 0.5 * pts.length; });
      let left = img;
      if (!strokes) { const data = img.data!.slice(); used.forEach((u, i) => { if (u) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = paper; }); left = { width: W, height: H, data }; }
      for (const k of lost) for (const [box, more, columns] of [[all[k].box, 0.04, 2], [whole, 0, 1], [whole, 0, 2], [whole, 0, 3]] as [Block['box'], number, number][]) {
        const p = part({ from: 0, box }, more, left, ink);
        if (!p || (p.ink && !p.ink.length) || (columns > 1 && texts[k].length < columns)) continue;
        const c = cutPage(p.img, pxPerMm, texts[k], page, p.ink, usual, columns, all[k].col ? 0.3 : 2);
        if (c.cost < 0.8 * cuts[k].cost) cuts[k] = { ...c, words: c.words.map((w) => ({ ...w, x: w.x + p.x0, y: w.y + p.y0 })) };
      }
    }
    const out: Word[] = [];
    let cost = 0, wanted = 0, before = 0;
    cuts.forEach((c, k) => {
      const n = texts[k].flat().filter(Boolean).length;
      for (const w of c.words) out.push({ ...w, line: k * 1000 + w.line, nr: before + w.nr });
      wanted += n; before += texts[k].flat().length; cost += n * Math.min(9, c.cost);
    });
    return { words: out, wanted, xh: usual, cost: wanted ? cost / wanted : Infinity };
  };
  let best = attempt(all, size);
  // the height of the small letters is a guess, and with many digits or few words often a wrong one
  for (const k of [1.25, 0.8, 1.6, 2.1, 2.7]) if (best.cost > (k > 1.25 ? 0.9 : 0.3) && (k <= 1.25 || k * size < 4 * pxPerMm)) { const c = attempt(all, k * size); if (c.cost < 0.9 * best.cost) best = c; }
  // left and top mixed up, as Gemini is used to
  if (best.cost > 0.5 && !all.some((b) => b.col)) { const c = attempt(all.map((b) => ({ ...b, box: [b.box[1], b.box[0], b.box[3], b.box[2]] })), best.xh); if (c.cost < 0.8 * best.cost) best = c; }
  // blocks side by side are the columns of a table, and where those are the page shows better than the AI said
  const row = all.map((b) => b.box).sort((p, q) => p[0] - q[0]);
  if (best.cost > 0.3 && all.length > 1 && !all.some((b) => b.col) && row.every((b, i) => !i || (b[0] > row[i - 1][2] - 0.05 && Math.min(b[3], row[i - 1][3]) - Math.max(b[1], row[i - 1][1]) > 0.5 * Math.min(b[3] - b[1], row[i - 1][3] - row[i - 1][1])))) {
    const boxes = tableBoxes(all.map((b) => ({ ...b, col: [row.indexOf(b.box), all.length] })), lines, blobs, W, H, size);
    for (const xh of boxes ? new Set([best.xh, size, 1.25 * size]) : []) { const c = attempt(boxes!, xh); if (c.cost < 0.9 * best.cost) best = c; }
  }
  return best;
}

/** Height of the small letters in this line: a heading is often written larger. Within 20 % it is the page's own size. */
function zone(b: Band, blobs: Blob[], labels: Int32Array, W: number, xh: number) {
  const R = Math.round(2 * xh), rows = new Float64Array(2 * R + 1);
  for (const id of b.ids) { const c = blobs[id]; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (labels[y * W + x] === id) { const v = Math.round(y - b.mid - b.slope * x) + R; if (v >= 0 && v <= 2 * R) rows[v]++; } }
  const r = Math.max(1, Math.round(0.08 * xh)), sm = rows.map((_, y) => { let s = 0; for (let k = -r; k <= r; k++) s += rows[y + k] ?? 0; return s; });
  const peak = sm.reduce((m, v, y) => (Math.abs(y - R) < 0.7 * xh && v > m ? v : m), 0);
  let top = R, bottom = R;
  while (top > 0 && sm[top - 1] > 0.42 * peak) top--;
  while (bottom < 2 * R && sm[bottom + 1] > 0.42 * peak) bottom++;
  const k = (bottom - top + 1) / xh;
  if (k < 1.2 || k > 2.2 || b.ids.length < 4) return xh;
  b.mid += (top + bottom) / 2 - R;
  return k * xh;
}
