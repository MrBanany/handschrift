import { components } from '../segmentation/analyze';
import { lum, type Raster } from '../segmentation/register';

/** A place to write in, mm from the top left of the page. rows > 0: writing lines, evenly spaced, the last one is the bottom edge. 0: a box without lines. squared: on squared paper, two squares to a line. choice: a form field that takes only one of these. */
export interface Spot { x: number; y: number; w: number; h: number; rows: number; squared?: boolean; choice?: string[] }
/** A horizontal line on the page (mm). */
export interface Rule { x0: number; x1: number; y: number }
export interface Found { spots: Spot[]; rules: Rule[]; slope: number; /** A photo or scan, not drawn by a program. */ grainy: boolean; /** Is anything printed in this part of the page (mm)? */ busy(x: number, y: number, w: number, h: number): boolean }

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
  if (!clean) { const { labels, comps } = components(ink, W, H); for (let i = 0; i < ink.length; i++) if (ink[i] && comps[labels[i]].size < 4) ink[i] = 0; } // dust
  const faint = new Uint8Array(W * H), low = 1.3 * grain + 3;
  if (!clean) for (let i = 0; i < ink.length; i++) if (bg[i] - g[i] > low) faint[i] = 1;
  return { W, H, g, bg, ink, paper: most, faint: clean ? null : faint };
}

/** On a photo a pale line is hardly darker than the grain, but it is so all the way along: runs of at least `len` pixels where most are a little darker. */
function withFaint(ink: Uint8Array, faint: Uint8Array | null, W: number, H: number, len: number) {
  if (!faint) return ink;
  const out = ink.slice(), R = 7, D = RES, thin = (i: number) => faint[i] && !faint[i - D * W] && !faint[i + D * W] ? 1 : 0; // paper on both sides: not a row through blurred words
  for (let y = 0; y < H; y++) for (let x = 0, n = 0, a = -1; x < W + R; x++) {
    if (x < W) n += thin(y * W + x);
    if (x > 2 * R) n -= thin(y * W + x - 2 * R - 1);
    const on = n >= 0.6 * (2 * R + 1) && x < W + R - 1;
    if (on) { if (a < 0) a = x - R; continue; }
    if (a >= 0 && x - R - a >= len) out.fill(1, y * W + Math.max(0, a), y * W + Math.min(W, x - R));
    a = -1;
  }
  return out;
}

/** Straight lines along the rows, at least `len` long; a slight tilt (photo) is followed from row to row. */
function segments(ink: Uint8Array, W: number, H: number, run: number, len: number): Seg[] {
  interface Sum extends Seg { run: [number, number, number]; n: number; sx: number; sy: number; sxx: number; sxy: number; to?: Sum }
  const root = (s: Sum): Sum => { while (s.to) s = s.to; return s; };
  const all: Sum[] = [];
  let before: { a: number; b: number; s: Sum }[] = [];
  for (let y = 0; y < H; y++) {
    const now: typeof before = [];
    for (let x = 0, a = -1; x <= W; x++) {
      if (x < W && ink[y * W + x]) { if (a < 0) a = x; continue; }
      if (a >= 0 && x - a >= run) {
        const n = x - a, m = (a + x - 1) / 2;
        const s: Sum = { x0: a, x1: x, y0: y, y1: y + 1, area: n, slope: 0, run: [a, x, y], n, sx: n * m, sy: n * y, sxx: n * m * m + (n ** 3) / 12, sxy: n * m * y };
        all.push(s);
        for (const q of before) if (q.a <= x + 1 && q.b >= a - 1) {
          const t = root(q.s), u = root(s);
          if (t === u) continue;
          t.x0 = Math.min(t.x0, u.x0); t.x1 = Math.max(t.x1, u.x1); t.y0 = Math.min(t.y0, u.y0); t.y1 = Math.max(t.y1, u.y1);
          for (const k of ['area', 'n', 'sx', 'sy', 'sxx', 'sxy'] as const) t[k] += u[k];
          if (u.run[1] - u.run[0] > t.run[1] - t.run[0]) t.run = u.run;
          u.to = t;
        }
        now.push({ a, b: x, s });
      }
      a = -1;
    }
    before = now;
  }
  for (const s of all) if (!s.to && s.y1 - s.y0 > 1.4 * RES && s.run[1] - s.run[0] > Math.max(len, 0.35 * (s.x1 - s.x0))) { // the line to a part of a picture runs into the one to write on
    const [a, b, y] = s.run;
    Object.assign(s, { x0: a, x1: b, y0: y, y1: y + 1, area: b - a, n: 0, sxx: 0, sx: 0 });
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
  const { W, H, g, bg, ink, paper, faint } = inkOf(img, f);
  const count = (x0: number, y0: number, x1: number, y1: number, of = ink) => {
    let n = 0;
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(H, y1); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, x1); x++) n += of[y * W + x];
    return n;
  };
  const busy = (x: number, y: number, w: number, h: number) => x < 1 || y < 1 || x + w > mm(W) - 1 || y + h > mm(H) - 1 || count(x * k, y * k, (x + w) * k, (y + h) * k) > 1;

  const flat = withFaint(ink, faint, W, H, 12 * k), tall = withFaint(turned(ink, W, H), faint && turned(faint, W, H), H, W, 12 * k);
  const hs = segments(flat, W, H, Math.round(2.2 * k), 2.4 * k), vs = segments(tall, H, W, Math.round(1.8 * k), 2.4 * k); // vs: x and y swapped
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
  // round corners: the straight edge goes on as a curve at both ends, to the same side
  const bend = (x: number, dir: number, s: Seg) => { // which way the ink goes on from the end of the line: -1 up, 1 down, 0 not at all
    const from = dir < 0 ? s.y0 : s.y1 - 1;
    let y = (s.y0 + s.y1 - 1) / 2;
    for (let d = 0; d < 2.2 * k; d++) {
      const at = [0, -1, 1, -2, 2, -3, 3].map((o) => Math.round(y) + o).find((q) => q >= 0 && q < H && x + dir * d >= 0 && x + dir * d < W && ink[q * W + x + dir * d]);
      if (at === undefined) break;
      y = at;
    }
    return Math.abs(y - from) > 0.3 * k ? Math.sign(y - from) : 0;
  };
  const curved = new Set(hs.filter((s) => s.x1 - s.x0 > 1.5 * k && bend(s.x0 - 1, -1, s) * bend(s.x1, 1, s) > 0 && !vs.some((v) => v.x1 - v.x0 > 3 * k && v.x0 < s.y1 + k && v.x1 > s.y0 - k && (near(v.y0, s.x0, k) || near(v.y1, s.x1, k)))));
  const marks = curved.size ? components(ink, W, H).labels : null, round = new Uint8Array(W * H);
  for (const s of curved) if (s.x1 - s.x0 > 12 * k) for (const a of [s.x0 - 8 * k, s.x1]) {
    const own = new Set(Array.from({ length: s.y1 - s.y0 }, (_, i) => marks![(s.y0 + i) * W + (a < s.x0 ? s.x0 : s.x1 - 1)])); // the frame itself, not a word in its corner
    own.delete(-1);
    for (let y = Math.max(0, Math.round(s.y0 - 8 * k)); y < Math.min(H, s.y1 + 8 * k); y++) for (let x = Math.max(0, Math.round(a)); x < Math.min(W, a + 8 * k); x++) if (own.has(marks![y * W + x])) { put(x, y, x + 1, y + 1); round[y * W + x] = 1; }
  }
  const print = ink.map((v, i) => (round[i] ? 0 : v));
  // a shaded header cell ends where its shade does, with or without a line
  const step = new Uint8Array(W * H), side = new Uint8Array(W * H);
  for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) { const i = y * W + x; if (Math.abs(bg[i] - bg[i - W]) > 25) step[i] = 1; if (Math.abs(bg[i] - bg[i - 1]) > 25) side[i] = 1; }
  for (const s of segments(step, W, H, 4 * k, 8 * k)) put(s.x0, s.y0, s.x1, s.y1);
  for (const s of segments(turned(side, W, H), H, W, 3 * k, 4 * k)) put(s.y0, s.x0, s.y1, s.x1);
  const rects: Cell[] = [], open: Cell[] = [], after: [Cell, Cell][] = [], toneOf = new Map<Cell, number>(), shaded = new Set<Cell>();
  for (const c of components(wall.map((v) => 1 - v), W, H).comps) {
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, tick = w < 5 * k && h < 5 * k;
    if (c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1 || c.size < (tick ? 0.92 : 0.85) * w * h) continue;
    if (tick ? w < 1.8 * k || h < 1.7 * k || !near(w, h, 0.8 * k) : w < 4 * k || h < 3.4 * k) continue;
    const cell = { x: c.x0, y: c.y0, w, h };
    rects.push(cell);
    // a dark header cell with white print looks empty too
    const tones: number[] = [];
    for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) tones.push(g[Math.round(c.y0 + (h * i) / 10) * W + Math.round(c.x0 + (w * j) / 10)]);
    const tone = tones.sort((a, b) => a - b)[40];
    toneOf.set(cell, tone);
    if (tone < (faint ? 0.6 : 0.8) * paper) continue;
    if (!faint && tone < 0.96 * paper) shaded.add(cell);
    const in_ = tick ? 1 : 0.6 * k, [x0, y0, x1, y1] = [c.x0 + in_, c.y0 + in_, c.x1 - in_, c.y1 - in_];
    if (count(x0, y0, x1, y1, print) <= 2) { open.push(cell); continue; }
    if (tick || hs.some((s) => s.x1 - s.x0 > 12 * k && s.x0 > x0 && s.x1 < x1 && s.y0 > y0 && s.y1 < y1 && !word(s))) continue; // lines to write on inside: they are fields of their own
    // some print in it ("Rechnung:", "x ="): what is left below or to the right of it
    let low = y0, right = x0;
    for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) if (print[y * W + x]) { low = y; if (x > right) right = x; }
    if (w < 15 * k && near(w, h, 2.5 * k) && right < c.x0 + 0.45 * w && low < c.y0 + 0.42 * h) { open.push(cell); continue; } // only the small number of a word puzzle in its corner
    if (c.y1 - low > Math.max(10 * k, (shaded.has(cell) ? 0.65 : 0.45) * h)) open.push({ x: c.x0, w, y: Math.round(low + k), h: Math.round(c.y1 - low - k) });
    else if (h < 15 * k && c.x1 - right > Math.max(12 * k, 0.45 * w)) after.push([cell, { y: c.y0, h, x: Math.round(right + k), w: Math.round(c.x1 - right - k) }]);
  }
  const spots: Spot[] = [], add = (x: number, y: number, w: number, h: number, rows: number) => spots.push({ x: mm(x), y: mm(y), w: mm(w), h: mm(h), rows });
  const touch = (faint ? 2.4 : 1.2) * k, beside = (a: Cell, b: Cell) => near(a.y, b.y, touch) && near(a.h, b.h, touch) && (near(a.x + a.w, b.x, touch) || near(b.x + b.w, a.x, touch));
  const under = (a: Cell, b: Cell) => near(a.x, b.x, touch) && near(a.w, b.w, touch) && near(a.y + a.h, b.y, touch);
  // "x = " in a box of its own waits for an answer, "Madrid" in a table does not
  for (const [cell, rest] of after) if (!rects.some((r) => r !== cell && r.x < cell.x + cell.w + touch && r.x + r.w > cell.x - touch && r.y < cell.y + cell.h + touch && r.y + r.h > cell.y - touch)) open.push(rest);
  const taken = new Set<Cell>();
  for (const c of open) { // the empty corner of a table with a shaded head and side; the bars of a diagram
    const right = rects.find((r) => r.x > c.x && beside(c, r)), low = rects.find((r) => under(c, r)), inner = low && rects.find((r) => r.x > low.x && beside(low, r)), bars = open.filter((b) => near(b.w, c.w, touch) && near(b.y + b.h, c.y + c.h, touch));
    if (right && low && inner && [c, right, low].every((q) => toneOf.get(q)! < 0.95 * toneOf.get(inner)!) && !rects.some((r) => under(r, c) || (r.x < c.x && beside(r, c)))) taken.add(c);
    if (bars.length > 2 && bars.filter((b) => !near(b.h, c.h, touch)).length > 1) taken.add(c);
  }
  // a bar chart: filled bars standing apart on one line, not all equally high. What its grid encloses is no box to write in
  for (const a of rects) {
    const bars = rects.filter((b) => toneOf.get(b)! < 0.85 * paper && near(b.w, a.w, touch) && near(b.y + b.h, a.y + a.h, touch)).sort((p, q) => p.x - q.x), low = a.y + a.h, top = Math.min(...bars.map((b) => b.y)) - 15 * k;
    if (bars.length < 2 || bars.some((b, i) => i && b.x - bars[i - 1].x - b.w < 1.5 * k) || bars.filter((b) => !near(b.h, a.h, touch)).length < 1) continue;
    const axis = hs.filter((s) => near(s.y0, low, touch) && s.x0 <= bars[0].x + touch && s.x1 >= bars[bars.length - 1].x + a.w - touch)[0];
    if (axis) for (const c of open) if (c.y > top && c.y + c.h < low + touch && c.x > axis.x0 - touch && c.x + c.w < axis.x1 + touch) taken.add(c);
  }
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
    for (const c of open) if (c.x > x0 - touch && c.y > y0 - touch && c.x + c.w < x1 + touch && c.y + c.h < y1 + touch) taken.add(c); // two squares with a line too pale between them as well
    const line = Math.max(0, Math.min(...group.map((c) => c.y - y0).filter((d) => d > k)) - group[0].h) / 2, high = y1 - y0 + 2 * line, h = (rows * 2 * high) / down; // from the middle of the outer lines on, so that a square is a square
    add(x0 - line, y1 + line - h, x1 - x0 + 2 * line, h, rows);
    spots[spots.length - 1].squared = true;
  }
  for (const c of open) {
    if (taken.has(c)) continue;
    const stack = [c];
    if (c.h < 13 * k && c.h > 4.5 * k) for (let n: Cell | undefined = c; n; ) { n = open.find((b) => !taken.has(b) && under(stack[stack.length - 1], b) && near(b.h, c.h, touch)); if (n) stack.push(n); }
    stack.forEach((b) => taken.add(b));
    // a frame with lines across it is one answer; cells of a real table stay apart
    if (stack.length > 1 && !stack.some((b) => rects.some((r) => r !== b && beside(r, b)))) { const end = stack[stack.length - 1]; add(c.x, c.y, c.w, end.y + end.h - c.y, stack.length); } else stack.forEach((b) => add(b.x, b.y, b.w, b.h, 0));
  }

  // ---------- circles to tick: empty, on their own, at least two of a kind in a row or below each other ----------
  const rings = components(ink.map((v) => 1 - v), W, H).comps.map((c) => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1, size: c.size }))
    .filter((c) => c.w > 2.2 * k && c.w < 5.5 * k && near(c.w, c.h, 0.5 * k) && c.size > 0.68 * c.w * c.h && c.size < 0.9 * c.w * c.h
      && !count(c.x - 1.4 * k, c.y, c.x - 0.8 * k, c.y + c.h) && !count(c.x + c.w + 0.8 * k, c.y, c.x + c.w + 1.4 * k, c.y + c.h));
  for (const c of rings) if (!spots.some((s) => near(s.x * k, c.x, k) && near(s.y * k, c.y, k)) && rings.some((b) => b !== c && near(b.w, c.w, 0.5 * k) && (near(b.x, c.x, k) || near(b.y, c.y, k)))) add(c.x, c.y, c.w, c.h, 0);

  // ---------- ovals and speech bubbles: closed, empty, round all over ----------
  const inside = components(ink.map((v) => 1 - v), W, H);
  inside.comps.forEach((c, id) => {
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1, fill = c.size / (w * h);
    if (w < 18 * k || h < 10 * k || w > 0.9 * W || h > 0.5 * H || fill < 0.62 || c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1) return;
    let span = 0;
    for (let y = c.y0; y <= c.y1; y++) { let a = c.x0, b = c.x1; while (inside.labels[y * W + a] !== id) a++; while (inside.labels[y * W + b] !== id) b--; span += b - a + 1; }
    if (c.size < 0.985 * span) return; // something is printed in it
    const r = roomIn(c, (x, y) => inside.labels[y * W + x] === id), off = Math.abs(r.x + r.w / 2 - c.x0 - w / 2) > 0.08 * w || Math.abs(r.y + r.h / 2 - c.y0 - h / 2) > 0.14 * h; // off: a piece of a pie, a part of a drawing
    if (off || r.w * r.h < 0.42 * w * h || r.h < 7 * k || g[Math.round(r.y + r.h / 2) * W + Math.round(r.x + r.w / 2)] < (faint ? 0.6 : 0.8) * paper || spots.some((s) => s.x * k < r.x + r.w && (s.x + s.w) * k > r.x && s.y * k < r.y + r.h && (s.y + s.h) * k > r.y) || rects.some((q) => q.w * q.h > 0.8 * w * h && q.x < r.x + r.w && q.x + q.w > r.x && q.y < r.y + r.h && q.y + q.h > r.y)) return;
    add(r.x, r.y, r.w, r.h, 0);
  });

  // ---------- lines to write on ----------
  // part of something drawn (the outline of a map, a bubble, an oval): the ink goes on up or down at both ends
  const all = components(ink, W, H), drawn = (s: Seg) => {
    const mid = (s.x0 + s.x1) >> 1, id = Array.from({ length: s.y1 - s.y0 }, (_, i) => all.labels[(s.y0 + i) * W + mid]).find((l) => l >= 0), c = id !== undefined && all.comps[id];
    if (!c || c.y1 - c.y0 < 8 * k) return false;
    const on = (x0: number, x1: number) => { let n = 0; for (let y = Math.max(0, Math.round(s.y0 - 3 * k)); y < Math.min(H, s.y1 + 3 * k); y++) if (y < s.y0 - 0.3 * k || y >= s.y1 + 0.3 * k) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, x1); x++) if (all.labels[y * W + x] === id) n++; return n > 2; };
    return on(s.x0 - 5 * k, s.x0 + k) && on(s.x1 - k, s.x1 + 5 * k);
  };
  // drawn by a program a line to write on is level: of a slanted pointer that runs into one only the level part counts
  const level = (s: Seg): Seg => {
    if (faint || Math.abs(s.slope - slope) < 0.05) return s;
    let best = { ...s, x1: s.x0 };
    for (let y = s.y0; y < s.y1; y++) for (let x = s.x0, a = x; x <= s.x1; x++) if (x === s.x1 || !ink[y * W + x]) { if (x - a > best.x1 - best.x0) best = { ...s, x0: a, x1: x, y0: y, y1: y + 1, area: x - a }; a = x + 1; }
    return best;
  };
  const every = [...hs.map(level).filter((s) => s.x1 - s.x0 >= 5.5 * k && !curved.has(s) && !drawn(s)), ...dotted(ink, W, H).map((s) => ({ ...s, area: 0 }))].filter((s) => !vs.some((v) => v.x1 - v.x0 > 5 * k && v.y1 > s.x0 - 0.7 * k && v.y0 < s.x1 + 0.7 * k && v.x0 < s.y1 + 0.7 * k && v.x1 > s.y0 - 0.7 * k));
  // dots read as a line as well, a pale line with pieces of itself beside it: the longest counts
  const lines = every.filter((s, i) => !every.some((t, j) => t !== s && (t.x1 - t.x0 > s.x1 - s.x0 || (j < i && t.x1 - t.x0 === s.x1 - s.x0)) && Math.abs(t.y0 - s.y0) < 1.1 * k && Math.min(s.x1, t.x1) - Math.max(s.x0, t.x0) > 0.5 * (s.x1 - s.x0)));
  interface Blank { x0: number; x1: number; y: number; up: number; thick: number; label: boolean; tail: boolean; word: number; edge: boolean }
  const blanks: Blank[] = [], thick = (s: Seg) => s.area / (s.x1 - s.x0), ruled = (lines.filter((s) => s.x1 - s.x0 > 40 * k).length > 2 ? lines.filter((s) => s.x1 - s.x0 > 40 * k) : lines).map(thick).filter(Boolean).sort((a, b) => a - b), usual = ruled[ruled.length >> 1] ?? 0;
  const words = ink.slice(); // without the lines: those of the next column may lie at other heights
  for (const s of lines) for (let y = s.y0; y < s.y1; y++) words.fill(0, y * W + s.x0, y * W + s.x1);
  /** How far it is to the next print beside a line; a ruled line in between ends the search. */
  const beyond = (x: number, dir: number, y: number, reach: number) => {
    for (let d = Math.round(0.5 * k); d < reach; d++) {
      const at = x + dir * d;
      if (vs.some((v) => v.x1 - v.x0 > 8 * k && v.y0 <= at + 1 && v.y1 >= at - 1 && v.x0 < y && v.x1 > y - 3 * k)) return Infinity;
      if (count(at, y - 3.6 * k, at + 1, y - 0.5 * k, words)) return d;
    }
    return Infinity;
  };
  const framed = (s: Seg) => lines.filter((t) => t !== s && !t.area && near(t.x0, s.x0, 4 * k) && near(t.x1, s.x1, 4 * k)).sort((a, b) => Math.abs(a.y0 - s.y0) - Math.abs(b.y0 - s.y0)).slice(0, 1).some((t) => [s.x0 - 5 * k, s.x1].every((x) => { // a frame of dashes: they go on down its sides
    const a = Math.min(s.y0, t.y0), b = Math.max(s.y0, t.y0);
    let n = 0;
    for (let y = a; y < b; y++) if (count(x, y, x + 5 * k, y + 1)) n++;
    return n > 0.4 * (b - a) && n < 0.9 * (b - a);
  }));
  const listed = listCells(lines, words, W, k);
  for (const c of listed.cells) add(c.x, c.y, c.w, c.h, 1);
  for (const s of lines) {
    if (listed.used.has(s) || (!s.area && framed(s))) continue;
    const len = s.x1 - s.x0, y = s.y0;
    if (word(s)) continue;
    let below = 0; // print right under it: not a line but the tops of bold letters
    for (let x = s.x0; x < s.x1; x++) if (count(x, s.y1 + 0.4 * k, x + 1, s.y1 + 1.3 * k)) below++;
    if (below > 0.35 * len && (below < 0.97 * len || len < 15 * k)) continue; // all the way along: a second line, the one under the page's header
    const edge = len > 0.6 * W && (y < 0.07 * H || y > 0.94 * H); // the line below a page's header or above its footer, unless it goes on with the lines above it
    if (len > 0.6 * W && thick(s) > Math.max((faint ? 0.85 : 0.5) * k, 1.5 * usual)) continue; // a bar between two parts of the page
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
    if (b - a < 0.8 * len && a > s.x0) { // a heading with a line under it, and not "Name:" on a line: big letters, or the top of the page
      let top = 0.5 * k;
      while (top < 7 * k && (top < 2 * k || count(s.x0, y - top - 1, a - 3, y - top))) top++;
      if (top > 5 * k || (y < 0.18 * H && len > 0.6 * W)) continue;
    }
    let up = 0.5 * k;
    while (up < 14 * k && y - up > 0 && count(a + k, y - up - 1, b - k, y - up) < 2) up++;
    if (up < 3.2 * k) continue;
    const word_ = beyond(a, -1, y, 65 * k);
    blanks.push({ x0: a, x1: b, y, up, thick: thick(s), word: word_, edge, label: word_ < 9 * k, tail: beyond(b, 1, y, 6 * k) < Infinity });
  }
  /** "Haus ____" above "Hand ____", also with a wide space before the lines: words at the pace of the lines, nothing between them. */
  const named = (a: Blank, b: Blank) => { const far = Math.max(a.word, b.word); return far < Infinity && !count(a.x0 - far - 12 * k, a.y + 1.3 * k, a.x0 - k, b.y - 4.6 * k); };
  const left = new Set(blanks.sort((a, b) => a.y - b.y));
  for (const first of blanks) {
    if (!left.delete(first) || first.edge) continue;
    const group = [first];
    for (;;) {
      const a = group[group.length - 1], pitch = group.length > 1 ? (a.y - first.y) / (group.length - 1) : 0;
      // the next line down: same left edge, nothing between them, no "b)" in front of it, and not two gaps in a text that goes on behind both
      const b = [...left].find((q) => q.y - a.y > 4 * k && q.y - a.y < 15 * k && near(q.x0, a.x0, 2.5 * k) && q.x1 < first.x1 + 2.5 * k && q.x1 - q.x0 > 0.5 * (first.x1 - first.x0)
        && !q.label && !named(a, q) && !(a.tail && q.tail) && (!a.thick || !q.thick || Math.max(a.thick, q.thick) < 1.7 * Math.min(a.thick, q.thick)) && (near(q.up, q.y - a.y, 1.6 * k) || q.up >= 14 * k) && (!pitch || near(q.y - a.y, pitch, 0.15 * pitch)));
      if (!b) break;
      left.delete(b); group.push(b);
    }
    const n = group.length, end = group[n - 1], h = n > 1 ? (end.y - first.y) / (n - 1) : Math.min(first.up - 0.3 * k, 9 * k);
    add(first.x0, end.y - n * h, first.x1 - first.x0, n * h, n);
  }
  for (const c of space(W, H, k, count, spots)) spots.push(c);
  return { spots: order(spots), slope, grainy: !!faint, busy, rules: lines.map((s) => ({ x0: mm(s.x0), x1: mm(s.x1), y: mm(s.y0) })) };
}

/** All straight lines of a page (mm), also where they cross: at = where the line is, from a to b along it. For paper to write on, see eigenpapier.ts. */
export interface Straight { across: { at: number; a: number; b: number }[]; down: { at: number; a: number; b: number }[]; slope: number; /** Is anything printed in this part of the page (mm)? */ busy(x: number, y: number, w: number, h: number): boolean }
export function straight(img: Raster, pxPerMm: number): Straight {
  const f = Math.max(1, Math.round(pxPerMm / RES)), k = pxPerMm / f, { W, H, ink, faint } = inkOf(img, f);
  const hs = segments(withFaint(ink, faint, W, H, 12 * k), W, H, Math.round(2.2 * k), 10 * k), vs = segments(withFaint(turned(ink, W, H), faint && turned(faint, W, H), H, W, 12 * k), H, W, Math.round(2.2 * k), 10 * k);
  const tilt = hs.filter((s) => s.x1 - s.x0 > 30 * k).map((s) => s.slope).sort((a, b) => a - b), mm = (s: Seg) => ({ at: (s.y0 + s.y1) / 2 / k, a: s.x0 / k, b: s.x1 / k });
  const busy = (x: number, y: number, w: number, h: number) => {
    let n = 0;
    for (let j = Math.max(0, Math.round(y * k)); j < Math.min(H, (y + h) * k); j++) for (let i = Math.max(0, Math.round(x * k)); i < Math.min(W, (x + w) * k); i++) n += ink[j * W + i];
    return n > 4;
  };
  return { across: hs.map(mm), down: vs.map(mm), slope: tilt.length ? tilt[tilt.length >> 1] : 0, busy };
}

/** The biggest upright rectangle that lies all in a part of the picture. */
function roomIn(c: { x0: number; y0: number; x1: number; y1: number }, has: (x: number, y: number) => boolean): Cell {
  const n = c.x1 - c.x0 + 1, high = new Int32Array(n + 1);
  let best: Cell = { x: c.x0, y: c.y0, w: 0, h: 0 };
  for (let y = c.y0; y <= c.y1; y++) {
    for (let i = 0; i < n; i++) high[i] = has(c.x0 + i, y) ? high[i] + 1 : 0;
    const from: [number, number][] = []; // where a height begins
    for (let i = 0; i <= n; i++) {
      let at = i;
      while (from.length && from[from.length - 1][1] >= high[i]) { const [a, h] = from.pop()!; at = a; if (h * (i - a) > best.w * best.h) best = { x: c.x0 + a, y: y - h + 1, w: i - a, h }; }
      from.push([at, high[i]]);
    }
  }
  return best;
}

/** A list with lines below its rows but none between its columns (vocabulary): the columns are where words begin in several rows. Gives the empty places. */
function listCells(lines: Seg[], words: Uint8Array, W: number, k: number): { cells: Cell[]; used: Set<Seg> } {
  const cells: Cell[] = [], used = new Set<Seg>(), rows: { x0: number; x1: number; y: number; of: Seg[] }[] = [];
  for (const s of [...lines].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) { // a dotted line may end at every column and begin again
    const r = rows.find((q) => near(q.y, s.y0, 0.6 * k) && s.x0 - q.x1 < 3 * k && q.x0 - s.x1 < 3 * k);
    if (r) { r.x0 = Math.min(r.x0, s.x0); r.x1 = Math.max(r.x1, s.x1); r.of.push(s); } else rows.push({ x0: s.x0, x1: s.x1, y: s.y0, of: [s] });
  }
  const left = new Set(rows.filter((r) => r.x1 - r.x0 > 90 * k));
  for (const first of left) {
    const list = [first];
    left.delete(first);
    for (const r of left) { const a = list[list.length - 1], d = r.y - a.y; if (near(r.x0, a.x0, 1.5 * k) && near(r.x1, a.x1, 1.5 * k) && d > 5 * k && d < 16 * k && (list.length < 3 || near(d, a.y - list[list.length - 2].y, 1.5 * k))) { list.push(r); left.delete(r); } }
    if (list.length < 4) continue;
    const pitch = list[2].y - list[1].y, { x0, x1 } = first;
    const print = list.map((r, i) => { // where there is print above the line
      const top = Math.round((i ? list[i - 1].y : r.y - pitch) + 0.8 * k), runs: [number, number][] = [];
      for (let x = Math.max(0, x0); x < x1; x++) for (let y = Math.max(0, top); y < r.y - 0.4 * k; y++) if (words[y * W + x]) { const l = runs[runs.length - 1]; if (l && x - l[1] < 4 * k) l[1] = x; else runs.push([x, x]); break; }
      return runs;
    });
    const starts = print.flatMap((r) => r.map((q) => q[0])).sort((a, b) => a - b), cols: number[] = [];
    for (let i = 0; i < starts.length;) { let j = i; while (j < starts.length && starts[j] - starts[i] < 1.5 * k) j++; if (j - i >= Math.max(3, 0.25 * list.length) && (!cols.length || starts[i] - cols[cols.length - 1] > 12 * k)) cols.push(starts[i]); i = j; }
    if (cols.length < 2 || cols[0] - x0 > 8 * k) continue;
    const found = list.flatMap((r, i) => (i ? cols.map((x, j): Cell => { const end = j + 1 < cols.length ? cols[j + 1] - 2 * k : x1; return { x, y: r.y - Math.min(pitch - 0.5 * k, 9 * k), w: end - x, h: Math.min(pitch - 0.5 * k, 9 * k) }; }).filter((c) => !print[i].some(([a, b]) => a < c.x + c.w && b > c.x)) : []));
    if (!found.length) continue;
    cells.push(...found);
    for (const r of list) r.of.forEach((s) => used.add(s));
  }
  return { cells, used };
}

/** "Zeichne ein Dreieck." and then nothing: room left free below a task. Looked for in squares of 1 mm. */
function space(W: number, H: number, k: number, count: (x0: number, y0: number, x1: number, y1: number) => number, spots: Spot[]): Spot[] {
  const w = Math.floor(W / k), h = Math.floor(H / k), full = new Uint8Array(w * h), EDGE = 12, out: (Spot & { last: boolean })[] = [];
  let x0 = w, x1 = 0;
  for (let y = EDGE - 4; y < h - EDGE; y++) for (let x = EDGE - 4; x < w - EDGE + 4; x++) if (count(x * k, y * k, (x + 1) * k, (y + 1) * k) > 1) { full[y * w + x] = 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  for (const s of spots) for (let y = Math.max(0, Math.floor(s.y)); y < Math.min(h, s.y + s.h + 1); y++) full.fill(2, y * w + Math.max(0, Math.floor(s.x)), y * w + Math.min(w, Math.ceil(s.x + s.w)));
  x1 = Math.max(x1, w - x0); // as wide as the page is set, even if no line of text is that long
  for (let y = EDGE; y < h - EDGE; y++) {
    // a task ends here: a printed line of text at least 30 mm long, nothing of it in the next row
    let a = -1, b = -1, gap = 0;
    for (let x = x0; x <= x1 && gap < 6; x++) if (full[(y - 1) * w + x] || full[(y - 2) * w + x]) { if (a < 0) a = x; b = x; gap = 0; } else if (a >= 0) gap++;
    if (a < 0 || b - a < 30 || full.subarray((y - 2) * w + a, (y - 2) * w + b + 1).includes(2) || full.subarray((y - 1) * w + a, (y - 1) * w + b + 1).includes(2)) continue;
    let solid = 0;
    for (let x = a; x <= b; x++) if (full[(y - 2) * w + x] && full[(y - 3) * w + x]) solid++;
    if (solid < 0.35 * (b - a) || out.some((s) => y < s.y + s.h)) continue; // the edge of a box, no text
    let end = y, right = x1;
    while (end < h - EDGE && !full.subarray(end * w + a, end * w + Math.max(b, a + 60) + 1).some(Boolean)) end++;
    if (end - y < 18) continue;
    for (let r = y; r < end; r++) for (let x = a; x <= right; x++) if (full[r * w + x]) right = x - 2;
    if (right - a >= 60 && (right > x1 - 3 || end - y > 40)) out.push({ x: a, y: y + 1, w: right - a, h: end - y - 3, rows: 0, last: end === h - EDGE });
  }
  // the end of a page is mostly just its end: only where the sheet leaves room for answers this way
  const usual = out.some((s) => !s.last) || !spots.some((s) => s.y > 0.12 * h);
  return out.filter((s) => !s.last || usual).map(({ last: _, ...s }) => s);
}

/** Reading order: row by row, left to right. */
export function order<T extends Spot>(spots: T[]): T[] {
  const rows: T[][] = [], end = (s: Spot) => s.y + (s.rows ? s.h / s.rows : Math.min(s.h, 8));
  for (const s of [...spots].sort((a, b) => end(a) - end(b))) { const row = rows[rows.length - 1]; if (row && end(s) - end(row[0]) < 4) row.push(s); else rows.push([s]); }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}
