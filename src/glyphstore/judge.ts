import { traced } from '../export/goodnotes';
import { components } from '../segmentation/analyze';
import { unclear } from './legible';
import { penWidth } from './pen';
import type { Variant } from './types';

// Is a made-up sample good enough to be kept? It is measured by the lines its picture gives (never by known pen strokes, or a made one and a written one could not be compared), against what it was made from: the hand's own letter,
// or the plain form of a sign. Nothing here knows alphabets: what stays this close to a written letter reads as that letter.

type Pt = [number, number];
interface Line { pts: Pt[]; w: number }

/** parts: pieces of ink. holes: closed loops one can see; eyes: those too big to run shut unnoticed. corners: sharp turns. curl: how much the line winds per x-height. bare: share of ink no line follows; undrawn: a piece of ink is lost altogether. */
interface Look { top: number; foot: number; wide: number; parts: { y0: number; y1: number; n: number }[]; holes: number; eyes: number; corners: number; curl: number; bare: number; undrawn: boolean; pen: number; lines: Line[]; at: Pt }

/** The pixels the lines cover, 2 px to spare. */
export function near(lines: Line[], w: number, h: number): Uint8Array {
  const on = new Uint8Array(w * h);
  for (const l of lines) l.pts.forEach((b, k) => {
    const a = l.pts[Math.max(0, k - 1)], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) || 1, r = l.w / 2 + 2;
    for (let i = 0; i <= n; i++) {
      const cx = a[0] + ((b[0] - a[0]) * i) / n, cy = a[1] + ((b[1] - a[1]) * i) / n;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, cx + r); x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) on[y * w + x] = 1;
    }
  });
  return on;
}

const looks = new WeakMap<Uint8Array, Look>();
export function look(v: Variant, xh: number): Look {
  const known = looks.get(v.alpha);
  if (known) return known;
  const { w, h, alpha } = v, bin = alpha.map((a) => +(a >= 128)), lines: Line[] = traced(v), pen = penWidth(v) || v.strokeW || 5;
  const { labels, comps } = components(bin, w, h), drawn = near(lines, w, h);
  let ink = 0, bare = 0;
  const lost = comps.map(() => 0);
  for (let i = 0; i < bin.length; i++) if (bin[i]) { ink++; if (!drawn[i]) { bare++; lost[labels[i]]++; } }
  // background that does not reach the edge of the picture
  const air = components(bin.map((b) => 1 - b), w, h).comps.filter((c) => c.x0 > 0 && c.y0 > 0 && c.x1 < w - 1 && c.y1 < h - 1 && c.size > 2 * pen * pen);
  let corners = 0, turn = 0, long = 0;
  const step = Math.max(2, pen / 2);
  for (const { pts } of lines) {
    // directions over a pen's width, at even steps: the little corners of the drawn polygon are none
    const q: Pt[] = [pts[0]];
    let rest = step;
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k], l = Math.hypot(bx - ax, by - ay);
      for (; rest <= l; rest += step) q.push([ax + ((bx - ax) * rest) / l, ay + ((by - ay) * rest) / l]);
      rest -= l; long += l;
    }
    let last = -9;
    for (let k = 2; k + 2 < q.length; k++) {
      const d = Math.atan2(q[k + 2][1] - q[k][1], q[k + 2][0] - q[k][0]) - Math.atan2(q[k][1] - q[k - 2][1], q[k][0] - q[k - 2][0]), a = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      turn += a / 2; // each turn is seen from two places
      if (a > 1.5 && k > last + 3) { corners++; last = k; }
    }
  }
  const parts = comps.filter((c) => c.size > 4), x0 = Math.min(...parts.map((c) => c.x0));
  const out: Look = {
    top: Math.min(...parts.map((c) => c.y0)) - v.baseline, foot: Math.max(...parts.map((c) => c.y1)) - v.baseline, wide: Math.max(...parts.map((c) => c.x1)) - x0,
    parts: parts.map((c) => ({ y0: c.y0, y1: c.y1, n: c.size })), holes: air.length, eyes: air.filter((c) => c.size > 6 * pen * pen).length, corners, curl: (turn * xh) / (long || 1), bare: bare / (ink || 1),
    undrawn: comps.some((c, i) => c.size > 4 && lost[i] > 0.5 * c.size), pen, lines, at: [x0, v.baseline],
  };
  looks.set(alpha, out);
  return out;
}

/** The furthest any point of one drawing lies from the other (px), both laid on the line and left edge to left edge. */
function apart(a: Look, b: Look): number {
  const walk = (l: Look) => l.lines.flatMap(({ pts }) => pts.flatMap((p, k): Pt[] => {
    const q = pts[Math.max(0, k - 1)], n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 4) || 1;
    return Array.from({ length: n }, (_, i): Pt => [q[0] + ((p[0] - q[0]) * (i + 1)) / n - l.at[0], q[1] + ((p[1] - q[1]) * (i + 1)) / n - l.at[1]]);
  }));
  const P = walk(a), Q = walk(b), far = (from: Pt[], to: Pt[]) => { let m = 0; for (const p of from) { let d = Infinity; for (const q of to) d = Math.min(d, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2); m = Math.max(m, d); } return m; };
  return P.length && Q.length ? Math.sqrt(Math.max(far(P, Q), far(Q, P))) : Infinity;
}

/** How far (x-heights) a further sample should be from its model: nearer, and two of them in one word look copied. */
const APART = 0.17;
/** What is meant to differ from the model. marks: pieces of ink added above it (joined: below and grown onto it, ç), size, wide: how much taller and wider. */
export interface Plan { marks?: number; joined?: boolean; size?: number; wide?: number }

/**
 * why: what speaks against keeping a made sample ("" if nothing does). cost: how far it is from the best one could wish, smaller is better.
 * model: what it was made from. xh: height of this hand's small letters (px), pen: its usual stroke width.
 */
export function judge(v: Variant, model: Variant, xh: number, pen: number, { marks = 0, joined = false, size = 1, wide = size }: Plan = {}): { why: string; cost: number } {
  const a = look(v, xh), m = look(model, xh), no = (why: string) => ({ why, cost: Infinity }), added = joined ? 0 : marks;
  if (a.undrawn || a.bare > Math.max(0.07, m.bare + 0.03)) return no('Strich fehlt');
  // fewer pieces are fine where the line bridges a tiny gap in the ink (E, K), not where a dot has to stand apart
  if (a.parts.length > m.parts.length + added) return no('zerfallen');
  if (added ? a.parts.length < added + 1 : unclear(v) && !unclear(model)) return no('hängt zusammen');
  if (a.eyes > m.holes) return no('Schlaufe zu viel');
  if (a.holes < m.eyes) return no('Schlaufe zu');
  if (a.corners > m.corners + 1 + marks) return no('Zacke');
  if (a.pen < 0.75 * Math.min(m.pen, pen) || a.pen > 1.3 * Math.max(m.pen, pen)) return no('Strichdicke');
  if (added) {
    const top = [...a.parts].sort((p, q) => p.y1 - q.y1), dots = top.slice(0, added), body = top.slice(added).reduce((p, q) => (q.n > p.n ? q : p));
    const gap = (body.y0 - Math.max(...dots.map((d) => d.y1))) / xh, big = Math.max(...dots.map((d) => d.n)), small = Math.min(...dots.map((d) => d.n));
    if (gap < 0.04) return no('zu nah am Buchstaben');
    if (gap > 0.75) return no('zu weit weg');
    if (big > 2.2 * small) return no('Punkte ungleich');
    if (small < 0.6 * pen * pen) return no('Punkt zu klein');
    return { why: '', cost: Math.abs(gap - 0.25) + (0.3 * (big - small)) / big };
  }
  if (joined) return { why: '', cost: Math.abs(a.curl - m.curl) };
  if (a.curl > 1.2 * m.curl * Math.max(1, 2 / (size + wide)) + 0.5) return no('zittrig');
  const off = [a.top - m.top * size, a.foot - m.foot * size, a.wide - m.wide * wide].map((d) => Math.abs(d) / xh);
  if (off[0] > 0.18 * size || off[1] > 0.18 * size || off[2] > Math.max(0.22, (0.2 * (m.foot - m.top)) / xh) * size) return no('Größe');
  const far = size === 1 ? apart(a, m) / xh : 0;
  return far > 0.3 ? no('Form') : { why: '', cost: (size === 1 ? Math.abs(far - APART) : 0) + Math.max(0, a.curl - m.curl) + Math.abs(a.pen / m.pen - 1) + Math.max(0, a.bare - m.bare) };
}

/** A hand's samples of one character, the most typical and cleanest first: what is made from them should look like the usual one, not like a slip. */
export function finest(l: Variant[], xh: number): Variant[] {
  if (l.length < 2) return l;
  const s = l.map((v) => look(v, xh)), mid = (f: (k: Look) => number) => s.map(f).sort((a, b) => a - b)[s.length >> 1], top = mid((k) => k.top), foot = mid((k) => k.foot), wide = mid((k) => k.wide);
  const cost = (k: Look, v: Variant) => (unclear(v) ? 9 : 0) + (k.undrawn ? 5 : 0) + 5 * k.bare + (Math.abs(k.top - top) + Math.abs(k.foot - foot) + 0.5 * Math.abs(k.wide - wide)) / xh + 0.1 * (k.corners + k.curl)
    + s.reduce((n, o) => n + (o === k ? 0 : Math.min(1, apart(k, o) / xh)), 0) / (s.length - 1);
  return l.map((v, i) => ({ v, c: cost(s[i], v) })).sort((a, b) => a.c - b.c).map((x) => x.v);
}
