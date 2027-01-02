import { glyphLines, tidy, traced } from '../export/goodnotes';
import { MORE, derive, isDerived } from '../scan/derive';
import { analyze } from '../segmentation/analyze';
import { MM, XH } from '../template/layout';
import { finest, judge, look, type Plan } from './judge';
import { penWidth } from './pen';
import { SCHOOL, SYMBOLS, bend, curve, dice, ring } from './symbols';
import type { Anchor, Variant } from './types';

// What the app makes up for a handwriting on request: characters it lacks (put together from its own ink where that works, else drawn
// with its pen width, slant and height) and further samples of letters it has only one or two of. All of it is marked (isDerived),
// steps back behind written samples (settle) and is stored like them, so it is in the backup. Letters are never made up; only C O S V W X Z and c o s v w x z stand in for each other.

type Pt = [number, number];
interface Line { pts: Pt[]; w: number }
interface Hand { xh: number; slant: number; pen: number }

const median = (xs: number[]) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
/** Height of the small letters (px) and how far the stems lean (dx per px up). */
export function stance(real: Variant[]): Omit<Hand, 'pen'> {
  const top = (v: Variant) => { const p = v.alpha.findIndex((a) => a >= 128); return p < 0 ? NaN : v.baseline - Math.floor(p / v.w); };
  const xh = median(real.filter((v) => /^[acemnorsuvwxz]$/.test(v.key)).map(top).filter((t) => t > 0)) || XH * MM;
  // above the small letters b d h k l are nothing but their stem: a line through that ink is the slant
  const lean = (v: Variant) => {
    const y1 = Math.round(v.baseline - 1.1 * xh), pts: Pt[] = [];
    for (let y = 0; y < Math.min(y1, v.h); y++) for (let x = 0; x < v.w; x++) if (v.alpha[y * v.w + x] >= 128) pts.push([x, y]);
    const my = pts.reduce((s, p) => s + p[1], 0) / pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const vy = pts.reduce((s, p) => s + (p[1] - my) ** 2, 0);
    return pts.length && vy / pts.length > (0.08 * xh) ** 2 ? -pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / vy : NaN;
  };
  // stems that lean this way and that have no common slant: then signs stand upright
  const stems = real.filter((v) => /^[bdhkl]$/.test(v.key)).map(lean).filter(Number.isFinite), m = median(stems) || 0, spread = median(stems.map((s) => Math.abs(s - m))) || 0;
  const slant = Math.max(-0.4, Math.min(0.4, m * Math.max(0, Math.min(1, 1.6 - spread / (Math.abs(m) || 1)))));
  return { xh, slant };
}
/** … and the pen's width (px). */
export function hand(real: Variant[]): Hand {
  const pen = median(real.filter((v) => /^[a-zA-Z0-9]$/.test(v.key)).map(penWidth).filter((p) => p > 0)) || median(real.map((v) => v.strokeW)) || 5;
  return { ...stance(real), pen };
}

/** Pen lines (px, pixel centres at .5) as a bitmap; x0, y0: where its corner lies. A line of one point is a dot. */
function raster(lines: Line[]) {
  const all = lines.flatMap((l) => l.pts), pad = Math.ceil(Math.max(...lines.map((l) => l.w)) / 2) + 3;
  const x0 = Math.floor(Math.min(...all.map((p) => p[0]))) - pad, y0 = Math.floor(Math.min(...all.map((p) => p[1]))) - pad;
  const w = Math.ceil(Math.max(...all.map((p) => p[0]))) + pad - x0, h = Math.ceil(Math.max(...all.map((p) => p[1]))) + pad - y0, alpha = new Uint8Array(w * h);
  for (const l of lines) for (let k = 0; k < l.pts.length; k++) {
    const r = l.w / 2, [ax, ay] = l.pts[Math.max(0, k - 1)], [bx, by] = l.pts[k], dx = bx - ax, dy = by - ay;
    for (let y = Math.floor(Math.min(ay, by) - r - 1); y <= Math.ceil(Math.max(ay, by) + r); y++) for (let x = Math.floor(Math.min(ax, bx) - r - 1); x <= Math.ceil(Math.max(ax, bx) + r); x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      const a = 255 * Math.max(0, Math.min(1, r + 0.5 - Math.sqrt((px - t * dx) ** 2 + (py - t * dy) ** 2))), i = (y - y0) * w + x - x0;
      if (a > alpha[i]) alpha[i] = a;
    }
  }
  return { alpha, w, h, x0, y0 };
}

/**
 * Strokes given in x-heights (as in SYMBOLS) written by this hand: its height, slant and pen, no two quite the same. at: where the strokes' origin lies (px).
 */
function write(strokes: Pt[][], name: string, h: Hand, at: Pt = [0, 0]): Line[] {
  const rand = dice(name), rot = rand() * 0.03, sc = 1 + rand() * 0.05, give = bend(rand, 0.045);
  const xs = strokes.flat().map((p) => p[0]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cs = Math.cos(rot) * sc, sn = Math.sin(rot) * sc;
  return strokes.map((s) => {
    const ox = rand() * 0.03, oy = rand() * 0.03;
    const pts = curve(s, 0.08).map((p): Pt => {
      const q = give(p), jx = q[0] + ox, jy = q[1] + oy;
      const rx = cx + (jx - cx) * cs - (jy + 0.5) * sn, ry = -0.5 + (jx - cx) * sn + (jy + 0.5) * cs; // tilt and size around the middle: it stays at its height
      return [at[0] + (rx - ry * h.slant) * h.xh, at[1] + ry * h.xh];
    });
    return { pts, w: s.length === 1 ? Math.max(1.5 * h.pen, 0.12 * h.xh) : h.pen };
  });
}

/** Signs that SYMBOLS has no strokes for, because nearly every handwriting brings its own. */
const SIGNS: Record<string, Pt[][]> = {
  '(': [[[0.45, -1.6], [0.2, -1.1], [0.14, -0.6], [0.2, -0.1], [0.45, 0.35]]],
  ')': [[[0.1, -1.6], [0.35, -1.1], [0.41, -0.6], [0.35, -0.1], [0.1, 0.35]]],
  '/': [[[0.85, -1.6], [0.05, 0.2]]],
  '!': [[[0.2, -1.55], [0.2, -0.42]], [[0.2, -0.04]]],
  '?': [[[0.05, -1.25], [0.16, -1.48], [0.4, -1.57], [0.66, -1.42], [0.7, -1.16], [0.5, -0.86], [0.39, -0.66], [0.38, -0.42]], [[0.38, -0.04]]],
  '-': [[[0, -0.5], [0.55, -0.5]]],
  '.': [[[0.15, -0.05]]],
  ',': [[[0.2, -0.1], [0.08, 0.24]]],
  ':': [[[0.18, -0.75]], [[0.15, -0.05]]],
  ';': [[[0.22, -0.75]], [[0.2, -0.1], [0.08, 0.24]]],
  '–': [[[0, -0.5], [0.95, -0.5]]],
  "'": [[[0.16, -1.6], [0.1, -1.25]]],
  '"': [[[0.16, -1.6], [0.1, -1.25]], [[0.42, -1.6], [0.36, -1.25]]],
  '€': [[[1, -1.32], [0.82, -1.47], [0.6, -1.5], [0.33, -1.25], [0.22, -0.75], [0.33, -0.25], [0.6, 0], [0.82, -0.04], [1, -0.18]], [[0, -0.92], [0.75, -0.92]], [[0, -0.6], [0.7, -0.6]]],
  '%': [ring(0.28, -1.28, 0.17, 0.24), [[1, -1.55], [0.15, 0.05]], ring(0.9, -0.25, 0.17, 0.24)],
};

/** Accents: on which letter, the stroke in x-heights from the top of that letter (ç: from its foot). */
const ACCENTS: Record<string, [string, Pt[], boolean?]> = {
  'é': ['e', [[-0.1, -0.16], [0.27, -0.62]]], 'è': ['e', [[0.12, -0.16], [-0.25, -0.6]]], 'ê': ['e', [[-0.24, -0.14], [0, -0.44], [0.24, -0.14]]],
  'à': ['a', [[0.12, -0.16], [-0.25, -0.6]]], 'ñ': ['n', [[-0.3, -0.2], [-0.15, -0.34], [0, -0.26], [0.15, -0.18], [0.3, -0.32]]],
  'ç': ['c', [[0.04, 0.04], [0.11, 0.18], [0.06, 0.32], [-0.08, 0.36]], true],
};

const ACUTE: Pt[][] = [ACCENTS['é'][1]], GRAVE: Pt[][] = [ACCENTS['è'][1]], HAT: Pt[][] = [ACCENTS['ê'][1]], DOTS: Pt[][] = [[[-0.2, -0.3]], [[0.2, -0.3]]], BAR: Pt[][] = [[[-0.28, -0.28], [0.28, -0.3]]];
/** Every accent of the school languages (French, Spanish, Italian; Latin's long vowels), on small letters and capitals. */
const FOREIGN: [string, string, Pt[][]][] = [['aeiouAEIOU', 'áéíóúÁÉÍÓÚ', ACUTE], ['aeiouAE', 'àèìòùÀÈ', GRAVE], ['aeiouAEIOU', 'âêîôûÂÊÎÔÛ', HAT], ['eiEI', 'ëïËÏ', DOTS], ['aeiou', 'āēīōū', BAR], ['nN', 'ñÑ', [ACCENTS['ñ'][1]]], ['cC', 'çÇ', [ACCENTS['ç'][1]]]];
const inked = (v: Variant, y: number) => v.alpha.subarray(y * v.w, (y + 1) * v.w).some((a) => a >= 128);

/** An i without its dot, for î í ï; null if dot and stem cannot be told apart. */
function dotless(v: Variant, h: Hand): Variant | null {
  let y = 0;
  while (y < v.h && !inked(v, y)) y++;
  while (y < v.h && inked(v, y)) y++;
  if (y >= v.h || v.baseline - y < 0.7 * h.xh) return null;
  const { prof: _p, ink: _i, ...rest } = v, alpha = new Uint8Array(v.alpha);
  alpha.fill(0, 0, y * v.w);
  return { ...rest, alpha };
}

/**
 * What foreign-language texts need and a handwriting has no sample for, made from its own ink when the page is written (not stored):
 * accented letters, ¿ ¡ (its own ? ! turned round), „ (its own " down on the line), « ». raw: the samples as they came, for height and slant.
 */
export function foreign(have: Variant[], raw: Variant[]): Variant[] {
  const by = new Map<string, Variant[]>(), first = new Map(raw.filter((v) => !isDerived(v)).reverse().map((v) => [v.key, v])), out: Variant[] = [];
  for (const v of have) by.set(v.key, [...(by.get(v.key) ?? []), v]);
  if (!first.size) return out;
  const h = hand([...first.values()]), two = (key: string) => (by.get(key) ?? []).slice(0, PER_SIGN);
  for (const [on, keys, strokes] of FOREIGN) [...keys].forEach((key, i) => {
    if (!by.has(key)) two([...on][i]).forEach((b, n) => { const base = [...on][i] === 'i' ? dotless(b, h) : b, v = base && accent(key, n, base, strokes, on === 'nN' ? false : on === 'cC', h); if (v) out.push(v); });
  });
  const turned = (key: string, from: string, make: (v: Variant, top: number, bot: number) => Partial<Variant>) => {
    if (!by.has(key)) two(from).forEach((v, n) => {
      let top = 0, bot = v.h - 1;
      while (top < bot && !inked(v, top)) top++;
      while (bot > top && !inked(v, bot)) bot--;
      const { prof: _p, set: _s, cut: _c, ...meta } = v;
      out.push({ ...meta, src: `derived:${key}:${n}`, key, entry: null, exit: null, ...make(v, top, bot) });
    });
  };
  for (const [key, from] of ['¿?', '¡!']) turned(key, from, (v, _, bot) => ({ ink: undefined, alpha: v.alpha.slice().reverse(), baseline: v.h - 1 - bot + Math.round(h.xh) }));
  turned('„', '"', (v, _, bot) => ({ alpha: v.alpha, baseline: bot - Math.round(0.25 * h.xh) }));
  for (const [key, strokes] of Object.entries(GUILLEMETS)) if (!by.has(key)) for (let n = 0; n < PER_SIGN; n++) {
    const ink = raster(write(strokes, `${key}${n}`, h));
    out.push({ src: `derived:${key}:${n}`, key, w: ink.w, h: ink.h, alpha: ink.alpha, baseline: -ink.y0, entry: null, exit: null, strokeW: h.pen });
  }
  return out;
}
const GUILLEMETS: Record<string, Pt[][]> = {
  '«': [[[0.35, -0.8], [0.05, -0.45], [0.35, -0.1]], [[0.75, -0.8], [0.45, -0.45], [0.75, -0.1]]],
  '»': [[[0.05, -0.8], [0.35, -0.45], [0.05, -0.1]], [[0.45, -0.8], [0.75, -0.45], [0.45, -0.1]]],
};

/** A letter with an accent written onto it; its joins stay. */
function accent(key: string, nr: number, base: Variant, strokes: Pt[][], low: boolean, h: Hand, again = 0, place?: Pt): Variant | null {
  const { w, h: H, alpha, baseline } = base, first = alpha.findIndex((a) => a >= 128);
  if (first < 0) return null;
  const top = Math.floor(first / w), y0 = low ? Math.round(baseline - 0.3 * h.xh) : top, y1 = low ? baseline : top + Math.round(0.5 * h.xh);
  let sum = 0, n = 0;
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] >= 128) { sum += x; n++; }
  if (!n) return null;
  // the slant is taken from the letter's top on, not from the baseline
  const at: Pt = place ?? [sum / n, low ? baseline : top], ink = raster(write(strokes, `${key}${nr}${again ? `.${again}` : ''}`, h, at));
  const X = Math.min(0, ink.x0), Y = Math.min(0, ink.y0), W = Math.max(w, ink.x0 + ink.w) - X, HH = Math.max(H, ink.y0 + ink.h) - Y, out = new Uint8Array(W * HH);
  for (let y = 0; y < H; y++) out.set(alpha.subarray(y * w, (y + 1) * w), (y - Y) * W - X);
  for (let y = 0; y < ink.h; y++) for (let x = 0; x < ink.w; x++) { const i = (y + ink.y0 - Y) * W + x + ink.x0 - X; out[i] = Math.max(out[i], ink.alpha[y * ink.w + x]); }
  const moved = (a: Anchor | null) => a && { ...a, x: a.x - X, y: a.y - Y };
  const { prof: _p, set: _s, ink: _i, ...meta } = base;
  return { ...meta, src: `derived:${key}:${nr}`, key, w: W, h: HH, alpha: out, baseline: baseline - Y, entry: moved(base.entry), exit: moved(base.exit) };
}

const PUSH = 0.6;
/** Sharp corners (the centre line has two ends meeting there) pushed out by part of the pen: drawn round and read again as a centre line they would be cut short, and v, 4, 7, A turn soft. */
function crisp(lines: Line[]): Line[] {
  const ends = lines.flatMap((l, n) => (l.pts.length < 2 ? [] : [[l.pts[0], l.pts[1]], [l.pts[l.pts.length - 1], l.pts[l.pts.length - 2]]].map(([e, b], k) => { const d = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1; return { n, k, e, dx: (e[0] - b[0]) / d, dy: (e[1] - b[1]) / d }; })));
  const out = lines.map((l) => ({ ...l, pts: [...l.pts] }));
  for (const a of ends) {
    const near = ends.filter((b) => b !== a && Math.hypot(a.e[0] - b.e[0], a.e[1] - b.e[1]) < 0.5 * lines[a.n].w);
    if (near.length !== 1) continue;
    const x = a.dx + near[0].dx, y = a.dy + near[0].dy, s = Math.hypot(x, y), by = PUSH * lines[a.n].w;
    if (s > 1.1) out[a.n].pts[a.k ? out[a.n].pts.length - 1 : 0] = [a.e[0] + (x / s) * by, a.e[1] + (y / s) * by]; // 1.1: the pen turned by more than 65 degrees
  }
  return out;
}
/** key, size: written as its twin instead (z as Z), that much taller with the same pen (capitals grow less in width). Another sample of a letter: its own centre line, its curves as round as the pen took them, bent softly as a whole (no two of a hand's letters are the same), written again. again: another try at the same one. */
export function vary(v: Variant, nr: number, h: Hand, key = v.key, size = 1, again = 0): Variant | null {
  const lines = v.ink ? glyphLines(v) : traced(v);
  if (!lines.length) return null;
  const rand = dice(`${key}+${nr}${again ? `.${again}` : ''}`), give = bend(rand, 0.05), cx = v.w / 2, B = v.baseline, tall = Math.max(0.5, rise(v) / h.xh);
  // one leans a little more and is narrower, the next less and wider: two of them side by side never look copied
  const side = nr % 2 ? -1 : 1, calm = 1 - 0.2 * again, some = () => side * calm * (0.6 + 0.4 * Math.abs(rand())); // each further try dares less
  // (a hand's own samples of one letter differ by about 0.09 x-heights in height and width and by 0.07 in slant)
  const lean = some() * 0.075, sx = broad(key, size) * (1 - some() * 0.08), sy = size * (1 + rand() * 0.045), sag = (rand() * 0.06 * tall) / 2;
  const dot = (l: Line) => lines.length > 1 && l.pts.every((p) => Math.hypot(p[0] - l.pts[0][0], p[1] - l.pts[0][1]) < 1.2 * h.pen); // barely set, it would be lost on paper
  const move = ([x, y]: Pt): Pt => {
    const [u, t] = give([(x - cx) / h.xh, (y - B) / h.xh]), mid = t < 0 && t > -tall ? sag * Math.sin((Math.PI * t) / tall) : 0; // a bar or bowl sits a little higher or lower, head and foot stay
    return [cx + ((u + h.slant * t) * sx - (h.slant * size + lean) * t) * h.xh, B + (t + mid) * sy * h.xh]; // the slant stays the hand's when a letter grows
  };
  const drawn = crisp(lines).map((l) => ({ pts: curve(l.pts, 4).map(move), w: Math.max(dot(l) ? 1.3 * h.pen : 0, l.w * (1 + rand() * 0.04)) })), ink = raster(drawn);
  const moved = (an: Anchor | null) => { if (!an) return null; const [x, y] = move([an.x, an.y]); return { ...an, x: x - ink.x0, y: y - ink.y0 }; };
  const out: Variant = { src: key === v.key ? `${MORE}${key}:${nr}` : `derived:${key}:${nr}`, key, w: ink.w, h: ink.h, alpha: ink.alpha, baseline: B - ink.y0, ...analyze(ink.alpha, ink.w, ink.h, B - ink.y0) };
  if (v.ink) out.ink = drawn.map(({ pts, w }) => ({ w, pts: tidy(pts.map(([x, y]) => [x - ink.x0, y - ink.y0])) }));
  if (key !== v.key) return out; // its joins are those of a letter on its own
  if (v.connected !== undefined) out.connected = v.connected;
  if (v.scale !== undefined) out.scale = v.scale;
  if (v.cut) { out.cut = v.cut; if (v.cut.includes('l')) out.entry = moved(v.entry); if (v.cut.includes('r')) out.exit = moved(v.exit); }
  return out;
}

const TRIES = 4;
/** Called for every try that was thrown away, with the reason. */
type Failed = (key: string, why: string) => void;
/** The best of a few tries that pass the check (judge), or null: then the character is better written by hand. */
function choose(make: (again: number) => Variant | null, model: Variant, h: Hand, plan?: Plan, failed?: Failed): Variant | null {
  let best: Variant | null = null, least = Infinity;
  for (let i = 0; i < TRIES; i++) {
    const v = make(i);
    if (!v) continue;
    const { why, cost } = judge(v, model, h.xh, h.pen, plan);
    if (why) failed?.(v.key, why);
    else if (cost < least) { best = v; least = cost; }
  }
  return best;
}
/** Another sample of a written letter, the best of a few tries; null if none is good enough. nr: 0, 1 … lean to different sides. */
export const better = (v: Variant, nr: number, h: Hand, failed?: Failed): Variant | null => choose((i) => vary(v, nr, h, v.key, 1, i), v, h, undefined, failed);

const ENOUGH = 3, PER_SIGN = 2;
/** Same shape small and as a capital: each can stand in for the other. */
const TWINS = 'cosvwxz';
/** How much wider a letter is as its twin, size times as tall (measured on five handwritings: s and x grow nearly evenly, the others less, and very tall capitals are slim). */
const broad = (key: string, size: number) => size ** ((/[sx]/i.test(key) ? 1 : 0.75) - 0.3 * Math.max(0, Math.min(1, (Math.max(size, 1 / size) - 1.6) / 0.8)));
/** How far the ink reaches above the line (px). */
const rise = (v: Variant) => v.baseline - Math.floor(v.alpha.findIndex((a) => a >= 128) / v.w);

/** Everything that can be made for this handwriting. Written samples are only read; what comes back is new and marked (isDerived). own: for a ready-made sample, which gets every sign: strokes in the place of SIGNS and SYMBOLS; per: how many of each. Everything made for a user is checked before it counts (judge); a ready-made sample's letters are a font's and need no check. only: these and no further samples (saves the time). */
export function grow(have: Variant[], own?: Record<string, Pt[][]>, per = PER_SIGN, failed?: Failed, only?: Set<string>): Variant[] {
  const real = have.filter((v) => !isDerived(v));
  if (!real.length) return [];
  const h = hand(real), out: Variant[] = [], by = new Map<string, Variant[]>();
  for (const v of real) by.set(v.key, [...(by.get(v.key) ?? []), v]);
  if (!own) for (const [key, l] of by) if (/^[a-zäöüßA-ZÄÖÜ0-9]$/u.test(key)) by.set(key, finest(l, h.xh)); // what is made comes from the typical ones
  const add = (v: Variant | null | false) => { if (v) out.push(v); }, nth = (name: string, again: number) => (again ? `${name}.${again}` : name);
  const drawn = (strokes: Pt[][], key: string, n: number, name: string): Variant => {
    const ink = raster(write(strokes, name, h));
    return { src: `derived:${key}:${n}`, key, w: ink.w, h: ink.h, alpha: ink.alpha, baseline: -ink.y0, entry: null, exit: null, strokeW: h.pen };
  };
  const umlauts = ['äa', 'öo', 'üu', 'ÄA', 'ÖO', 'ÜU'];
  for (const v of derive([...by.values()].flat())) {
    const models = own ? undefined : by.get(umlauts.find((u) => u[0] === v.key)?.[1] ?? '');
    const why = own ? '' : models ? models.map((m) => judge(v, m, h.xh, h.pen, { marks: 2 }).why).reduce((a, b) => a && b) : look(v, h.xh).undrawn ? 'Strich fehlt' : '';
    if (why) failed?.(v.key, why); else out.push(v);
  }
  // the hand's own dots did not do: the letter with two drawn ones
  if (!own) for (const [key, on] of umlauts) if (!by.has(key) && !out.some((v) => v.key === key)) (by.get(on) ?? []).slice(0, PER_SIGN).forEach((b, n) => add(choose((i) => accent(key, n, b, DOTS, false, h, i), b, h, { marks: 2 }, failed)));
  const has = new Set([...real, ...out].map((v) => v.key));
  for (const [key, [on, stroke, low]] of Object.entries(ACCENTS)) {
    if (!has.has(key)) (by.get(on) ?? []).slice(0, PER_SIGN).forEach((b, n) => add(own ? accent(key, n, b, [stroke], !!low, h) : choose((i) => accent(key, n, b, [stroke], !!low, h, i), b, h, { marks: 1, joined: low }, failed)));
  }
  const capital = median(real.filter((v) => /^[A-Z]$/.test(v.key)).map(rise)) || 0.95 * median(real.filter((v) => /^[bdhkl]$/.test(v.key)).map(rise)) || 1.7 * h.xh;
  for (const c of TWINS) for (const [key, from, tall] of [[c.toUpperCase(), c, capital], [c, c.toUpperCase(), h.xh]] as const) {
    if (!has.has(key) && (!only || only.has(key))) (by.get(from) ?? []).slice(0, ENOUGH).forEach((b, n) => { const size = tall / rise(b); add(size > 0 && (own ? vary(b, n, h, key, size) : choose((i) => vary(b, n, h, key, size, i), b, h, { size, wide: broad(key, size) }, failed))); });
  }
  if (!own && !only) {
    // € is the hand's own C with two bars, ° its own small o up high
    const left = (v: Variant) => { let x = v.w; for (let i = 0; i < v.alpha.length; i++) if (v.alpha[i] >= 128) x = Math.min(x, i % v.w); return x; }, k = capital / h.xh, lift = Math.round(capital - 0.45 * h.xh);
    if (!has.has('€')) (by.get('C') ?? []).slice(0, PER_SIGN).forEach((b, n) => { const v = accent('€', n, b, [[[-0.2, -0.61 * k], [0.55, -0.63 * k]], [[-0.22, -0.4 * k], [0.5, -0.41 * k]]], false, h, 0, [left(b), b.baseline]); add(v && !look(v, h.xh).undrawn && look(v, h.xh).holes <= look(b, h.xh).holes /* else a bar ran into the hook of the C */ && { ...v, entry: null, exit: null, cut: undefined }); });
    if (!has.has('°')) (by.get('o') ?? []).slice(0, PER_SIGN).forEach((b, n) => { const size = (0.45 * h.xh) / rise(b), v = choose((i) => vary(b, n, h, '°', size, i), b, h, { size, wide: broad('°', size) }, failed); add(v && { ...v, baseline: v.baseline + lift, entry: null, exit: null }); });
    for (const v of out) has.add(v.key);
  }
  // brackets, ! ? and quotes of a hand are as tall as its capitals
  const tall = Math.max(0.9, Math.min(1.4, 1 + 0.7 * (capital / h.xh / 1.5 - 1))), fit = (ss: Pt[][]): Pt[][] => (own || !ss.flat().some((p) => p[1] < -1.2) ? ss
    : ss.map((s) => s.map(([x, y]): Pt => (ss.flat().every((p) => p[1] < -1) ? [x, y + 1.5 * (1 - tall)] : [x * Math.sqrt(tall), y < -0.1 ? y * tall : y])))); // quotes only go up
  for (const [key, drawing] of Object.entries({ ...SIGNS, ...SYMBOLS, ...own })) {
    const strokes = SIGNS[key] ? fit(drawing) : drawing;
    if (has.has(key) || (only && !only.has(key)) || (!own && !SIGNS[key] && !SCHOOL.has(key))) continue;
    const plain = own ? null : drawn(strokes, key, 0, '');
    for (let n = 0; n < per; n++) add(plain ? choose((i) => drawn(strokes, key, n, nth(`${key}${n}`, i)), plain, h, undefined, failed) : drawn(strokes, key, n, `${key}${n}`));
  }
  if (!only) for (const [key, vs] of by) {
    if (!/^[a-zäöüßA-ZÄÖÜ0-9]$/u.test(key) || vs.length >= ENOUGH) continue;
    for (let n = 0; n < ENOUGH - vs.length; n++) {
      let v = own ? vary(vs[n % vs.length], n, h) : null;
      for (let k = 0; !own && !v && k < vs.length; k++) v = better(vs[(n + k) % vs.length], n, h, failed); // the next of its samples, if this one gives nothing good
      add(v);
    }
  }
  return out;
}
