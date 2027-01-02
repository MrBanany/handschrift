import type { Anchor } from '../glyphstore/types';
import { MM, XH } from '../template/layout';

/** 8-connected components of a binary mask. */
export function components(bin: Uint8Array, w: number, h: number) {
  const labels = new Int32Array(w * h).fill(-1);
  const comps: { size: number; x0: number; x1: number; y0: number; y1: number }[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!bin[s] || labels[s] >= 0) continue;
    const c = { size: 0, x0: w, x1: 0, y0: h, y1: 0 };
    const id = comps.push(c) - 1;
    labels[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p - x) / w;
      c.size++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      const xa = x ? x - 1 : 0, xb = x < w - 1 ? x + 1 : x, yb = y < h - 1 ? y + 1 : y;
      for (let ny = y ? y - 1 : 0; ny <= yb; ny++) for (let q = ny * w + xa, end = ny * w + xb; q <= end; q++) {
        if (bin[q] && labels[q] < 0) { labels[q] = id; stack.push(q); }
      }
    }
  }
  return { labels, comps };
}

/**
 * Zhang-Suen thinning. Returns a 1-px skeleton mask. It eats a slanted stroke whole when that is an even number of pixels wide (the arm of an ×, the leg of ∠):
 * then it is done again keeping the pixels with only two neighbours, which leaves such strokes two pixels thick in places.
 */
export function zhangSuen(bin: Uint8Array, w: number, h: number, least = 2): Uint8Array {
  // worked on with an empty border: no pixel has to ask whether it has neighbours. This runs over every letter when the app starts.
  const W = w + 2, img = new Uint8Array(W * (h + 2));
  for (let y = 0; y < h; y++) img.set(bin.subarray(y * w, (y + 1) * w), (y + 1) * W + 1);
  let ink: number[] = []; // only what is still ink is looked at: most of a picture is empty
  for (let i = 0; i < img.length; i++) if (img[i]) ink.push(i);
  let changed = true, rounds = 0;
  while (changed) {
    changed = false; rounds++;
    for (let pass = 0; pass < 2; pass++) {
      const del: number[] = [];
      for (const i of ink) {
        const N = img[i - W], NE = img[i - W + 1], E = img[i + 1], SE = img[i + W + 1];
        const S = img[i + W], SW = img[i + W - 1], L = img[i - 1], NW = img[i - W - 1];
        const b = N + NE + E + SE + S + SW + L + NW;
        if (b < least || b > 6) continue;
        // changes from background to ink around the pixel
        const a = (NE & ~N) + (E & ~NE) + (SE & ~E) + (S & ~SE) + (SW & ~S) + (L & ~SW) + (NW & ~L) + (N & ~NW);
        if (a !== 1) continue;
        if (pass === 0 ? N * E * S || E * S * L : N * E * L || N * S * L) continue;
        del.push(i);
      }
      for (const i of del) img[i] = 0;
      if (del.length) { changed = true; ink = ink.filter((i) => img[i]); }
    }
  }
  const sk = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) sk.set(img.subarray((y + 1) * W + 1, (y + 1) * W + 1 + w), y * w);
  if (least === 2) {
    // how far ink lies from the skeleton, walking through ink: never much more than half the pen, unless a stroke is gone
    const far = new Int16Array(w * h).fill(-1), todo: number[] = [];
    for (let i = 0; i < sk.length; i++) if (sk[i]) { far[i] = 0; todo.push(i); }
    for (let n = 0; n < todo.length; n++) {
      const i = todo[n], x = i % w;
      if (far[i] > 1.5 * rounds + 2) return zhangSuen(bin, w, h, 3);
      for (const q of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (q >= 0 && q < bin.length && bin[q] && far[q] < 0) { far[q] = far[i] + 1; todo.push(q); }
    }
  }
  return sk;
}

const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

function neighbours(sk: Uint8Array, w: number, h: number, x: number, y: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [dx, dy] of N8) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < w && ny < h && sk[ny * w + nx]) out.push([nx, ny]);
  }
  return out;
}

/** Walk along the skeleton from an endpoint. Stops at a real junction or after max steps. */
function trace(sk: Uint8Array, w: number, h: number, start: [number, number], max: number) {
  const path: [number, number][] = [start];
  const seen = new Set([start[1] * w + start[0]]);
  let junction = false;
  while (path.length < max) {
    const [x, y] = path[path.length - 1];
    const next = neighbours(sk, w, h, x, y).filter(([nx, ny]) => !seen.has(ny * w + nx));
    if (!next.length) break;
    // Several candidates that touch each other are just a staircase, not a fork.
    if (next.some((a) => next.some((b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > 1))) { junction = true; break; }
    const step = next.find(([nx, ny]) => nx === x || ny === y) ?? next[0]; // prefer 4-neighbour
    for (const [nx, ny] of next) seen.add(ny * w + nx);
    path.push(step);
  }
  return { path, junction };
}

function localWidth(alpha: Uint8Array, w: number, h: number, x: number, y: number, nx: number, ny: number) {
  let n = 1;
  for (const s of [1, -1]) {
    for (let t = 0.5; t < 40; t += 0.5) {
      const px = Math.round(x + s * nx * t), py = Math.round(y + s * ny * t);
      if (px < 0 || py < 0 || px >= w || py >= h || alpha[py * w + px] < 128) break;
      n += 0.5;
    }
  }
  return n;
}

export interface Analysis { entry: Anchor | null; exit: Anchor | null; strokeW: number; connected: boolean }

/** Find entry/exit strokes via skeleton endpoints, mean stroke width and whether the ink is one joined stroke. */
export function analyze(alpha: Uint8Array, w: number, h: number, baseline: number): Analysis {
  const bin = alpha.map((a) => (a >= 128 ? 1 : 0));
  let ink = 0;
  for (const a of alpha) ink += a / 255;
  const sk = zhangSuen(bin, w, h);
  let skLen = 0;
  for (const v of sk) skLen += v;
  const strokeW = skLen ? Math.max(1, ink / skLen) : 1;

  // Prune short spurs that thinning leaves at stroke corners.
  const spur = Math.max(6, Math.round(1.2 * strokeW));
  const endpoints = () => {
    const out: [number, number][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (sk[y * w + x] && neighbours(sk, w, h, x, y).length === 1) out.push([x, y]);
    }
    return out;
  };
  for (const e of endpoints()) {
    const { path, junction } = trace(sk, w, h, e, spur);
    if (junction && path.length < spur) for (const [x, y] of path) sk[y * w + x] = 0;
  }

  const xh = XH * MM;
  const cands = endpoints().map((e) => {
    const { path } = trace(sk, w, h, e, 16);
    const inner = path.slice(Math.min(6, path.length - 1));
    const ix = inner.reduce((s, p) => s + p[0], 0) / inner.length;
    const iy = inner.reduce((s, p) => s + p[1], 0) / inner.length;
    const len = Math.hypot(e[0] - ix, e[1] - iy) || 1;
    const out = { dx: (e[0] - ix) / len, dy: (e[1] - iy) / len }; // pen arriving at the endpoint
    const q = path[Math.min(3, path.length - 1)];
    const lw = Math.min(2 * strokeW, localWidth(alpha, w, h, q[0], q[1], -out.dy, out.dx));
    return { x: e[0], y: e[1], out, w: lw };
  }).filter((c) => c.y > baseline - 1.4 * xh && c.y < baseline + 0.4 * xh);

  let exit: Anchor | null = null, entry: Anchor | null = null, best = -Infinity, bestIn = -Infinity;
  for (const c of cands) {
    const rel = c.x / Math.max(1, w - 1);
    const sOut = c.x + 0.25 * c.y, sIn = -c.x + 0.25 * c.y;
    if (rel >= 0.55 && c.out.dx > -0.3 && sOut > best) {
      best = sOut;
      exit = { x: c.x, y: c.y, dx: c.out.dx, dy: c.out.dy, w: c.w };
    }
    // At the entry the pen moves into the glyph, i.e. opposite to the trace direction.
    if (rel <= 0.45 && -c.out.dx > -0.3 && sIn > bestIn) {
      bestIn = sIn;
      entry = { x: c.x, y: c.y, dx: -c.out.dx, dy: -c.out.dy, w: c.w };
    }
  }

  const { comps } = components(bin, w, h);
  const big = comps.filter((c) => c.size > 0.02 * ink);
  const widest = big.reduce((m, c) => Math.max(m, c.x1 - c.x0 + 1), 0);
  return { entry, exit, strokeW, connected: widest >= 0.8 * w };
}
