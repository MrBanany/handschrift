import { penWidth, widen } from '../glyphstore/pen';
import type { Anchor, Variant } from '../glyphstore/types';
import { analyze, components } from '../segmentation/analyze';
import { MM, XH } from '../template/layout';

// Characters the notes don't contain, put together from ink the writer already has: ä from an a and the dots of an ü, a colon from two full
// stops, a closing bracket from an opening one. Letters themselves are never made up.

const MADE = 'derived:', MAX = 3, M = 3; // M: empty px around a piece of ink
export const MORE = `${MADE}more:`; // no character's own name begins like this
export const isDerived = (v: { src: string }) => v.src.startsWith(MADE);
/** Put-together samples only fill a gap: as soon as the writer's own sample of a character is there, they step back. (And return when it is deleted.) */
export function settle<T extends { src: string; key: string }>(vs: T[]): T[] {
  const real = new Map<string, number>(), more = new Map<string, number>();
  for (const v of vs) if (!isDerived(v)) real.set(v.key, (real.get(v.key) ?? 0) + 1);
  // further samples made from a written letter (glyphstore/grow) fill up to three, so each written one pushes one out, and never stand alone
  const room = (key: string) => { const n = real.get(key) ?? 0, m = (more.get(key) ?? 0) + 1; more.set(key, m); return n > 0 && n + m <= 3; };
  return vs.filter((v) => !isDerived(v) || (v.src.startsWith(MORE) ? room(v.key) : !real.has(v.key)));
}

/** One connected piece of ink with M empty px around it. Bounds of the ink in px: x from the sample's left edge, y from the baseline (up is negative). n: size. */
interface Ink { x0: number; x1: number; y0: number; y1: number; n: number; a: Uint8Array }
const wide = (i: Ink) => Math.round(i.x1 - i.x0) + 1, tall = (i: Ink) => Math.round(i.y1 - i.y0) + 1, midX = (i: Ink) => (i.x0 + i.x1) / 2, midY = (i: Ink) => (i.y0 + i.y1) / 2;
const shift = (i: Ink, dx: number, dy: number): Ink => ({ ...i, x0: i.x0 + dx, x1: i.x1 + dx, y0: i.y0 + dy, y1: i.y1 + dy });
/** Moved so that its middle lies there. */
const at = (i: Ink, x: number, y: number) => shift(i, x - midX(i), y - midY(i));
const middle = (l: Ink[]) => [(Math.min(...l.map((i) => i.x0)) + Math.max(...l.map((i) => i.x1))) / 2, (Math.min(...l.map((i) => i.y0)) + Math.max(...l.map((i) => i.y1))) / 2];
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
/** The first of these that yields anything. */
const first = <T,>(...l: (() => T[])[]) => l.reduce<T[]>((r, f) => (r.length ? r : f()), []);
/** Without the ones far off the usual (a bad cut, a slip of the pen). */
const usual = <T,>(l: T[], f: (t: T) => number, slack: number) => { const m = median(l.map(f)); return l.length < 3 ? l : l.filter((t) => Math.abs(f(t) - m) <= slack); };

/** The separate pieces of a sample, soft edges included, top one first. */
function pieces(v: Variant): Ink[] {
  const { w, h, alpha } = v, { labels, comps } = components(alpha.map((a) => (a >= 128 ? 1 : 0)), w, h);
  const near = (x: number, y: number, c: number) => { for (let q = Math.max(0, y - 2); q <= Math.min(h - 1, y + 2); q++) for (let p = Math.max(0, x - 2); p <= Math.min(w - 1, x + 2); p++) if (labels[q * w + p] === c) return true; return false; };
  return comps.flatMap((c, id) => {
    if (c.size < 8) return [];
    const W = c.x1 - c.x0 + 1 + 2 * M, H = c.y1 - c.y0 + 1 + 2 * M, a = new Uint8Array(W * H);
    for (let y = Math.max(0, c.y0 - M); y <= Math.min(h - 1, c.y1 + M); y++) for (let x = Math.max(0, c.x0 - M); x <= Math.min(w - 1, c.x1 + M); x++) {
      const p = y * w + x;
      if (alpha[p] && (labels[p] === id || (labels[p] < 0 && near(x, y, id)))) a[(y - c.y0 + M) * W + x - c.x0 + M] = alpha[p];
    }
    return [{ x0: c.x0, x1: c.x1, y0: c.y0 - v.baseline, y1: c.y1 - v.baseline, n: c.size, a }];
  }).sort((a, b) => midY(a) - midY(b));
}

/** Pieces laid into one bitmap. Whole px only, so the ink stays as sharp as it was. The first `letter` pieces are the letter (the rest are dots); base: whose joins it keeps. */
function put(key: string, nr: number, inks: Ink[], base?: Variant, letter = inks.length): Variant {
  const o = inks[0], on = inks.map((i) => shift(i, Math.round(i.x0 - o.x0) - (i.x0 - o.x0), Math.round(i.y0 - o.y0) - (i.y0 - o.y0)));
  const X = Math.min(...on.map((i) => i.x0)) - M, Y = Math.min(...on.map((i) => i.y0)) - M;
  const w = Math.round(Math.max(...on.map((i) => i.x1)) - X) + 1 + M, h = Math.round(Math.max(...on.map((i) => i.y1)) - Y) + 1 + M;
  const alpha = new Uint8Array(w * h), draw = (i: Ink) => {
    const W = wide(i) + 2 * M, dx = Math.round(i.x0 - M - X), dy = Math.round(i.y0 - M - Y);
    i.a.forEach((a, p) => { const q = (dy + ((p / W) | 0)) * w + dx + (p % W); if (a > alpha[q]) alpha[q] = a; });
  };
  on.slice(0, letter).forEach(draw);
  // ends and stroke width are those of the letter: a dot is no place where the pen arrives
  const v: Variant = { src: `${MADE}${key}:${nr}`, key, w, h, alpha, baseline: -Y, ...analyze(alpha, w, h, -Y) };
  on.slice(letter).forEach(draw);
  const moved = (a: Anchor | null) => a && { ...a, x: a.x - X, y: a.y - base!.baseline - Y };
  if (base?.cut?.includes('l')) v.entry = moved(base.entry);
  if (base?.cut?.includes('r')) v.exit = moved(base.exit);
  if (base?.cut) v.cut = base.cut;
  return v;
}

/** The same dot, its edge d px further out. None gets smaller than 5 px, it would vanish. */
function thicker(i: Ink, d: number): Ink {
  const by = Math.max(Math.min(0, 2.5 - Math.min(wide(i), tall(i)) / 2), Math.min(1.5, d));
  return Math.abs(by) < 0.5 ? i : { ...i, a: widen({ w: wide(i) + 2 * M, h: tall(i) + 2 * M, alpha: i.a } as Variant, by).alpha };
}
/** Upside down and back to front at once: "(" becomes ")" and still leans the same way. */
const turned = (i: Ink): Ink => ({ ...i, a: Uint8Array.from(i.a).reverse() });
/** A dash made longer or shorter in its middle, its ends stay as they are. */
function stretched(i: Ink, len: number): Ink {
  const L = wide(i), N = Math.max(4, Math.round(len)), e = Math.min(L, N) / 4, W = L + 2 * M, V = N + 2 * M, H = tall(i) + 2 * M, a = new Uint8Array(V * H);
  for (let x = 0; x < V; x++) {
    const t = x - M, u = M + (t <= e ? t : t >= N - 1 - e ? t + L - N : e + ((t - e) * (L - 1 - 2 * e)) / (N - 1 - 2 * e)), p = Math.floor(u), f = u - p;
    for (let y = 0; y < H; y++) a[y * V + x] = i.a[y * W + p] * (1 - f) + (f ? i.a[y * W + p + 1] * f : 0);
  }
  return { ...i, x1: i.x0 + N - 1, a };
}

/** A letter taken apart: its body and what stands above it. top: where the body begins, mid: where the ink of its upper part lies on average (that is what dots are aimed at, also in slanted writing). */
interface Parts { v: Variant; body: Ink[]; marks: Ink[]; top: number; mid: number }
function split(v: Variant, xh: number): Parts | null {
  const all = pieces(v);
  if (!all.length) return null;
  const main = all.reduce((a, b) => (b.n > a.n ? b : a)), W = wide(main) + 2 * M, marks = all.filter((i) => i !== main && midY(i) < main.y0 + 0.35 * tall(main) && (i.n < 0.4 * main.n || Math.max(wide(i), tall(i)) < 0.45 * xh));
  let sum = 0, n = 0;
  for (let y = M; y < Math.min(tall(main), 0.5 * xh) + M; y++) for (let x = 0; x < W; x++) if (main.a[y * W + x] >= 128) { sum += x; n++; }
  return { v, body: [main, ...all.filter((i) => i !== main && !marks.includes(i))], marks, top: main.y0, mid: main.x0 - M + sum / n };
}

/** How far these dots must go up so that they don't touch the letter below them (px). */
function lift(dots: Ink[], body: Ink[], air: number): number {
  let up = 0;
  for (const d of dots) for (const b of body) for (let x = Math.max(d.x0 - air, b.x0); x <= Math.min(d.x1 + air, b.x1); x++) {
    const W = wide(b) + 2 * M, c = Math.round(x - b.x0) + M;
    for (let y = M; y < tall(b) + M; y++) if (b.a[y * W + c] >= 128) { up = Math.max(up, d.y1 + air - (b.y0 + y - M)); break; }
  }
  return up;
}

/** The dots of an umlaut. dx, up: their middle, right of and above the middle of the letter's top. */
interface Dots { inks: Ink[]; dx: number; up: number; pen: number }

/** Characters that can be put together from ink the writer already has: up to three samples of each, from different samples. Only for characters that are missing. */
export function derive(have: Variant[]): Variant[] {
  const by = new Map<string, Variant[]>(), out: Variant[] = [];
  for (const v of have) if (!isDerived(v)) by.set(v.key, [...(by.get(v.key) ?? []), v]);
  const lacks = (k: string) => !by.has(k);
  const topOf = (v: Variant) => { const p = v.alpha.findIndex((a) => a >= 128); return p < 0 ? NaN : v.baseline - Math.floor(p / v.w); };
  const heightOf = (re: RegExp, or: number) => median([...by].filter(([k]) => re.test(k)).flatMap(([, l]) => l.map(topOf)).filter((t) => t > 0)) || or;
  const xh = heightOf(/^[acemnorsuvwxz]$/, XH * MM), caps = heightOf(/^[A-Z]$/, 1.65 * xh);

  // ---- umlauts
  const parts = (ks: string) => [...ks].flatMap((k) => by.get(k) ?? []).map((v) => split(v, xh)).filter((p): p is Parts => !!p);
  const dotsOf = (p: Parts): Dots => { const [x, y] = middle(p.marks); return { inks: p.marks, dx: x - p.mid, up: p.top - y, pen: penWidth(p.v) }; };
  const typical = (l: Dots[]) => usual(usual(l, (d) => d.up, 0.25 * xh), (d) => d.dx, 0.3 * xh);
  const pairsIn = (ks: string) => typical(parts(ks).filter(({ marks: [a, b, c] }) => a && !c && (b ? Math.abs(midY(a) - midY(b)) < 0.35 * xh && Math.abs(midX(a) - midX(b)) > 0.12 * xh : wide(a) > 0.35 * xh && tall(a) < 0.6 * xh)) // two dots, or one dash
    .map((p) => dotsOf(p)).filter((d) => d.up > -0.5 * xh && d.up < 1.4 * xh));
  /** No umlaut to learn from: the dots of two i, as far apart as most people set them. */
  const fromI = (): Dots[] => {
    const all = typical(parts('ij').filter((p) => p.marks.length === 1 && Math.max(wide(p.marks[0]), tall(p.marks[0])) < 0.5 * xh).map((p) => dotsOf(p)));
    // a heavy dot beside a mere speck looks wrong: only dots like the clearest one go together
    const off = (d: Dots) => Math.abs(Math.log(d.inks[0].n / (2.2 * (d.pen || 5) ** 2))), best = [...all].sort((a, b) => off(a) - off(b))[0];
    const l = all.filter((d) => Math.max(d.inks[0].n / best.inks[0].n, best.inks[0].n / d.inks[0].n) < 1.8);
    return l.map((a, n) => {
      const b = l[(n + 1) % l.length], gap = Math.max(0.46 * xh, (wide(a.inks[0]) + wide(b.inks[0])) / 2 + 0.14 * xh), d = (a.up - b.up) / 4;
      return { inks: [at(a.inks[0], 0, -d), at(b.inks[0], gap, d)], dx: (a.dx + b.dx) / 2, up: (a.up + b.up) / 2, pen: (a.pen + b.pen) / 2 };
    });
  };
  // small and capital umlauts of one hand differ a little, its i differ more: then only part of the way from the usual place is taken over (measured on 44 handwritings)
  const less = (l: Dots[], k: number) => l.map((d) => ({ ...d, dx: 0.7 * d.dx, up: 0.34 * xh + k * (d.up - 0.34 * xh) }));
  const dotsFor = (big: boolean) => first(() => (big ? less(pairsIn('ÄÖÜ'), 1) : pairsIn('äöü')), () => less(pairsIn(big ? 'äöü' : 'ÄÖÜ'), 0.7), () => less(fromI(), 0.5));
  /** Good ones of a letter, and first one of each kind of cut: joined-up writing needs them for the start, the middle and the end of a word. */
  const bases = (k: string) => {
    const all = usual(usual(parts(k), (p) => p.top, 0.3 * xh), (p) => wide(p.body[0]), 0.5 * xh), whole = median(all.map((p) => p.body.length)), kinds = new Set<string>();
    const l = all.filter((p) => p.body.length <= whole); // more pieces than usual: a bit of a neighbour came along
    const each = l.filter(({ v }) => !kinds.has(v.cut ?? '') && kinds.add(v.cut ?? ''));
    return [...each, ...l.filter((p) => !each.includes(p))].slice(0, MAX);
  };
  for (const [plain, dotted] of ['aä', 'oö', 'uü', 'AÄ', 'OÖ', 'UÜ']) {
    if (lacks(dotted) && by.has(plain)) {
      const from = dotsFor(plain < 'a');
      if (from.length) bases(plain).forEach((p, n) => {
        const d = from[n % from.length], pen = penWidth(p.v), [x, y] = middle(d.inks);
        const inks = d.inks.map((i) => shift(thicker(i, pen && d.pen ? (pen - d.pen) / 2 : 0), p.mid + d.dx - x, p.top - d.up - y)), up = lift(inks, p.body, 0.06 * xh);
        out.push(put(dotted, n, [...p.body, ...inks.map((i) => shift(i, 0, -up))], p.v, p.body.length));
      });
    }
    if (lacks(plain) && by.has(dotted)) bases(dotted).filter((p) => p.marks.length && p.marks.length < 3).forEach((p, n) => out.push(put(plain, n, p.body, p.v)));
  }

  // ---- signs: one list of pieces per sample
  const signs = (k: string, n: number) => (by.get(k) ?? []).map(pieces).filter((l) => l.length === n);
  const make = (key: string, n: number, inks: (i: number) => Ink[]) => { for (let i = 0; lacks(key) && i < Math.min(MAX, n); i++) out.push(put(key, i, inks(i))); };
  const pick = (l: Ink[], i: number) => l[i % l.length], small = (i: Ink) => Math.max(wide(i), tall(i)) < 0.45 * xh;
  const colons = signs(':', 2).filter((l) => l.every(small)), semis = signs(';', 2).filter((l) => small(l[0]));
  // a full stop is also in : ! ? and, one floor up, in ;
  const stops = first(() => signs('.', 1).flat().filter(small), () => [...colons.map((l) => l[1]), ...[...signs('!', 2), ...signs('?', 2)].map((l) => l[1]).filter(small), ...semis.map((l) => l[0])].map((i) => at(i, midX(i), -0.12 * xh)));
  const commas = first(() => signs(',', 1).flat(), () => semis.map((l) => l[1]));
  make('.', stops.length, (i) => [stops[i]]);
  make(',', commas.length, (i) => [commas[i]]);
  // the upper dot of : and ; stands 0.8 x-heights up, a little to the right
  const over = (low: Ink, like: Ink[][], dot: Ink, i: number) => { const l = like.length ? like[i % like.length] : null; return at(dot, midX(low) + (l ? midX(l[0]) - midX(l[1]) : 0.07 * xh), l ? midY(l[0]) : -0.8 * xh); };
  if (stops.length) {
    make(':', stops.length, (i) => [stops[i], over(stops[i], semis, pick(stops, i + 1), i)]);
    make(';', commas.length, (i) => [commas[i], over(commas[i], colons, pick(stops, i), i)]);
  }
  const dash = signs('-', 1).flat(), long = signs('–', 1).flat(), level = median([...dash, ...long].map(midY)) || -0.6 * xh, len = median(dash.map(wide));
  make('–', dash.length, (i) => [stretched(dash[i], Math.min(1.5 * wide(dash[i]), 1.5 * xh))]);
  make('-', long.length, (i) => [stretched(long[i], Math.min(wide(long[i]), 0.7 * xh))]);
  // two dashes, never the same one twice
  if (dash.length > 1) make('=', dash.length, (i) => [0, 1].map((n) => { const d = pick(dash, i + n); return at(stretched(d, 0.7 * Math.max(len, 0.7 * xh) + 0.3 * wide(d)), 0.5 * len, level + (n ? 0.18 : -0.18) * xh); }));
  make('·', stops.length, (i) => [at(stops[i], midX(stops[i]), level)]);
  for (const [a, b] of ['()', ')(', '[]', '][', '<>', '><']) { const l = usual(signs(a, 1).flat(), tall, 0.4 * xh); make(b, l.length, (i) => [turned(l[i])]); }
  // quotes: an apostrophe is half of one, or a comma up high
  const half = first(() => signs("'", 1).flat(), () => signs('"', 2).flat(), () => commas.map((c) => shift(c, 0, -Math.max(caps, 1.4 * xh) - c.y0)));
  make("'", half.length, (i) => [half[i]]);
  make('"', half.length, (i) => { const a = half[i], b = pick(half, i + 1); return [a, shift(b, midX(a) - midX(b) + Math.max(0.3 * xh, (wide(a) + wide(b)) / 2 + 0.1 * xh), 0)]; });
  return out;
}
