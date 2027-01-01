import { components } from '../segmentation/analyze';
import { lum, type Raster } from '../segmentation/register';
import { measureLines } from '../segmentation/style';
import type { Line } from './transcript';

/** The ink of one transcribed word, cut from the page at x, y; `nr` counts the words of the page. `mid` is the row of the middle of the small letters at column 0, `slope` its rise per column. */
export interface Word { text: string[]; page: number; line: number; nr: number; x: number; y: number; w: number; h: number; alpha: Uint8Array; mid: number; slope: number; xh: number; shear: number }
export interface PageCut { words: Word[]; wanted: number; xh: number }

const median = (xs: ArrayLike<number>) => { const s = Float64Array.from(xs).sort(); return s.length ? s[s.length >> 1] : NaN; };

/** Rough letter widths in x-heights: enough to tell which ink belongs to which word. */
export const roughWidth = (c: string) => (/[ijl.,:;!'|]/.test(c) ? 0.4 : /[frt1I()"-]/.test(c) ? 0.65 : /[mw–→]/.test(c) ? 1.5 : /[MW]/.test(c) ? 1.9 : /[\p{Lu}]/u.test(c) ? 1.3 : 0.95);

interface Blob { size: number; x0: number; x1: number; y0: number; y1: number }
interface Group { a: number; b: number; ids: number[] }
interface Band { mid: number; slope: number; xh: number; ids: number[]; groups: Group[]; ink: number }

/** Ink = clearly different from the paper (its most common brightness), long straight rules and frames taken out. */
function inkOf(img: Raster, maxRun: number) {
  const { width: W, height: H, data } = img, N = W * H, dark = new Uint8Array(N), hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) hist[dark[i] = lum(data, i * 4)]++;
  let paper = 0;
  for (let v = 1; v < 256; v++) if (hist[v] > hist[paper]) paper = v;
  const ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) { dark[i] = Math.abs(dark[i] - paper); if (dark[i] > 75) ink[i] = 1; }
  for (let y = 0; y < H; y++) for (let x = 0, run = 0; x <= W; x++) {
    if (x < W && ink[y * W + x]) run++;
    else { if (run > maxRun) ink.fill(0, y * W + x - run, y * W + x); run = 0; }
  }
  return { dark, ink };
}

/** Where the lines run: the rows in which the small letters pile up, each with its own slight slope. Finds too many rather than too few. */
function findBands(ink: Uint8Array, W: number, H: number, blobs: Blob[], xh: number, pitch: number): Band[] {
  // turn of the whole page: the angle at which the rows are the most uneven
  const px: number[] = [];
  for (let i = 0; i < ink.length; i += 7) if (ink[i]) px.push(i);
  let turn = 0, best = -1;
  for (let t = -0.04; t <= 0.0401; t += 0.004) {
    const rows = new Float64Array(H + 400);
    for (const i of px) rows[Math.round(((i / W) | 0) - t * ((i % W) - W / 2)) + 200]++;
    let v = 0;
    for (let y = 1; y < rows.length; y++) v += (rows[y] + rows[y - 1]) ** 2;
    if (v > best * 1.01) { best = v; turn = t; }
  }
  const rows = new Float64Array(H), r = Math.round(xh / 2);
  for (const i of px) { const y = Math.round(((i / W) | 0) - turn * ((i % W) - W / 2)); if (y >= 0 && y < H) rows[y]++; }
  const sum = rows.map((_, y) => { let s = 0; for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) s += rows[k]; return s; });
  const order = [...sum.keys()].filter((y) => sum[y] > (0.25 * xh * xh) / 7).sort((a, b) => sum[b] - sum[a]), peaks: number[] = [];
  for (const y of order) if (peaks.every((p) => Math.abs(p - y) > Math.max(1.5 * xh, 0.6 * pitch))) peaks.push(y);
  const bands: Band[] = peaks.sort((a, b) => a - b).map((y) => ({ mid: y - (turn * W) / 2, slope: turn, xh, ids: [], groups: [], ink: 0 }));
  if (!bands.length) return [];
  const big = blobs.map((_, i) => i).filter((i) => { const b = blobs[i]; return b.y1 - b.y0 + 1 >= 0.5 * xh && !drawing(b, xh); });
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
const away = (l: Band, x: number, y: number) => Math.abs(l.mid + l.slope * x - y);
const near = (bands: Band[], b: Blob) => bands.reduce((m, l) => (away(l, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) < away(m, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2) ? l : m));

/** Blobs of a line left to right; what overlaps in the zone of the small letters is one group (a letter, or a joined-up word). */
function group(band: Band, blobs: Blob[], labels: Int32Array, W: number, shear: number) {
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
    if (g && s.a <= g.b + 1) { g.b = Math.max(g.b, s.b); g.ids.push(s.id); } else band.groups.push({ a: s.a, b: s.b, ids: [s.id] });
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
      if (t === null && D[k - 1][j] + 0.5 < D[k][j]) { D[k][j] = D[k - 1][j] + 0.5; from[k][j] = j; skip[k][j] = 0; }
      for (let q = j - 1, inner = 0; q >= 0; q--) {
        const w = g[j - 1].b - g[q].a;
        if (q < j - 1) inner += Math.max(0, (g[q + 1].a - g[q].b) / xh - 0.35) ** 2 * 12;
        if (w > (t === null ? 14 * xh : 2 * e + 1.2 * xh)) break;
        if (D[k - 1][q] >= INF) continue;
        const gap = q ? (g[q].a - g[q - 1].b) / xh : 1;
        const fit = t === null ? 1 : Math.min(CAP, ((w - e) / (0.22 * e + 0.35 * xh)) ** 2 + inner);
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
function assign(bands: Band[], lines: Line[], f: number, keep = 40) {
  const text = lines.flat(), starts = new Set([0]);
  lines.reduce((n, l) => { starts.add(n + l.length); return n + l.length; }, 0);
  const wide = text.map((w) => (w === null ? 3 : [...w].reduce((s, c) => s + roughWidth(c) + 0.12, -0.12)));
  const T = text.length, brk = (p: number) => (starts.has(p) ? 0 : 2), inkRef = median(bands.map((b) => b.ink));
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

/** Finds every transcribed word on the page. Words whose ink does not fit the text are left out. */
export function cutPage(img: Raster, pxPerMm: number, lines: Line[], page = 1): PageCut {
  const { width: W, height: H } = img, wanted = lines.flat().filter(Boolean).length;
  const measured = measureLines(img, pxPerMm), none = { words: [], wanted, xh: 0 };
  let xh = measured.length ? median(measured.map((l) => l.xh)) * pxPerMm : 2.6 * pxPerMm;
  const steps = measured.slice(1).map((l, i) => (l.baseline - measured[i].baseline) * pxPerMm), pitch = steps.length > 1 ? Math.min(6 * xh, median(steps)) : 0;
  const { dark, ink } = inkOf(img, 3.2 * xh);
  const { labels, comps: blobs } = components(ink, W, H);
  const bands = findBands(ink, W, H, blobs, xh, pitch);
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
  for (const b of bands) { b.xh = zone(b, blobs, labels, W, xh); group(b, blobs, labels, W, shear); }
  const live = bands.filter((b) => b.groups.length);
  if (!live.length) return none;

  // the writer's width: try a few, then take what the placed words really measure
  let run = [0.75, 1, 1.3].map((f) => ({ f, ...assign(live, lines, f, 15) })).reduce((a, b) => (b.cost < a.cost ? b : a));
  for (let round = 0; round < 2; round++) {
    const ratio = run.placed.filter((p) => run.wide[p.word] > 2.5).map((p) => { const b = live[p.band]; return (b.groups[p.range[1] - 1]?.b - b.groups[p.range[0]]?.a) / (run.wide[p.word] * b.xh); }).filter((r) => r > 0);
    const f = ratio.length > 5 ? Math.max(0.4, Math.min(2.2, median(ratio))) : run.f;
    const again = { f, ...assign(live, lines, f) };
    if (again.cost <= run.cost || round === 0) run = again;
  }

  const text = lines.flat(), out: Word[] = [], taken = new Set(run.placed.flatMap(({ band, range }) => Array.from({ length: range[1] - range[0] }, (_, i) => `${band}/${range[0] + i}`)));
  for (const { band, word, range } of run.placed) {
    const t = text[word], b = live[band];
    if (!t || range[0] === range[1]) continue;
    // a full stop or colon often stands a little apart and is so small that the word fits without it, too
    for (let j = range[1], n = 0; /[.,:;!?]$/.test(t) && n < 2 && j < b.groups.length && !taken.has(`${band}/${j}`); j++, n++) {
      const g = b.groups[j];
      if (g.a - b.groups[j - 1].b > 0.9 * b.xh || g.ids.some((id) => Math.max(blobs[id].x1 - blobs[id].x0, blobs[id].y1 - blobs[id].y0) > 0.6 * b.xh)) break;
      range[1] = j + 1;
    }
    const ids = new Set(b.groups.slice(...range).flatMap((g) => g.ids));
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (const id of ids) { const c = blobs[id]; x0 = Math.min(x0, c.x0); x1 = Math.max(x1, c.x1); y0 = Math.min(y0, c.y0); y1 = Math.max(y1, c.y1); }
    x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(W - 1, x1 + 2); y1 = Math.min(H - 1, y1 + 2);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, alpha = new Uint8Array(w * h), deep = new Uint32Array(256);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y + y0) * W + x + x0; if (ids.has(labels[p])) deep[dark[p]]++; }
    let pen = 255, n = 0;
    for (const all = deep.reduce((s, v) => s + v, 0); pen > 76 && n < 0.3 * all; pen--) n += deep[pen]; // how dark this pen is: a green one is no fainter than a black one
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y + y0) * W + x + x0;
      // the word's own ink and the soft edge around it, nothing of its neighbours
      const mine = ids.has(labels[p]) || (labels[p] < 0 && ((x > 0 && ids.has(labels[p - 1])) || (x < w - 1 && ids.has(labels[p + 1])) || (y > 0 && ids.has(labels[p - W])) || (y < h - 1 && ids.has(labels[p + W]))));
      if (mine) alpha[y * w + x] = Math.max(0, Math.min(255, ((dark[p] - 0.2 * pen) / (0.65 * pen)) * 255));
    }
    out.push({ text: [...t], page, line: band, nr: word, x: x0, y: y0, w, h, alpha, mid: b.mid + b.slope * x0 - y0, slope: b.slope, xh: b.xh, shear });
  }
  return { words: out, wanted, xh };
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
