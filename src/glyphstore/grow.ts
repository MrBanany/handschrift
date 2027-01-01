import { centerlines } from '../export/goodnotes';
import { MORE, derive, isDerived } from '../scan/derive';
import { analyze } from '../segmentation/analyze';
import { MM, XH } from '../template/layout';
import { penWidth } from './pen';
import { SYMBOLS } from './symbols';
import type { Anchor, Variant } from './types';

// What the app makes up for a handwriting on request: characters it lacks (put together from its own ink where that works, else drawn
// with its pen width, slant and height) and further samples of letters it has only one or two of. All of it is marked (isDerived),
// steps back behind written samples (settle) and is stored like them, so it is in the backup. Letters are never made up; only C O S V W X Z and c o s v w x z stand in for each other.

type Pt = [number, number];
interface Line { pts: Pt[]; w: number }
interface Hand { xh: number; slant: number; pen: number }

const median = (xs: number[]) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
/** -1..1, the same row of numbers for the same name: asking twice makes the same samples. */
function dice(name: string) {
  let s = 7;
  for (const c of name) s = (s * 31 + c.codePointAt(0)!) % 2147483646 || 7;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
}

/** Height of the small letters (px), how far the stems lean (dx per px up) and the pen's width (px). */
export function hand(real: Variant[]): Hand {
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
  const slant = Math.max(-0.4, Math.min(0.4, median(real.filter((v) => /^[bdhkl]$/.test(v.key)).map(lean)) || 0));
  const pen = median(real.filter((v) => /^[a-zA-Z0-9]$/.test(v.key)).map(penWidth).filter((p) => p > 0)) || median(real.map((v) => v.strokeW)) || 5;
  return { xh, slant, pen };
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

/** Gentle bends become curves, the way a pen takes them; a real corner (arrow head, Σ) stays one. */
function round(s: Pt[]): Pt[] {
  for (let pass = 0; pass < 2; pass++) s = s.flatMap((p, i): Pt[] => {
    const a = s[i - 1], b = s[i + 1];
    if (!a || !b) return [p];
    const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    if ((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1) < 0.3) return [p];
    return [[p[0] - ux / 4, p[1] - uy / 4], [p[0] + vx / 4, p[1] + vy / 4]];
  });
  return s;
}
/** No piece longer than `step`, so a bend put on the line afterwards shows. */
const fine = (s: Pt[], step: number): Pt[] => s.flatMap((p, i): Pt[] => {
  const a = s[i - 1];
  if (!a) return [p];
  const n = Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / step);
  return Array.from({ length: n }, (_, k): Pt => [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n]);
});

/**
 * Strokes given in x-heights (as in SYMBOLS) written by this hand: its height, slant and pen, and the slight unsteadiness of a quick
 * stroke. at: where the strokes' origin lies (px).
 */
function write(strokes: Pt[][], name: string, h: Hand, at: Pt = [0, 0]): Line[] {
  const rand = dice(name), rot = rand() * 0.03, sc = 1 + rand() * 0.05;
  const xs = strokes.flat().map((p) => p[0]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cs = Math.cos(rot) * sc, sn = Math.sin(rot) * sc;
  return strokes.map((s) => {
    const p = [0, 1, 2, 3].map(() => rand() * Math.PI), ox = rand() * 0.03, oy = rand() * 0.03;
    let len = 0;
    const pts = fine(round(s), 0.08).map(([x, y], i, l): Pt => {
      if (i) len += Math.hypot(x - l[i - 1][0], y - l[i - 1][1]);
      const jx = x + ox + 0.022 * Math.sin(p[0] + 3.7 * len) + 0.007 * Math.sin(p[1] + 12 * len), jy = y + oy + 0.022 * Math.sin(p[2] + 4.3 * len) + 0.007 * Math.sin(p[3] + 11 * len);
      const rx = cx + (jx - cx) * cs - (jy + 0.5) * sn, ry = -0.5 + (jx - cx) * sn + (jy + 0.5) * cs; // tilt and size around the middle: it stays at its height
      return [at[0] + (rx - ry * h.slant) * h.xh, at[1] + ry * h.xh];
    });
    return { pts, w: s.length === 1 ? Math.max(1.5 * h.pen, 0.12 * h.xh) : h.pen };
  });
}

/** Signs that SYMBOLS has no strokes for, because nearly every handwriting brings its own. */
const SIGNS: Record<string, Pt[][]> = {
  '(': [[[0.45, -1.6], [0.16, -1.05], [0.13, -0.3], [0.45, 0.35]]],
  ')': [[[0.1, -1.6], [0.39, -1.05], [0.42, -0.3], [0.1, 0.35]]],
  '/': [[[0.7, -1.6], [0.05, 0.2]]],
  '!': [[[0.2, -1.55], [0.2, -0.42]], [[0.2, -0.04]]],
  '?': [[[0.05, -1.22], [0.2, -1.5], [0.5, -1.55], [0.72, -1.3], [0.65, -1], [0.42, -0.75], [0.38, -0.42]], [[0.38, -0.04]]],
  '-': [[[0, -0.5], [0.55, -0.5]]],
  '.': [[[0.15, -0.05]]],
  ',': [[[0.2, -0.1], [0.08, 0.24]]],
  ':': [[[0.18, -0.75]], [[0.15, -0.05]]],
  '%': [[[0.28, -1.5], [0.1, -1.35], [0.12, -1.1], [0.3, -1], [0.45, -1.15], [0.43, -1.4], [0.28, -1.5]], [[1, -1.55], [0.15, 0.05]], [[0.9, -0.5], [0.72, -0.35], [0.74, -0.1], [0.92, 0], [1.07, -0.15], [1.05, -0.4], [0.9, -0.5]]],
};

/** Accents: on which letter, the stroke in x-heights from the top of that letter (ç: from its foot). */
const ACCENTS: Record<string, [string, Pt[], boolean?]> = {
  'é': ['e', [[-0.1, -0.16], [0.27, -0.62]]], 'è': ['e', [[0.12, -0.16], [-0.25, -0.6]]], 'ê': ['e', [[-0.24, -0.14], [0, -0.44], [0.24, -0.14]]],
  'à': ['a', [[0.12, -0.16], [-0.25, -0.6]]], 'ñ': ['n', [[-0.3, -0.2], [-0.15, -0.34], [0, -0.26], [0.15, -0.18], [0.3, -0.32]]],
  'ç': ['c', [[0.04, 0.04], [0, 0.16], [0.13, 0.22], [0.08, 0.36], [-0.1, 0.33]], true],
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
  const { prof: _p, ...rest } = v, alpha = new Uint8Array(v.alpha);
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
  for (const [key, from] of ['¿?', '¡!']) turned(key, from, (v, _, bot) => ({ alpha: v.alpha.slice().reverse(), baseline: v.h - 1 - bot + Math.round(h.xh) }));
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
function accent(key: string, nr: number, base: Variant, strokes: Pt[][], low: boolean, h: Hand): Variant | null {
  const { w, h: H, alpha, baseline } = base, first = alpha.findIndex((a) => a >= 128);
  if (first < 0) return null;
  const top = Math.floor(first / w), y0 = low ? Math.round(baseline - 0.3 * h.xh) : top, y1 = low ? baseline : top + Math.round(0.5 * h.xh);
  let sum = 0, n = 0;
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] >= 128) { sum += x; n++; }
  if (!n) return null;
  // the slant is taken from the letter's top on, not from the baseline
  const at: Pt = [sum / n, low ? baseline : top], ink = raster(write(strokes, `${key}${nr}`, h, at));
  const X = Math.min(0, ink.x0), Y = Math.min(0, ink.y0), W = Math.max(w, ink.x0 + ink.w) - X, HH = Math.max(H, ink.y0 + ink.h) - Y, out = new Uint8Array(W * HH);
  for (let y = 0; y < H; y++) out.set(alpha.subarray(y * w, (y + 1) * w), (y - Y) * W - X);
  for (let y = 0; y < ink.h; y++) for (let x = 0; x < ink.w; x++) { const i = (y + ink.y0 - Y) * W + x + ink.x0 - X; out[i] = Math.max(out[i], ink.alpha[y * ink.w + x]); }
  const moved = (a: Anchor | null) => a && { ...a, x: a.x - X, y: a.y - Y };
  const { prof: _p, set: _s, ...meta } = base;
  return { ...meta, src: `derived:${key}:${nr}`, key, w: W, h: HH, alpha: out, baseline: baseline - Y, entry: moved(base.entry), exit: moved(base.exit) };
}

/** key, size: written as its twin instead (z as Z), that much taller with the same pen (capitals grow less in width). Another sample of a letter: its own centre line, bent softly as a whole (no two of a hand's letters are the same), written again. */
export function vary(v: Variant, nr: number, h: Hand, key = v.key, size = 1): Variant | null {
  const lines = centerlines(v.alpha, v.w, v.h, /^[a-hk-zA-Z0-9ß]$/.test(v.key));
  if (!lines.length) return null;
  const rand = dice(`${key}+${nr}`), p = [0, 1, 2, 3].map(() => rand() * Math.PI), a = 0.04 * h.xh, cx = v.w / 2, B = v.baseline;
  const lean = rand() * 0.05, sx = Math.sqrt(size) * (1 + rand() * 0.045), sy = size * (1 + rand() * 0.035);
  const move = ([x, y]: Pt): Pt => {
    const u = (x - cx) / h.xh, t = (y - B) / h.xh;
    return [cx + (x - cx) * sx + lean * (B - y) + a * (Math.sin(2.2 * t + p[0]) + 0.6 * Math.sin(3.1 * u + p[1])), B + (y - B) * sy + 0.7 * a * (Math.sin(2.4 * u + p[2]) + 0.5 * Math.sin(3.3 * t + p[3]))];
  };
  const ink = raster(lines.map((l) => ({ pts: fine(l.pts, 5).map(move), w: l.w * (1 + rand() * 0.04) })));
  const moved = (an: Anchor | null) => { if (!an) return null; const [x, y] = move([an.x, an.y]); return { ...an, x: x - ink.x0, y: y - ink.y0 }; };
  const out: Variant = { src: key === v.key ? `${MORE}${key}:${nr}` : `derived:${key}:${nr}`, key, w: ink.w, h: ink.h, alpha: ink.alpha, baseline: B - ink.y0, ...analyze(ink.alpha, ink.w, ink.h, B - ink.y0) };
  if (key !== v.key) return out; // its joins are those of a letter on its own
  if (v.connected !== undefined) out.connected = v.connected;
  if (v.scale !== undefined) out.scale = v.scale;
  if (v.cut) { out.cut = v.cut; if (v.cut.includes('l')) out.entry = moved(v.entry); if (v.cut.includes('r')) out.exit = moved(v.exit); }
  return out;
}

const ENOUGH = 3, PER_SIGN = 2;
/** Same shape small and as a capital: each can stand in for the other. */
const TWINS = 'cosvwxz';
/** How far the ink reaches above the line (px). */
const rise = (v: Variant) => v.baseline - Math.floor(v.alpha.findIndex((a) => a >= 128) / v.w);

/** Everything that can be made for this handwriting. Written samples are only read; what comes back is new and marked (isDerived). own: further strokes, in the place of SIGNS and SYMBOLS; per: how many of each sign. */
export function grow(have: Variant[], own: Record<string, Pt[][]> = {}, per = PER_SIGN): Variant[] {
  const real = have.filter((v) => !isDerived(v));
  if (!real.length) return [];
  const h = hand(real), out = derive(real), by = new Map<string, Variant[]>();
  for (const v of real) by.set(v.key, [...(by.get(v.key) ?? []), v]);
  const has = new Set([...real, ...out].map((v) => v.key));
  for (const [key, [on, stroke, low]] of Object.entries(ACCENTS)) {
    if (!has.has(key)) (by.get(on) ?? []).slice(0, PER_SIGN).forEach((b, n) => { const v = accent(key, n, b, [stroke], !!low, h); if (v) out.push(v); });
  }
  const capital = median(real.filter((v) => /^[A-Z]$/.test(v.key)).map(rise)) || 1.7 * h.xh;
  for (const c of TWINS) for (const [key, from, tall] of [[c.toUpperCase(), c, capital], [c, c.toUpperCase(), h.xh]] as const) {
    if (!has.has(key)) (by.get(from) ?? []).slice(0, ENOUGH).forEach((b, n) => { const v = rise(b) > 0 && vary(b, n, h, key, tall / rise(b)); if (v) out.push(v); });
  }
  for (const [key, strokes] of Object.entries({ ...SIGNS, ...SYMBOLS, ...own })) {
    if (has.has(key)) continue;
    for (let n = 0; n < per; n++) {
      const ink = raster(write(strokes, `${key}${n}`, h));
      out.push({ src: `derived:${key}:${n}`, key, w: ink.w, h: ink.h, alpha: ink.alpha, baseline: -ink.y0, entry: null, exit: null, strokeW: h.pen });
    }
  }
  for (const [key, vs] of by) {
    if (!/^[a-zäöüßA-ZÄÖÜ0-9]$/u.test(key) || vs.length >= ENOUGH) continue;
    for (let n = 0; n < ENOUGH - vs.length; n++) { const v = vary(vs[n % vs.length], n, h); if (v) out.push(v); }
  }
  return out;
}
