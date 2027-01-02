import { isDerived } from '../scan/derive';
import { MM, XH } from '../template/layout';
import { madeDot, madeWidth, penWidth, widen } from './pen';
import type { Variant } from './types';

const xhPx = XH * MM;
// Characters whose ink should end on the baseline (no descenders). No z: in German school cursive it has a tail below the line.
const SITS = /^[a-eh-ik-orstuvwxäöüA-IK-PR-ZÄÖÜ0-9.:!?]+$/u;
// Punctuation and digits sit on the line: always pulled all the way down; a floating colon or a number on steps looks wrong at once.
const PUNCT = /^[.:!?0-9]$/u;
/** A letter may keep standing this far off the line at gentle strength (x-heights); more shows as a word on steps. */
const FLOAT = 0.06;
// Ticks, not dots, however short they were written.
export const QUOTE = /^["'„“”‚‘’]$/u;
// Ink exactly one x-height tall (no ascenders, descenders or dots): their heights should match each other.
const XLET = /^[acemnorsuvwx]+$/u;
// The other kinds of characters that stand side by side at one height: a 2 next to a 3, an ß towering over the h.
const TALL = [/^[0-9]$/, /^[A-Z]$/, /^[bdfhklß]$/];

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

function inkRows(v: Variant) {
  let top = v.h, bottom = -1;
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (v.alpha[y * v.w + x] >= 128) { top = Math.min(top, y); bottom = y; break; }
  return { top, bottom };
}

/** Topmost ink row between the columns x0 and x1, without a dot that floats there (the one of an i beside it). */
function inkTop(v: Variant, x0: number, x1: number): number {
  const inked = (y: number) => { for (let x = Math.max(0, Math.floor(x0)); x < Math.min(v.w, x1); x++) if (v.alpha[y * v.w + x] >= 128) return true; return false; };
  let top = 0;
  while (top < v.h && !inked(top)) top++;
  let y = top;
  while (y < v.baseline && inked(y)) y++;
  while (y < v.baseline && !inked(y)) y++;
  return y < v.baseline ? y : top;
}

/** Top row of a letter without the dots over it; NaN when no empty row parts them. */
function underDots(v: Variant): number {
  const inked = (y: number) => { for (let x = 0; x < v.w; x++) if (v.alpha[y * v.w + x] >= 128) return true; return false; };
  let y = inkRows(v).top;
  while (y < v.baseline && inked(y)) y++;
  while (y < v.baseline && !inked(y)) y++;
  return y < v.baseline ? y : NaN;
}

/** Gap (px) between the two letters of a non-joined pair: longest run of empty columns in the middle. */
export function pairGap(v: Variant): number {
  const used = Array.from({ length: v.w }, (_, x) => { for (let y = 0; y < v.h; y++) if (v.alpha[y * v.w + x] >= 128) return true; return false; });
  let best = 0, run = 0;
  for (let x = 0; x < v.w; x++) {
    run = used[x] ? 0 : run + 1;
    const start = x - run + 1;
    if (run > best && start > 0.2 * v.w && x < 0.8 * v.w) best = run;
  }
  return best;
}

/** Sets o[key] to make(), worked out when it is first read: a text uses a few dozen of the hundreds of glyphs. */
export function lazy<T, K extends keyof T>(o: T, key: K, make: () => T[K]): T {
  let made: T[K] | undefined;
  return Object.defineProperty(o, key, { configurable: true, enumerable: true, get: () => (made ??= make()) });
}
/** Like { ...o, ...change }, but a lazy field stays lazy (the spread would read it). */
export const copy = <T extends object>(o: T, change: Partial<T> = {}): T =>
  Object.assign(Object.defineProperties({}, Object.getOwnPropertyDescriptors(o)) as T, change);

// Widening is the slow part and the sliders re-run optimize(): remember results per glyph, delta and dot size (rounded).
const widened = new WeakMap<Uint8Array, Map<string, Uint8Array>>();
/** dot: diameter of the dots; made: the width the strokes are to be drawn with, also where the bitmap cannot follow that far (signs written with a much thicker pen). */
function widenCached(v: Variant, delta: number, dot: number, made: number): Uint8Array {
  const key = `${Math.round(delta * 20)}/${Math.round(dot * 4)}/${Math.round(made * 20)}`;
  let m = widened.get(v.alpha);
  if (!m) widened.set(v.alpha, m = new Map());
  let a = m.get(key);
  if (!a) {
    m.set(key, a = widen(v, Math.round(delta * 20) / 20, QUOTE.test(v.key) ? 0 : Math.round(dot * 4) / 4).alpha);
    madeDot.set(a, dot);
    if (made) madeWidth.set(a, made);
  }
  return a;
}

/** The bitmap a glyph had before evenPen(), by the evened glyph: enough to tell that there is no wide hole in it (renderer/gaps.ts). */
export const unevened = new WeakMap<object, Uint8Array>();
/**
 * A page filled in with a thick pen and another with a thin one would look bold in one word and faint in the next:
 * every glyph's strokes are made as wide as the writer's median (as drawn on the page, after the size change). amount 0..1.
 */
function evenPen(vs: Variant[], amount: number): Variant[] {
  const eff = (v: Variant) => penWidth(v) * (v.scale ?? 1);
  const all = vs.filter((v) => penWidth(v) > 0).map(eff).sort((a, b) => a - b);
  if (all.length < 10) return vs;
  const target = all[all.length >> 1];
  return vs.map((v) => {
    const w = penWidth(v), k = v.scale ?? 1;
    const goal = target / k, delta = w ? Math.max(-0.8, Math.min(0.8, ((goal - w) / 2) * amount)) : 0;
    const d = Math.abs(delta) < 0.05 * w ? 0 : delta;
    const f = w ? (w + 2 * d) / w : 1;
    const out = lazy({
      ...v, strokeW: v.strokeW * f,
      entry: v.entry && { ...v.entry, w: v.entry.w * f }, exit: v.exit && { ...v.exit, w: v.exit.w * f },
    }, 'alpha', () => widenCached(v, d, Math.min(13, 1 + 2 * goal), w && w + (goal - w) * amount)); // dots a good two pen widths across
    unevened.set(out, v.alpha);
    return out;
  });
}

export interface Tuned { variants: Variant[]; excluded: Set<string>; letterGap: number | null }

/** Default gap between unjoined letters (x-heights) when nothing was learned. */
export const DEFAULT_LETTER_GAP = 0.16;

/**
 * Clean up a handwriting set so text looks like normal writing. strength 0 = untouched, 1 = full,
 * up to 1.5 = strong (only used after the writer approved it per character):
 * - letters that float above or sink below the baseline are pulled back to it,
 * - variants of one character are evened out in size; far-off ones are left out (at least two stay),
 * - small letters (a, e, n, o …) are brought to one common height, so words don't look bumpy; digits, capitals and tall letters each to theirs,
 * - the writer's own letter spacing is learned from the pairs that are not joined.
 */
export function optimize(vs: Variant[], strength = 1): Tuned {
  const s = Math.max(0, Math.min(1.5, strength)), full = Math.min(1, s);
  if (s === 0) return { variants: vs, excluded: new Set(), letterGap: null };
  const fixed = vs.map((v) => {
    const { bottom } = inkRows(v);
    // letters with a tail may reach below the line, but none (a ß without one) may float above it
    if (!SITS.test(v.key) && !(/^\p{L}$/u.test(v.key) && bottom < v.baseline - 0.12 * xhPx)) return v;
    if (bottom < 0) return v;
    const rest = PUNCT.test(v.key) ? 0 : Math.max(-FLOAT * xhPx, Math.min(FLOAT * xhPx, (1 - full) * (v.baseline - bottom)));
    return { ...v, baseline: bottom + rest };
  });

  const excluded = new Set<string>();
  const byKey = new Map<string, Variant[]>();
  for (const v of fixed) byKey.set(v.key, [...(byKey.get(v.key) ?? []), v]);
  const sizes = new Map([...byKey].map(([key, group]) => [key, group.map((v) => ({ v, h: v.baseline - inkRows(v).top, w: v.w }))]));
  const keyH = new Map([...sizes].map(([key, size]) => [key, median(size.map((x) => x.h))]));
  const xHeights = [...keyH].filter(([k, h]) => XLET.test(k) && h > 0).map(([, h]) => h);
  const common = xHeights.length >= 3 ? median(xHeights) : NaN;
  const tall = TALL.map((re) => { const hs = [...keyH].filter(([k, h]) => re.test(k) && h > 0).map(([, h]) => h); return hs.length >= 3 ? median(hs) : NaN; });
  /** Towards the usual height of its kind; at gentle strength too it ends up within 6 % of it. */
  const toTall = (key: string, mh: number) => {
    const r = tall[TALL.findIndex((re) => re.test(key))] / mh;
    return r > 0 && Number.isFinite(r) ? Math.max(0.94 * r, Math.min(1.06 * r, 1 + (r - 1) * 0.6 * s)) : 1;
  };

  /**
   * Whole words and word parts are written smaller into their box than a single letter into its own, and so are letters with dots: a tiny
   * "auch" stood between big words, a tiny ö in "können". How much bigger this one has to be to match the other single letters, by the height
   * of its tallest letter and of its small ones (the letters of a word taken as wide as when written alone); NaN when that cannot be told.
   */
  const toSingles = (v: Variant, h: number): number => {
    const cs = [...v.key], own = cs.map((c) => sizes.get(c));
    let r = NaN;
    if (/^[äöüij]$/.test(v.key)) r = common / (v.baseline - underDots(v));
    else if (cs.length > 1 && XLET.test(v.key)) r = common / h;
    else if (cs.length > 1 && /^\p{L}+$/u.test(v.key) && own.every(Boolean)) {
      const highest = cs.some((c) => /[bdfhklßA-ZÄÖÜ]/.test(c)) ? Math.max(...cs.map((c) => keyH.get(c)! * toTall(c, keyH.get(c)!))) : NaN;
      const ws = own.map((o) => median(o!.map((x) => x.w))), all = ws.reduce((n, w) => n + w, 0);
      let x = 0;
      const small = cs.flatMap((c, i) => { const w = (ws[i] / all) * v.w, from = x; x += w; return XLET.test(c) ? [common / (v.baseline - inkTop(v, from + 0.12 * w, from + 0.88 * w))] : []; })
        .filter((q) => q > 0.6 && q < 2); // an ascender leaning over a small letter makes that one look tall
      const body = small.reduce((n, q) => n + q, 0) / small.length, tip = highest / h;
      r = !small.length ? tip : tip > 0 ? Math.sqrt(body * tip) : body;
    }
    return r > 0.5 && r < 2 ? Math.max(0.92 * r, Math.min(1.08 * r, 1 + (r - 1) * 0.6 * s)) : NaN;
  };

  const scaled = new Map<string, number>();
  for (const [key, size] of sizes) {
    const group = byKey.get(key)!;
    const mh = keyH.get(key)!, mw = median(size.map((x) => x.w));
    const toCommon = XLET.test(key) && common > 0 && mh > 0 ? 1 + (common / mh - 1) * 0.6 * s
      : key === '|' && keyH.get('(')! > mh ? Math.min(1.6, keyH.get('(')! / mh) : toTall(key, mh); // H(0|4): a short bar reads as a comma
    for (const x of size) {
      const k = toSingles(x.v, x.h) || (group.length >= 2 && x.h > 0 ? 1 + (mh / x.h - 1) * 0.6 * s : 1) * toCommon;
      scaled.set(x.v.src, k);
    }
    if (group.filter((v) => !isDerived(v)).length < 3) continue; // one of two written samples must not make room for a made-up one
    // gentle settings only drop extreme outliers; pairs and words vary more in width by nature, so they never get stricter than 1
    const limit = [...key].length > 1 ? Math.max(1, 1.6 - 0.6 * s) : 1.6 - 0.6 * s;
    const off = size
      .map((x) => ({ v: x.v, d: Math.max(Math.abs(x.h / mh - 1) / 0.35, Math.abs(x.w / mw - 1) / 0.45) }))
      .filter((x) => x.d > limit && !x.v.src.startsWith('pen:')) // written anew on purpose (letter swap): always keep
      .sort((a, b) => b.d - a.d)
      .slice(0, group.length - 2);
    for (const x of off) excluded.add(x.v.src);
  }

  const gapOf = new Map(fixed.filter((v) => [...v.key].length === 2 && v.connected === false).map((v) => [v.src, pairGap(v)]));
  const gaps = [...gapOf.values()];
  // A pair written far apart reads like two words in a sentence; without it the single letters are set with the usual gap.
  if (gaps.length >= 5) {
    // only a gap near word size (1.1 x-heights) counts; ordinary letter gaps of printed writing are 0.1–0.7 x-heights
    const maxGap = Math.max(0.8 * xhPx, 2.5 * median(gaps)) * Math.max(1, 1.6 - 0.6 * s);
    for (const [src, g] of gapOf) if (g > maxGap) excluded.add(src);
  }
  const learned = gaps.length >= 5 ? Math.min(0.6, Math.max(0.05, median(gaps) / xhPx)) : null;
  const sized = fixed.filter((v) => !excluded.has(v.src)).map((v) => (scaled.has(v.src) ? { ...v, scale: scaled.get(v.src) } : v));
  return {
    variants: evenPen(sized, Math.min(1, 0.5 + s)),
    excluded,
    letterGap: learned === null ? null : DEFAULT_LETTER_GAP + (learned - DEFAULT_LETTER_GAP) * full,
  };
}

export type Decision = 'accept' | 'reject';

/** Written characters where the strong pass visibly changes something, biggest change first, to be reviewed side by side. */
export function reviewKeys(raw: Variant[], strong: Tuned): string[] {
  const t = new Map(strong.variants.map((v) => [v.src, v]));
  const impact = new Map<string, number>();
  for (const v of raw) {
    if (isDerived(v)) continue; // made by the app, already checked: nothing for the writer to approve
    const s = t.get(v.src);
    // Shift in x-heights or relative size change; a dropped variant counts most.
    const d = s ? Math.max(Math.abs(s.baseline - v.baseline) / xhPx, Math.abs((s.scale ?? 1) - 1)) : 1;
    if (d > 0.04) impact.set(v.key, Math.max(impact.get(v.key) ?? 0, d));
  }
  return [...impact.keys()].sort((a, b) => impact.get(b)! - impact.get(a)!);
}

/** Per character: approved → strong, rejected → original, not reviewed → automatic. */
export function merge(raw: Variant[], auto: Tuned, strong: Tuned, decisions: Record<string, Decision>): Tuned {
  const maps = new Map([auto, strong].map((t) => [t, new Map(t.variants.map((v) => [v.src, v]))]));
  const pick = (key: string) => (decisions[key] === 'accept' ? strong : decisions[key] === 'reject' ? null : auto);
  const variants: Variant[] = [], excluded = new Set<string>();
  for (const v of raw) {
    const t = pick(v.key);
    if (!t) variants.push(v);
    else if (t.excluded.has(v.src)) excluded.add(v.src);
    else variants.push(maps.get(t)!.get(v.src) ?? v);
  }
  return { variants, excluded, letterGap: auto.letterGap };
}
