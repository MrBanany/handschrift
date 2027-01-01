import { components } from '../segmentation/analyze';
import { lum, type Raster } from '../segmentation/register';

/** A place to write in, mm from the top left of the page. rows > 0: writing lines, evenly spaced, the last one is the bottom edge. 0: a box without lines. */
export interface Spot { x: number; y: number; w: number; h: number; rows: number }
/** A horizontal line on the page (mm). */
export interface Rule { x0: number; x1: number; y: number }
export interface Found { spots: Spot[]; rules: Rule[]; slope: number; /** Is anything printed in this part of the page (mm)? */ busy(x: number, y: number, w: number, h: number): boolean }

interface Seg { x0: number; x1: number; y0: number; y1: number; area: number; slope: number } // px; x runs along the line
interface Cell { x: number; y: number; w: number; h: number }

const RES = 5; // px per mm the search works at
const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;

/** Running extreme over 2r + 1 pixels along one direction. */
function spread(a: Uint8Array, W: number, H: number, r: number, along: boolean, pick: (a: number, b: number) => number) {
  const out = new Uint8Array(a.length), step = along ? 1 : W, n = along ? W : H;
  for (let o = 0; o < (along ? H : W); o++) for (let i = 0; i < n; i++) {
    const p = along ? o * W + i : i * W + o;
    let v = a[p];
    for (let k = Math.max(-r, -i); k <= Math.min(r, n - 1 - i); k++) v = pick(v, a[p + k * step]);
    out[p] = v;
  }
  return out;
}

/** Everything thin and darker than what is right around it: print and lines, on white paper, in a shaded box or in the shadow on a photo. */
function inkOf(img: Raster, f: number) {
  const W = Math.floor(img.width / f), H = Math.floor(img.height / f), g = new Uint8Array(W * H).fill(255), hist = new Uint32Array(256);
  for (let y = 0; y < H * f; y++) for (let x = 0; x < W * f; x++) { // the darkest pixel counts: a hairline must not fade away
    const p = ((y / f) | 0) * W + ((x / f) | 0), v = lum(img.data, (y * img.width + x) * 4) | 0;
    if (v < g[p]) g[p] = v;
  }
  for (const v of g) hist[v]++;
  const most = hist.indexOf(Math.max(...hist)), clean = hist[most] > 0.4 * g.length; // drawn by a program, not photographed: no noise
  const r = Math.round(0.9 * RES), up = (a: number, b: number) => Math.max(a, b), down = (a: number, b: number) => Math.min(a, b);
  let bg = spread(spread(g, W, H, r, true, up), W, H, r, false, up);
  bg = spread(spread(bg, W, H, r, true, down), W, H, r, false, down);
  const dark = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) dark[bg[i] - g[i]]++;
  let grain = 0; // of the photo: how dark most of the bare paper gets
  for (let n = dark[0]; n < 0.8 * g.length; n += dark[++grain]);
  const ink = new Uint8Array(W * H), least = clean ? 18 : Math.min(34, Math.max(26, 6 * grain)); // the finer the photo, the fainter the squares that can be read
  for (let i = 0; i < ink.length; i++) if (bg[i] - g[i] > least) ink[i] = 1;
  return { W, H, g, bg, ink, paper: most };
}

/** Straight lines along the rows, at least `len` long; a slight tilt (photo) is followed from row to row. */
function segments(ink: Uint8Array, W: number, H: number, run: number, len: number): Seg[] {
  interface Sum extends Seg { n: number; sx: number; sy: number; sxx: number; sxy: number; to?: Sum }
  const root = (s: Sum): Sum => { while (s.to) s = s.to; return s; };
  const all: Sum[] = [];
  let before: { a: number; b: number; s: Sum }[] = [];
  for (let y = 0; y < H; y++) {
    const now: typeof before = [];
    for (let x = 0, a = -1; x <= W; x++) {
      if (x < W && ink[y * W + x]) { if (a < 0) a = x; continue; }
      if (a >= 0 && x - a >= run) {
        const n = x - a, m = (a + x - 1) / 2;
        const s: Sum = { x0: a, x1: x, y0: y, y1: y + 1, area: n, slope: 0, n, sx: n * m, sy: n * y, sxx: n * m * m + (n ** 3) / 12, sxy: n * m * y };
        all.push(s);
        for (const q of before) if (q.a <= x + 1 && q.b >= a - 1) {
          const t = root(q.s), u = root(s);
          if (t === u) continue;
          t.x0 = Math.min(t.x0, u.x0); t.x1 = Math.max(t.x1, u.x1); t.y0 = Math.min(t.y0, u.y0); t.y1 = Math.max(t.y1, u.y1);
          for (const k of ['area', 'n', 'sx', 'sy', 'sxx', 'sxy'] as const) t[k] += u[k];
          u.to = t;
        }
        now.push({ a, b: x, s });
      }
      a = -1;
    }
    before = now;
  }
  const out = all.filter((s) => !s.to).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0), gone = new Set<Sum>();
  // "____" has a hair of white between the signs in some fonts
  for (let again = true; again;) {
    again = false;
    for (const s of out) if (!gone.has(s)) for (const t of out) {
      if (t === s || gone.has(t) || t.y0 > s.y1 + 1 || t.y1 < s.y0 - 1 || t.x0 < s.x1 || t.x0 - s.x1 > 0.7 * RES) continue;
      s.x1 = t.x1; s.y0 = Math.min(s.y0, t.y0); s.y1 = Math.max(s.y1, t.y1); s.area += t.area;
      gone.add(t); again = true;
    }
  }
  return out.filter((s) => !gone.has(s) && s.x1 - s.x0 >= len && s.area / (s.x1 - s.x0) < 1.4 * RES)
    .map((s) => { const d = s.n * s.sxx - s.sx * s.sx; return { x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, area: s.area, slope: d ? (s.n * s.sxy - s.sx * s.sy) / d : 0 }; });
}

const turned = (a: Uint8Array, W: number, H: number) => { const out = new Uint8Array(a.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[x * H + y] = a[y * W + x]; return out; };

/** ". . . ." and "- - - -": small marks in a row, evenly spaced, at least five of them. */
function dotted(ink: Uint8Array, W: number, H: number): Seg[] {
  const dots = components(ink, W, H).comps.filter((c) => c.y1 - c.y0 < 0.9 * RES && c.x1 - c.x0 < 5.5 * RES).sort((a, b) => a.x0 - b.x0), used = new Set<typeof dots[0]>(), out: Seg[] = [];
  const mid = (c: typeof dots[0]) => (c.y0 + c.y1) / 2;
  for (let i = 0; i < dots.length; i++) {
    if (used.has(dots[i])) continue;
    const row = [dots[i]];
    for (let j = i + 1; j < dots.length; j++) {
      const a = row[row.length - 1], b = dots[j], gap = b.x0 - a.x1;
      if (gap > 2.8 * RES) break;
      if (gap > 0 && !used.has(b) && near(mid(a), mid(b), 0.3 * RES)) row.push(b);
    }
    const gaps = row.slice(1).map((b, k) => b.x0 - row[k].x1).sort((a, b) => a - b), x0 = row[0].x0, x1 = row[row.length - 1].x1 + 1;
    if (row.length < 5 || x1 - x0 < 7 * RES || gaps[Math.floor(0.9 * (gaps.length - 1))] - gaps[Math.floor(0.1 * gaps.length)] > 0.9 * RES) continue;
    row.forEach((c) => used.add(c));
    out.push({ x0, x1, y0: Math.min(...row.map((c) => c.y0)), y1: Math.max(...row.map((c) => c.y1)) + 1, area: x1 - x0, slope: 0 });
  }
  return out;
}

/** Finds the places a worksheet leaves for answers: writing lines, "____", "....", empty boxes and table cells. Everything it misses can be added by hand. */
export function detect(img: Raster, pxPerMm: number): Found {
  const f = Math.max(1, Math.round(pxPerMm / RES)), k = pxPerMm / f, mm = (px: number) => px / k; // px of the small picture per mm
  const { W, H, g, bg, ink, paper } = inkOf(img, f);
  const count = (x0: number, y0: number, x1: number, y1: number) => {
    let n = 0;
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, x1); x++) n += ink[y * W + x];
    return n;
  };
  const busy = (x: number, y: number, w: number, h: number) => x < 1 || y < 1 || x + w > mm(W) - 1 || y + h > mm(H) - 1 || count(x * k, y * k, (x + w) * k, (y + h) * k) > 1;

  const hs = segments(ink, W, H, Math.round(2.2 * k), 2.4 * k), vs = segments(turned(ink, W, H), H, W, Math.round(1.8 * k), 2.4 * k); // vs: x and y swapped
  const long = hs.filter((s) => s.x1 - s.x0 > 30 * k).map((s) => s.slope).sort((a, b) => a - b), slope = long.length ? long[long.length >> 1] : 0;

  // on a blurred photo the tops of a short printed word run into one short "line": thick, and with the letters going on below
  const word = (s: Seg) => {
    if (s.x1 - s.x0 >= 20 * k || s.y1 - s.y0 <= k) return false;
    let n = 0;
    for (let x = s.x0; x < s.x1; x++) if (count(x, s.y1 + 0.4 * k, x + 1, s.y1 + 2.4 * k)) n++;
    return n > 0.15 * (s.x1 - s.x0);
  };

  // ---------- boxes and table cells: white areas with a straight line on every side ----------
  const wall = new Uint8Array(W * H), put = (x0: number, y0: number, x1: number, y1: number) => { for (let y = Math.max(0, y0 - 1); y < Math.min(H, y1 + 1); y++) wall.fill(1, y * W + Math.max(0, x0 - 1), y * W + Math.min(W, x1 + 1)); };
  for (const s of hs) put(s.x0, s.y0, s.x1, s.y1);
  for (const s of vs) put(s.y0, s.x0, s.y1, s.x1);
  // a shaded header cell ends where its shade does, with or without a line
  const step = new Uint8Array(W * H), side = new Uint8Array(W * H);
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) { const i = y * W + x; if (Math.abs(bg[i] - bg[i - W]) > 25) step[i] = 1; if (Math.abs(bg[i] - bg[i - 1]) > 25) side[i] = 1; }
  for (const s of segments(step, W, H, 4 * k, 8 * k)) put(s.x0, s.y0, s.x1, s.y1);
  for (const s of segments(turned(side, W, H), H, W, 3 * k, 4 * k)) put(s.y0, s.x0, s.y1, s.x1);
  const rects: Cell[] = [], open: Cell[] = [], after: [Cell, Cell][] = [];
  for (const c of components(wall.map((v) => 1 - v), W, H).comps) {
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, tick = w < 5 * k && h < 5 * k;
    if (c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1 || c.size < (tick ? 0.92 : 0.85) * w * h) continue;
    if (tick ? w < 1.8 * k || h < 1.7 * k || !near(w, h, 0.8 * k) : w < 4 * k || h < 3.4 * k) continue;
    const cell = { x: c.x0, y: c.y0, w, h };
    rects.push(cell);
    // a dark header cell with white print looks empty too
    const tones: number[] = [];
    for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) tones.push(g[Math.round(c.y0 + (h * i) / 10) * W + Math.round(c.x0 + (w * j) / 10)]);
    if (tones.sort((a, b) => a - b)[40] < 0.8 * paper) continue;
    const in_ = tick ? 1 : 0.6 * k, [x0, y0, x1, y1] = [c.x0 + in_, c.y0 + in_, c.x1 - in_, c.y1 - in_];
    if (count(x0, y0, x1, y1) <= 2) { open.push(cell); continue; }
    if (tick || hs.some((s) => s.x1 - s.x0 > 12 * k && s.x0 > x0 && s.x1 < x1 && s.y0 > y0 && s.y1 < y1 && !word(s))) continue; // lines to write on inside: they are fields of their own
    // some print in it ("Rechnung:", "x ="): what is left below or to the right of it
    let low = y0, right = x0;
    for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) if (ink[y * W + x]) { low = y; if (x > right) right = x; }
    if (c.y1 - low > Math.max(10 * k, 0.45 * h)) open.push({ x: c.x0, w, y: Math.round(low + k), h: Math.round(c.y1 - low - k) });
    else if (h < 15 * k && c.x1 - right > Math.max(12 * k, 0.45 * w)) after.push([cell, { y: c.y0, h, x: Math.round(right + k), w: Math.round(c.x1 - right - k) }]);
  }
  const spots: Spot[] = [], add = (x: number, y: number, w: number, h: number, rows: number) => spots.push({ x: mm(x), y: mm(y), w: mm(w), h: mm(h), rows });
  const touch = 1.2 * k, beside = (a: Cell, b: Cell) => near(a.y, b.y, touch) && near(a.h, b.h, touch) && (near(a.x + a.w, b.x, touch) || near(b.x + b.w, a.x, touch));
  const under = (a: Cell, b: Cell) => near(a.x, b.x, touch) && near(a.w, b.w, touch) && near(a.y + a.h, b.y, touch);
  // "x = " in a box of its own waits for an answer, "Madrid" in a table does not
  for (const [cell, rest] of after) if (!rects.some((r) => r !== cell && (beside(r, cell) || under(r, cell) || under(cell, r)))) open.push(rest);
  const taken = new Set<Cell>();
  // squared paper: one field, written on every second line like in an exercise book
  const small = open.filter((c) => c.w < 7 * k && c.h < 7 * k && c.w > 3 * k && near(c.w, c.h, 0.8 * k)), seen = new Set<Cell>();
  for (const first of small) {
    if (seen.has(first)) continue;
    const group = [first];
    seen.add(first);
    for (const a of group) for (const b of small) if (!seen.has(b) && (beside(a, b) || under(a, b) || under(b, a))) { seen.add(b); group.push(b); }
    if (group.length < 24) continue; // single digits in squares of their own
    const x0 = Math.min(...group.map((c) => c.x)), x1 = Math.max(...group.map((c) => c.x + c.w)), y0 = Math.min(...group.map((c) => c.y)), y1 = Math.max(...group.map((c) => c.y + c.h));
    const down = Math.round((y1 - y0) / Math.min(...group.map((c) => c.y - y0).filter((d) => d > k))), rows = Math.floor(down / 2);
    if (!(rows >= 1)) continue; // one long row of squares, a letter in each
    group.forEach((c) => taken.add(c));
    const h = (rows * 2 * (y1 - y0)) / down;
    add(x0, y1 - h, x1 - x0, h, rows);
  }
  for (const c of open) {
    if (taken.has(c)) continue;
    const stack = [c];
    if (c.h < 13 * k && c.h > 4.5 * k) for (let n: Cell | undefined = c; n; ) { n = open.find((b) => !taken.has(b) && under(stack[stack.length - 1], b) && near(b.h, c.h, touch)); if (n) stack.push(n); }
    stack.forEach((b) => taken.add(b));
    // a frame with lines across it is one answer; cells of a real table stay apart
    if (stack.length > 1 && !stack.some((b) => rects.some((r) => r !== b && beside(r, b)))) { const end = stack[stack.length - 1]; add(c.x, c.y, c.w, end.y + end.h - c.y, stack.length); } else stack.forEach((b) => add(b.x, b.y, b.w, b.h, 0));
  }

  // ---------- lines to write on ----------
  const lines = [...hs.filter((s) => s.x1 - s.x0 >= 5.5 * k), ...dotted(ink, W, H)].filter((s) => !vs.some((v) => v.x1 - v.x0 > 5 * k && v.y1 > s.x0 - 0.7 * k && v.y0 < s.x1 + 0.7 * k && v.x0 < s.y1 + 0.7 * k && v.x1 > s.y0 - 0.7 * k));
  interface Blank { x0: number; x1: number; y: number; up: number; label: boolean; tail: boolean }
  const blanks: Blank[] = [];
  for (const s of lines) {
    const len = s.x1 - s.x0, y = s.y0;
    if (word(s)) continue;
    let below = 0; // print right under it: not a line but the tops of bold letters
    for (let x = s.x0; x < s.x1; x++) if (count(x, s.y1 + 0.4 * k, x + 1, s.y1 + 1.3 * k)) below++;
    if (below > 0.35 * len && (below < 0.97 * len || len < 15 * k)) continue; // all the way along: a second line, the one under the page's header
    if (len > 0.6 * W && (y < 0.07 * H || y > 0.94 * H)) continue; // the line below a page's header or above its footer
    const free: [number, number][] = [];
    for (let x = s.x0, a = -1; x <= s.x1; x++) {
      if (x < s.x1 && !count(x - 2, y - 3.2 * k, x + 3, y - 0.5 * k)) { if (a < 0) a = x; continue; }
      if (a >= 0) free.push([a, x]);
      a = -1;
    }
    const best = free.sort((a, b) => b[1] - b[0] - a[1] + a[0])[0];
    if (!best) continue;
    const [a, b] = best;
    if (b - a < 5 * k || (b - a < 0.8 * len && (b - a < 0.4 * len || len < 25 * k || (a > s.x0 && b < s.x1)))) continue; // print on it: a heading, a sum, a fraction
    let up = 0.5 * k;
    while (up < 14 * k && y - up > 0 && count(a + k, y - up - 1, b - k, y - up) < 2) up++;
    if (up < 3.2 * k) continue;
    blanks.push({ x0: a, x1: b, y, up, label: count(a - 9 * k, y - 4 * k, a - 0.5 * k, y + 0.3 * k) > 2, tail: count(b + 0.4 * k, y - 4 * k, b + 9 * k, y + 0.3 * k) > 2 });
  }
  const left = new Set(blanks.sort((a, b) => a.y - b.y));
  for (const first of blanks) {
    if (!left.delete(first)) continue;
    const group = [first];
    for (;;) {
      const a = group[group.length - 1], pitch = group.length > 1 ? (a.y - first.y) / (group.length - 1) : 0;
      // the next line down: same left edge, nothing between them, no "b)" in front of it, and not two gaps in a text that goes on behind both
      const b = [...left].find((q) => q.y - a.y > 4 * k && q.y - a.y < 15 * k && near(q.x0, a.x0, 2.5 * k) && q.x1 < first.x1 + 2.5 * k && q.x1 - q.x0 > 0.5 * (first.x1 - first.x0)
        && !q.label && !(a.tail && q.tail) && (near(q.up, q.y - a.y, 1.6 * k) || q.up >= 14 * k) && (!pitch || near(q.y - a.y, pitch, 0.15 * pitch)));
      if (!b) break;
      left.delete(b); group.push(b);
    }
    const n = group.length, end = group[n - 1], h = n > 1 ? (end.y - first.y) / (n - 1) : Math.min(first.up - 0.3 * k, 9 * k);
    add(first.x0, end.y - n * h, first.x1 - first.x0, n * h, n);
  }
  return { spots: order(spots), slope, busy, rules: lines.map((s) => ({ x0: mm(s.x0), x1: mm(s.x1), y: mm(s.y0) })) };
}

/** Reading order: row by row, left to right. */
export function order<T extends Spot>(spots: T[]): T[] {
  const rows: T[][] = [], end = (s: Spot) => s.y + (s.rows ? s.h / s.rows : Math.min(s.h, 8));
  for (const s of [...spots].sort((a, b) => end(a) - end(b))) { const row = rows[rows.length - 1]; if (row && end(s) - end(row[0]) < 4) row.push(s); else rows.push([s]); }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}
