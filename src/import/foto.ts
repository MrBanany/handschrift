import { flatten, apply, lum, type Raster, type Transform } from '../segmentation/register';
import { GUIDES, MARKS, MM, type Box } from '../template/layout';
import { flatPaper } from '../sheet/paper';
import { components } from '../segmentation/analyze';

/** A photo or a scan, no page straight out of an app: there most of the paper is pure white. */
export function isPhoto(img: Raster): boolean {
  let white = 0, n = 0;
  for (let i = 0; i < img.width * img.height; i += 997) { n++; if (lum(img.data, i * 4) >= 250) white++; }
  return white < 0.5 * n;
}

const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1];

// ---------- template ----------
/** How blurred: mm from dark to light at the edges of the black corner squares. Sharp 0.1 to 0.2. */
export function blurOf(flat: Raster, T: Transform): number {
  const wide: number[] = [];
  for (const [cx, cy] of MARKS) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const l: number[] = [];
    for (let t = 1.5; t < 4.5; t += 0.05) { const [u, v] = apply(T, cx + dx * t, cy + dy * t), x = Math.round(u), y = Math.round(v); if (x >= 0 && y >= 0 && x < flat.width && y < flat.height) l.push(flat.data[(y * flat.width + x) * 4]); }
    const lo = Math.min(...l), hi = Math.max(...l), from = l.findIndex((v) => v > lo + 0.2 * (hi - lo)), to = l.findIndex((v) => v > lo + 0.8 * (hi - lo));
    if (l.length > 50 && hi - lo > 100) wide.push((to - from) * 0.05);
  }
  return wide.length ? median(wide) : 0;
}

/** Where a box really is on paper that is not flat, in mm from where the corner marks put it; lean: mm down per mm to the right. */
export interface Shift { dx: number; dy: number; lean: number }
const RULES: [number, number][] = [[0, 1], [GUIDES.xh, 1], [GUIDES.base, 1.5], [22, 1]]; // mm from the top of the box, weight

/** Paper bends: finds the printed lines of every box. A box whose lines are hidden or faint goes along with its neighbours. */
export function findBoxes(flat: Raster, T: Transform, boxes: Box[]): Shift[] {
  const at = (x: number, y: number) => { const [u, v] = apply(T, x, y), i = Math.round(u), j = Math.round(v); return i < 0 || j < 0 || i >= flat.width || j >= flat.height ? 255 : flat.data[(j * flat.width + i) * 4]; };
  const STEP = 0.1, R = 2.5, seen = boxes.map((b): (Shift & { ok: boolean }) => {
    let best = { dx: 0, dy: 0, lean: 0, ok: false }, top = 0;
    for (const lean of [0, -0.02, 0.02, -0.04, 0.04, -0.06, 0.06]) { // level first: a little askew still shows where the lines are, then only the surroundings of that
      const mid = lean ? Math.round(best.dy / STEP) : 0, far = lean ? 5 : R / STEP;
      const row = new Map<number, number>(), of = (k: number) => { let r = row.get(k); if (r === undefined) { const l: number[] = []; for (let x = 0.5; x < b.w; x += 0.9) l.push(at(b.x + x, b.y + k * STEP + lean * (x - b.w / 2))); row.set(k, r = median(l)); } return r; };
      for (let d = mid - far; d <= mid + far; d++) {
        let s = 0;
        for (const [y, w] of RULES) { const k = Math.round(y / STEP) + d; s += w * Math.max(0, Math.min(50, (of(k - 7) + of(k + 7)) / 2 - (of(k) + of(k - 1) + of(k + 1)) / 3)); }
        s -= 0.15 * Math.abs(d * STEP);
        if (s > top) { top = s; best = { dx: 0, dy: d * STEP, lean, ok: s > 20 }; }
      }
    }
    top = 0;
    const col = new Map<number, number>(), of = (k: number) => { let r = col.get(k); if (r === undefined) { const l: number[] = []; for (let y = 0.5; y < b.h; y += 0.9) l.push(at(b.x + k * STEP, b.y + y + best.dy)); col.set(k, r = median(l)); } return r; };
    for (let d = -R / STEP; d <= R / STEP; d++) {
      let s = -0.15 * Math.abs(d * STEP);
      for (const x of [0, b.w]) { const k = Math.round(x / STEP) + d; s += Math.max(0, Math.min(50, (of(k - 7) + of(k + 7)) / 2 - (of(k) + of(k - 1) + of(k + 1)) / 3)); }
      if (s > top) { top = s; if (s > 10) best.dx = d * STEP; }
    }
    return best;
  });
  return boxes.map((b, i) => {
    const near = boxes.map((q, j) => ({ d: Math.hypot(q.x + q.w / 2 - b.x - b.w / 2, q.y - b.y), s: { ...seen[j], dy: seen[j].dy + seen[j].lean * (b.x + b.w / 2 - q.x - q.w / 2) } })).filter((q) => q.s.ok && q.d < 45).sort((p, q) => p.d - q.d).slice(0, 7).map((q) => q.s), me = seen[i];
    if (near.length < 3) return { dx: 0, dy: 0, lean: 0 };
    const mid = { dx: median(near.map((s) => s.dx)), dy: median(near.map((s) => s.dy)), lean: median(near.map((s) => s.lean)) };
    return { dx: Math.abs(me.dx - mid.dx) < 0.5 ? me.dx : mid.dx, ...(me.ok && Math.abs(me.dy - mid.dy) < 0.7 ? { dy: me.dy, lean: me.lean } : { dy: mid.dy, lean: mid.lean }) };
  });
}

/** Running maximum (sign 1) or minimum (-1) over 2r + 1 values, along rows or columns; windows are doubled until they are long enough. */
function reach(a: Float32Array, w: number, h: number, r: number, sign: 1 | -1, down: boolean) {
  const n = down ? h : w, step = down ? w : 1, lines = down ? w : h, line = new Float32Array(n + 2 * r), out = new Float32Array(a.length);
  for (let l = 0; l < lines; l++) {
    const o = down ? l : l * w;
    line.fill(-Infinity);
    for (let i = 0; i < n; i++) line[i + r] = sign * a[o + i * step];
    for (let len = 1; len < 2 * r + 1;) { const add = Math.min(len, 2 * r + 1 - len); for (let i = 0; i + add < line.length; i++) if (line[i + add] > line[i]) line[i] = line[i + add]; len += add; }
    for (let i = 0; i < n; i++) out[o + i * step] = sign * line[i];
  }
  return out;
}

/** The light in one box made even: a shadow is wider than any pen stroke, so what stays dark when strokes are wiped away is shadow. L: brightness, 255 = paper. */
export function evenLight(L: Float32Array, w: number, h: number) {
  const r = MM; // px: wipes away strokes up to 2 mm wide
  let bg = reach(reach(L, w, h, r, 1, false), w, h, r, 1, true);
  bg = reach(reach(bg, w, h, r, -1, false), w, h, r, -1, true);
  for (let i = 0; i < L.length; i++) L[i] = Math.min(255, (L[i] * 255) / Math.max(40, bg[i]));
}

/** Takes the printed lines out: across the box they are as dark as the middle value of their row, which a letter hardly changes. The frame can reach in where the paper bends. */
export function wipeRules(L: Float32Array, w: number, h: number, inset: number) {
  const wipe = (from: number, n: number, step: number) => {
    const l: number[] = [];
    for (let i = 0; i < n; i++) l.push(L[from + i * step]);
    const m = median(l);
    if (m < 250 && m > 165) for (let i = from; i < from + n * step; i += step) L[i] = Math.min(255, (L[i] * 255) / m); // darker than that is no printed line but a stroke
  };
  for (let j = 0; j < h; j++) { const y = j / MM + inset; if (y < 1.8 || y > 20.5 || [GUIDES.asc, GUIDES.xh, GUIDES.base, GUIDES.desc].some((g) => Math.abs(y - g) <= 0.5)) wipe(j * w, w, 1); }
  for (let i = 0; i < 10; i++) { wipe(i, h, w); wipe(w - 1 - i, h, w); }
}

// ---------- notes ----------
const TILES_X = 7, TILES_Y = 7;
/** How uneven the rows are when read along slope t: the highest where t is the slope of the lines. */
function rowsAt(px: number[], w: number, x0: number, y0: number, h: number, t: number) {
  const rows = new Float64Array(h + 2);
  for (const i of px) { const y = Math.round(((i / w) | 0) - y0 - t * ((i % w) - x0)); if (y >= 0 && y < h) rows[y]++; }
  let v = 0;
  for (let y = 1; y < h; y++) v += (rows[y] - rows[y - 1]) ** 2;
  return v;
}

/** Solves A x = b (symmetric, small) in place. */
function solve(A: number[][], b: number[]) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  return b.map((v, i) => v / A[i][i]);
}

/** New picture; from: where each of its pixels comes from in the old one. */
function redraw(img: Raster, W: number, H: number, from: (x: number, y: number) => [number, number]): Raster {
  const out = new Uint8ClampedArray(W * H * 4).fill(255), { data, width: w, height: h } = img;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = from(x, y), i = Math.floor(u), j = Math.floor(v), o = (y * W + x) * 4;
    if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) continue;
    const fx = u - i, fy = v - j, p = (j * w + i) * 4, q = p + w * 4, l = (data[p] * (1 - fx) + data[p + 4] * fx) * (1 - fy) + (data[q] * (1 - fx) + data[q + 4] * fx) * fy;
    out[o] = out[o + 1] = out[o + 2] = l;
  }
  return { data: out, width: W, height: H };
}

/** Turned by quarter turns, clockwise. */
export function turned(img: Raster, quarters: number): Raster {
  const { width: w, height: h, data } = img, q = quarters & 3;
  if (!q) return img;
  const W = q & 1 ? h : w, H = q & 1 ? w : h, src = new Uint32Array(data.buffer, data.byteOffset, w * h), out = new Uint32Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = q === 1 ? src[(h - 1 - x) * w + y] : q === 2 ? src[(h - 1 - y) * w + w - 1 - x] : src[x * w + w - 1 - y];
  return { data: new Uint8ClampedArray(out.buffer), width: W, height: H };
}

/**
 * The written lines set straight and level: first the turn of the whole page, then, from how the lines run in 7 x 7 parts of it, the bend of the paper.
 * Works without the edges of the paper, on lined, squared and plain paper. Lines that run up and down the picture: it was taken sideways.
 */
function level(flat: Raster, again = true): Raster {
  const F = 3, w = Math.floor(flat.width / F), h = Math.floor(flat.height / F), px: number[] = [];
  const dark = (x: number, y: number) => { let v = 255; for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) v = Math.min(v, flat.data[((y * F + j) * flat.width + x * F + i) * 4]); return v < 150; };
  const bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (dark(x, y)) bin[y * w + x] = 1;
  const { labels, comps } = components(bin, w, h), big = comps.map((c) => c.x1 - c.x0 > 0.3 * w || c.y1 - c.y0 > 0.12 * h); // the table, the edge of the paper
  for (let i = 0; i < bin.length; i++) if (bin[i] && !big[labels[i]]) px.push(i);
  if (px.length < 500) return flat;
  const some = px.filter((_, i) => i % Math.ceil(px.length / 60000) === 0);
  const search = (px: number[], w: number, h: number) => {
    let turn = 0, best = -1;
    for (const [far, s] of [[0.36, 0.01], [0.008, 0.002]]) { const mid = turn; for (let t = mid - far; t <= mid + far + 1e-9; t += s) { const v = rowsAt(px, w, w / 2, 0, h, t); if (v > best) { best = v; turn = t; } } }
    return { turn, best };
  };
  const { turn, best } = search(some, w, h);
  if (again && search(some.map((i) => (i % w) * h + ((i / w) | 0)), h, w).best > 1.2 * best) return level(turned(flat, 1), false);
  const tiles: number[][] = Array.from({ length: TILES_X * TILES_Y }, () => []), a = Math.atan(turn), c = Math.cos(a), n = Math.sin(a);
  for (const i of px) { // the pixels where they are once the page is turned
    const x = (i % w) - w / 2, y = ((i / w) | 0) - h / 2, X = Math.round(c * x + n * y + w / 2), Y = Math.round(-n * x + c * y + h / 2);
    if (X >= 0 && Y >= 0 && X < w && Y < h) tiles[Math.floor((Y / h) * TILES_Y) * TILES_X + Math.floor((X / w) * TILES_X)].push(Y * w + X);
  }
  const terms = (x: number, y: number) => [1, x, x * x, x * x * x, y, x * y, x * x * y, y * y], K = 8, A = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => (i === j ? 0.05 * (i ? 1 : 0.01) : 0))), b = new Array<number>(K).fill(0);
  tiles.forEach((l, k) => {
    if (l.length < 120) return;
    const tx = k % TILES_X, ty = (k / TILES_X) | 0, x0 = ((tx + 0.5) * w) / TILES_X, y0 = Math.round((ty * h) / TILES_Y);
    let top = 0, at = 0, sum = 0, m = 0;
    for (let t = -0.12; t <= 0.1201; t += 0.006) { const v = rowsAt(l, w, x0, y0, Math.round(h / TILES_Y), t); sum += v; m++; if (v > top) { top = v; at = t; } }
    const sure = Math.max(0, Math.min(1, top / (sum / m) - 1.15)), e = terms((2 * x0) / w - 1, (2 * (ty + 0.5)) / TILES_Y - 1);
    for (let i = 0; i < K; i++) { for (let j = 0; j < K; j++) A[i][j] += sure * e[i] * e[j]; b[i] += sure * e[i] * at; }
  });
  const f = solve(A, b), W = flat.width, H = flat.height;
  // how far a line has sunk at x against the middle of the page: the slope added up
  const sunk = (X: number, Y: number) => { const x = (2 * X) / W - 1, y = (2 * Y) / H - 1; return (W / 2) * (f[0] * x + (f[1] * x ** 2) / 2 + (f[2] * x ** 3) / 3 + (f[3] * x ** 4) / 4 + f[4] * x * y + (f[5] * x * x * y) / 2 + (f[6] * x ** 3 * y) / 3 + f[7] * y * y * x); };
  if (Math.abs(turn) < 0.004 && Math.max(...[-0.9, -0.45, 0.45, 0.9].flatMap((x) => [-0.8, 0, 0.8].map((y) => Math.abs(sunk((x + 1) * W / 2, (y + 1) * H / 2))))) < 0.004 * W) return flat;
  return redraw(flat, W, H, (x, y) => { const v = y + sunk(x, y) - H / 2, u = x - W / 2; return [c * u - n * v + W / 2, n * u + c * v + H / 2]; });
}

const SURE = 75; // scan/page.ts inkOf and segmentation/style.ts measureLines take this much darker than the paper for ink
const CLEAR = 2.5;
/**
 * A photo as even as a scan: no shadow, not even one with a hard edge, and the pen black, however pale it is in the picture.
 * The rest of the app tells ink from paper by a fixed difference in brightness; printed lines are much paler than the pen and stay below it.
 */
export function evened(photo: Raster): Raster {
  const { width: w, height: h, data } = photo, N = w * h, L = new Float32Array(N), out = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) L[i] = lum(data, i * 4);
  // the grain of the camera: mean of 3 x 3
  const soft = new Float32Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, l = x ? o - 1 : o, r = x < w - 1 ? o + 1 : o, u = y ? w : 0, d = y < h - 1 ? w : 0; soft[o] = (L[l - u] + L[o - u] + L[r - u] + L[l] + L[o] + L[r] + L[l + d] + L[o + d] + L[r + d]) / 9; }
  evenLight(soft, w, h);
  const hist = new Uint32Array(256);
  let n = 0, pen = 255;
  for (let i = 0; i < N; i++) { const d = 255 - (soft[i] | 0); hist[d]++; if (d > 40) n++; }
  for (let s = 0; pen > 60 && s < 0.15 * n; pen--) s += hist[pen];
  for (let i = 0; i < N; i++) soft[i] = Math.min(255, ((255 - soft[i]) * 230) / pen); // now the darkness
  // where a pale stroke gets too faint it is still darker than what is around it: close to sure ink that counts as ink, anywhere else it is a printed line or dirt
  const R = 5, sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += soft[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; }
  const around = (x: number, y: number) => { const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1); return (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); };
  let rim: number[] = [];
  for (let i = 0; i < N; i++) if (soft[i] > SURE) rim.push(i);
  for (let step = 0; step < 10; step++) {
    const next: number[] = [];
    for (const i of rim) { const x = i % w, y = (i / w) | 0; for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { const p = v * w + u; if (soft[p] <= SURE && soft[p] > 25 && soft[p] > around(u, v) + 5) { soft[p] = SURE + 15; next.push(p); } } }
    rim = next;
  }
  // a photo is a little blurred, the small eye of an e runs full: what is paler than its surroundings there is paper, and gets paler still
  for (let i = 0; i < N; i++) if (soft[i] > 25) { const d = around(i % w, (i / w) | 0) - soft[i]; if (d > 0) soft[i] = Math.max(0, soft[i] - CLEAR * d); }
  for (let i = 0; i < N; i++) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 255 - soft[i]; out[i * 4 + 3] = 255; }
  return { data: out, width: w, height: h };
}

/** A photo of a page of notes as if it came from a scanner: cut out of the table, even light, the lines level. Upside down stays upside down. The second try leaves the table: half the paper in the shade is taken for the table. */
export function* straighten(photo: Raster): Generator<Raster> {
  const paper = flatPaper(photo);
  if (paper) yield level(evened(paper));
  yield level(evened(photo));
}
