import { components } from '../segmentation/analyze';
import { apply, fitHomography, lum, type Raster } from '../segmentation/register';

type Pt = [number, number];
const F = 8; // the paper is looked for in a picture this many times smaller

/** Brightness that best parts the picture in two (Otsu), and how far apart the two parts are. */
function split(g: Uint8Array) {
  const hist = new Float64Array(256);
  for (const v of g) hist[v]++;
  let all = 0;
  hist.forEach((n, v) => { all += n * v; });
  let n0 = 0, s0 = 0, best = -1, at = 0, apart = 0;
  for (let v = 0; v < 255; v++) {
    n0 += hist[v]; s0 += hist[v] * v;
    const n1 = g.length - n0;
    if (!n0 || !n1) continue;
    const d = (all - s0) / n1 - s0 / n0;
    if (n0 * n1 * d * d > best) { best = n0 * n1 * d * d; at = v; apart = d; }
  }
  return { at, apart };
}

/** Line through points as [a, b]: v = a u + b. Points far off it (a finger, a dog-ear) are left out. */
function fit(pts: Pt[]): [number, number] {
  let use = pts, a = 0, b = 0;
  for (let round = 0; round < 4; round++) {
    const n = use.length, mu = use.reduce((s, p) => s + p[0], 0) / n, mv = use.reduce((s, p) => s + p[1], 0) / n;
    a = use.reduce((s, [u, v]) => s + (u - mu) * (v - mv), 0) / (use.reduce((s, [u]) => s + (u - mu) ** 2, 0) || 1);
    b = mv - a * mu;
    const off = pts.map(([u, v]) => Math.abs(v - a * u - b)), mid = [...off].sort((x, y) => x - y)[off.length >> 1];
    use = pts.filter((_, i) => off[i] <= Math.max(1, 2 * mid));
  }
  return [a, b];
}

/** The corners of the sheet of paper on a photo (px: top left, top right, bottom right, bottom left); null if its four edges are not all to be seen. once: as before 2027, for sheets begun then. */
export function paperCorners(img: Raster, once = false): Pt[] | null {
  const W = Math.floor(img.width / F), H = Math.floor(img.height / F), g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // the brightest of a few pixels: print on the paper does not count
    let v = 0;
    for (let j = 1; j < F; j += 3) for (let i = 1; i < F; i += 3) v = Math.max(v, lum(img.data, ((y * F + j) * img.width + x * F + i) * 4));
    g[y * W + x] = v;
  }
  const { at, apart } = split(g);
  if (apart < 40) return null;
  for (const k of once ? [1] : [1, 0.8, 0.65, 0.5]) { const q = cornersAt(g, W, H, k * at); if (q) return q; } // a shadow across the sheet is darker than the middle between paper and table
  return null;
}

function cornersAt(g: Uint8Array, W: number, H: number, at: number): Pt[] | null {
  const big = components(Uint8Array.from(g, (v) => (v > at ? 1 : 0)), W, H), paper = big.comps.reduce((a, b) => (b.size > a.size ? b : a), big.comps[0]);
  if (!paper || paper.size < 0.25 * W * H) return null;
  const id = big.comps.indexOf(paper), on = (x: number, y: number) => big.labels[y * W + x] === id;
  const rows: [number, number, number][] = [], cols: [number, number, number][] = [];
  for (let y = paper.y0; y <= paper.y1; y++) { let a = 0, b = W - 1; while (a < W && !on(a, y)) a++; while (b > a && !on(b, y)) b--; rows.push([y, a, b]); }
  for (let x = paper.x0; x <= paper.x1; x++) { let a = 0, b = H - 1; while (a < H && !on(x, a)) a++; while (b > a && !on(x, b)) b--; cols.push([x, a, b]); }
  const inner = <T,>(l: T[]) => l.slice(Math.round(0.15 * l.length), Math.round(0.85 * l.length)); // away from the corners each side is its own
  const left = fit(inner(rows).map(([y, a]) => [y, a])), right = fit(inner(rows).map(([y, , b]) => [y, b + 1])), top = fit(inner(cols).map(([x, a]) => [x, a])), bottom = fit(inner(cols).map(([x, , b]) => [x, b + 1]));
  const meet = ([a, b]: [number, number], [c, d]: [number, number]): Pt => { const y = (c * b + d) / (1 - a * c); return [a * y + b, y]; }; // x = a y + b, y = c x + d
  const q = [meet(left, top), meet(right, top), meet(right, bottom), meet(left, bottom)];
  if (q.some(([x, y]) => x < 1 || y < 1 || x > W - 1 || y > H - 1)) return null; // cut off: where the page really ends is unknown
  const area = Math.abs(q.reduce((s, [x, y], i) => { const [u, v] = q[(i + 1) % 4]; return s + x * v - u * y; }, 0)) / 2;
  if (!(paper.size > 0.85 * area && paper.size < 1.05 * area)) return null; // not a sheet of paper
  return q.map(([x, y]): Pt => [x * F, y * F]);
}

/** A photo of a sheet lying on a table, taken at an angle: cut out and seen straight from above, A4. null: nothing to cut out. */
export function flatPaper(img: Raster, once = false): Raster | null {
  const q = paperCorners(img, once);
  if (!q) return null;
  const len = (i: number, j: number) => Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]), wide = len(0, 1) + len(3, 2) > len(0, 3) + len(1, 2);
  const W = img.width, H = Math.round(W * (wide ? 210 / 297 : 297 / 210)), T = fitHomography([[0, 0], [W, 0], [W, H], [0, H]], q), out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = apply(T, x + 0.5, y + 0.5), fx = Math.min(img.width - 1.001, Math.max(0, u - 0.5)), fy = Math.min(img.height - 1.001, Math.max(0, v - 0.5)), x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, o = (y * W + x) * 4, i = (y0 * img.width + x0) * 4, j = i + img.width * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (img.data[i + c] * (1 - tx) + img.data[i + 4 + c] * tx) * (1 - ty) + (img.data[j + c] * (1 - tx) + img.data[j + 4 + c] * tx) * ty;
    out[o + 3] = 255;
  }
  return { data: out, width: W, height: H };
}

const C = 8; // px: the light is measured in squares of this size, smaller than a millimetre
/** Values are known in some squares only: the others get what is around them, from as near as possible. */
function fillIn(v: Float32Array[], on: Uint8Array, W: number, H: number) {
  if (W < 2 && H < 2) return;
  const w = (W + 1) >> 1, h = (H + 1) >> 1, n = new Uint8Array(w * h), up = v.map(() => new Float32Array(w * h)), sure = new Uint8Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on[y * W + x]) { const q = (y >> 1) * w + (x >> 1); n[q]++; v.forEach((a, c) => { up[c][q] += a[y * W + x]; }); }
  for (let q = 0; q < n.length; q++) if (n[q]) { sure[q] = 1; for (const u of up) u[q] /= n[q]; }
  fillIn(up, sure, w, h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!on[y * W + x]) {
    const fx = Math.min(w - 1, Math.max(0, x / 2 - 0.25)), fy = Math.min(h - 1, Math.max(0, y / 2 - 0.25)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    v.forEach((a, c) => { const u = up[c]; a[y * W + x] = (u[y0 * w + x0] * (1 - tx) + u[y0 * w + x1] * tx) * (1 - ty) + (u[y1 * w + x0] * (1 - tx) + u[y1 * w + x1] * tx) * ty; });
  }
}

/**
 * A photo made to look like a scan: shadow and coloured light are taken out, the paper is white, print is dark, pictures keep their colours.
 * The light on bare paper changes slowly, what is printed begins abruptly: that tells a shadow from a grey box. null: clean already, or hardly any paper to go by.
 * edge: px along the edges that are made white, where a sheet was cut out a sliver of the table remains.
 */
export function whiten(img: Raster, edge = 0): Raster | null {
  const { width, height, data } = img, W = Math.floor(width / C), H = Math.floor(height / C), N = W * H;
  if (W < 8 || H < 8) return null;
  const light = [0, 1, 2].map(() => new Float32Array(N)), L = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // the brighter half of a square: the paper between the letters
    let mean = 0, n = 0, r = 0, g = 0, b = 0;
    for (let j = 0; j < C; j++) for (let i = ((y * C + j) * width + x * C) * 4, e = i + C * 4; i < e; i += 4) mean += lum(data, i);
    mean /= C * C;
    for (let j = 0; j < C; j++) for (let i = ((y * C + j) * width + x * C) * 4, e = i + C * 4; i < e; i += 4) if (lum(data, i) >= mean - 0.01) { n++; r += data[i]; g += data[i + 1]; b += data[i + 2]; }
    const q = y * W + x;
    light[0][q] = r / n; light[1][q] = g / n; light[2][q] = b / n; L[q] = (0.299 * r + 0.587 * g + 0.114 * b) / n;
  }
  const tint = (q: number) => [light[0][q] / (light[1][q] + 1), light[2][q] / (light[1][q] + 1)], off = (a: number[], b: number[]) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
  // areas the light changes slowly in
  const hard = new Uint8Array(N), jump = (q: number, t: number) => { if (Math.abs(L[t] - L[q]) > 0.07 * Math.max(L[q], L[t]) + 1 || off(tint(t), tint(q)) > 0.05) hard[q] = hard[t] = 1; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = y * W + x; if (x > 2) jump(q, q - 3); if (y > 2) jump(q, q - 3 * W); }
  const id = new Int32Array(N).fill(-1), areas: { n: number; sum: number; edge: number; r: number; b: number }[] = [], stack: number[] = [];
  for (let s = 0; s < N; s++) {
    if (id[s] >= 0 || hard[s] || L[s] < 40) continue;
    const a = { n: 0, sum: 0, edge: 0, r: 0, b: 0 }, k = areas.push(a) - 1;
    id[s] = k; stack.push(s);
    while (stack.length) {
      const q = stack.pop()!, x = q % W, y = (q - x) / W, [r, b] = tint(q);
      a.n++; a.sum += L[q]; a.r += r; a.b += b;
      if (!x || !y || x === W - 1 || y === H - 1) a.edge++;
      for (const t of [x ? q - 1 : q, x < W - 1 ? q + 1 : q, y ? q - W : q, y < H - 1 ? q + W : q]) if (id[t] < 0 && !hard[t]) { id[t] = k; stack.push(t); }
    }
  }
  const main = areas.reduce((a, b) => (b.n * b.sum / b.n > a.sum ? b : a), { n: 0, sum: 0, edge: 0, r: 0, b: 0 });
  if (main.n < 0.15 * N) return null;
  const hue = [main.r / main.n, main.b / main.n], paper = areas.map((a) => { // a shadow with an edge falls in from the side or is darker than a printed box
    const level = a.sum / a.n / (main.sum / main.n);
    return a === main || (a.n > 0.004 * N && level > 0.4 && off([a.r / a.n, a.b / a.n], hue) < 0.08 && (a.edge > 8 || (level < 0.7 && a.n > 0.03 * N)));
  });
  const on = new Uint8Array(N);
  for (let q = 0; q < N; q++) if (id[q] >= 0 && paper[id[q]] && off(tint(q), hue) < 0.16) on[q] = 1;
  let bg = light.map((a) => a.slice());
  fillIn(bg, on, W, H);
  // where a shadow ends
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = y * W + x;
    if (on[q] || off(tint(q), hue) > 0.08) continue;
    let lo = 999, hi = 0;
    for (let j = Math.max(0, y - 9); j <= Math.min(H - 1, y + 9); j++) for (let i = Math.max(0, x - 9); i <= Math.min(W - 1, x + 9); i++) if (on[j * W + i] === 1) { lo = Math.min(lo, L[j * W + i]); hi = Math.max(hi, L[j * W + i]); }
    if (lo < 0.85 * hi && L[q] > 0.97 * lo && L[q] < 1.03 * hi) on[q] = 2;
  }
  // white inside a thick frame is paper too
  for (let q = 0; q < N; q++) if (!on[q] && L[q] > 0.96 * (0.299 * bg[0][q] + 0.587 * bg[1][q] + 0.114 * bg[2][q]) && off(tint(q), hue) < 0.05) on[q] = 1;
  bg = light.map((a) => a.slice());
  fillIn(bg, on, W, H);
  const levels = Array.from(L).filter((_, q) => on[q]).sort((a, b) => a - b), at = (p: number) => levels[Math.floor(p * (levels.length - 1))];
  if (at(0.5) > 243 && at(0.03) > 0.97 * at(0.97) && off(hue, [1, 1]) < 0.025) return null;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { // the brighter half of a square is too bright where a shadow ends in it
    const q = y * W + x, k = on[q - 1] && on[q + 1] && on[q - W] && on[q + W] && on[q] ? (Math.abs(L[q + 1] - L[q - 1]) + Math.abs(L[q + W] - L[q - W])) / 8 / L[q] : 0;
    for (const a of bg) a[q] *= 1 - Math.min(0.1, k);
  }
  for (let k = 0; k < 2; k++) bg = bg.map((a) => { // the grain of single squares must not show
    const out = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) if (Math.abs(a[j * W + i] - a[y * W + x]) < 0.05 * a[y * W + x] + 1) { s += a[j * W + i]; n++; } out[y * W + x] = s / n; }
    return out;
  });
  // every pixel by the light that falls on it; brightness also once blurred, to sharpen with
  const out = new Uint8ClampedArray(data.length), rel = new Uint16Array(width * height), hist = new Uint32Array(1500), bare = new Uint32Array(1500);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(H - 1, Math.max(0, (y + 0.5) / C - 0.5)), y0 = fy | 0, y1 = Math.min(H - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(W - 1, Math.max(0, (x + 0.5) / C - 0.5)), x0 = fx | 0, x1 = Math.min(W - 1, x0 + 1), tx = fx - x0, o = (y * width + x) * 4, a = (1 - tx) * (1 - ty), b = tx * (1 - ty), c = (1 - tx) * ty, d = tx * ty;
      const p = y0 * W + x0, q = y0 * W + x1, r = y1 * W + x0, s = y1 * W + x1;
      for (let k = 0; k < 3; k++) { const l = bg[k]; out[o + k] = (data[o + k] * 200) / (l[p] * a + l[q] * b + l[r] * c + l[s] * d); } // 200: room for what is brighter than the paper
      const v = lum(out, o) / 200;
      rel[y * width + x] = v * 1000;
      if ((x & 1) && (y & 1)) { const h = Math.min(1499, (v * 1000) | 0); hist[h]++; if (on[p]) bare[h]++; }
    }
  }
  const part = (h: Uint32Array, share: number) => { let n = share * h.reduce((s, v) => s + v, 0), i = 0; while (i < 1499 && (n -= h[i]) > 0) i++; return i / 1000; };
  const mid = part(bare, 0.5), grain = part(bare, 0.9) - mid, white = Math.min(0.97, Math.max(0.92, mid - 2 * grain)), black = Math.min(0.22, 0.9 * part(hist, 0.004)), knee = white - 0.04;
  const curve = new Float32Array(1500);
  for (let i = 0; i < 1500; i++) { const v = i / 1000; curve[i] = v >= white ? 255 : v > knee ? 255 * (knee + ((v - knee) / (white - knee)) * (1 - knee)) : Math.max(0, (255 * (v - black) * knee) / (knee - black)); }
  const R = 2, wide = new Uint16Array(width * height), soft = new Float32Array(width);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { let s = 0; for (let i = -R; i <= R; i++) s += rel[y * width + Math.min(width - 1, Math.max(0, x + i))]; wide[y * width + x] = s; }
  for (let y = 0; y < height; y++) {
    soft.fill(0);
    for (let j = -R; j <= R; j++) { const t = Math.min(height - 1, Math.max(0, y + j)) * width; for (let x = 0; x < width; x++) soft[x] += wide[t + x]; }
    for (let x = 0; x < width; x++) {
      const i = y * width + x, d = (rel[i] - soft[x] / (2 * R + 1) ** 2) / 1000, sharp = Math.abs(d) < 1.5 * grain ? -d : 0.8 * d, o = i * 4;
      for (let k = 0; k < 3; k++) out[o + k] = curve[Math.min(1499, Math.max(0, ((out[o + k] / 200 + sharp) * 1000) | 0))];
      out[o + 3] = 255;
    }
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { if (y >= edge && y < height - edge && x === edge) x = width - edge; if (x < width) out.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4); }
  return { data: out, width, height };
}
