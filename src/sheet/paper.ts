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

/** The corners of the sheet of paper on a photo (px: top left, top right, bottom right, bottom left); null if its four edges are not all to be seen. */
export function paperCorners(img: Raster): Pt[] | null {
  const W = Math.floor(img.width / F), H = Math.floor(img.height / F), g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // the brightest of a few pixels: print on the paper does not count
    let v = 0;
    for (let j = 1; j < F; j += 3) for (let i = 1; i < F; i += 3) v = Math.max(v, lum(img.data, ((y * F + j) * img.width + x * F + i) * 4));
    g[y * W + x] = v;
  }
  const { at, apart } = split(g);
  if (apart < 40) return null;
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
export function flatPaper(img: Raster): Raster | null {
  const q = paperCorners(img);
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
