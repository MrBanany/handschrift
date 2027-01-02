import type { Variant } from '../glyphstore/types';
import { isDerived } from '../scan/derive';
import { GUIDES, LABEL, MM, type Box } from '../template/layout';

/** Characters made of separate parts (dots, strokes above each other): fewer pen strokes than this is never the whole character. */
const PARTS: Record<string, number> = { i: 2, j: 2, ä: 3, ö: 3, ü: 3, Ä: 3, Ö: 3, Ü: 3, '!': 2, '?': 2, ':': 2, '"': 2 };
/** Mostly written in two or more strokes, by some people in one: wait longer after the first. */
const OFTEN_TWO = 'tfxkzABDEFGHIJKMNPQRTXYZ457';
const PAUSE = 1000, LONG = 2200;

/** A mere touch of the pen or the hand in the box of a letter or digit: no character. */
export function onlyTouched(key: string, strokes: number[][]): boolean {
  if (!/[\p{L}\p{N}]/u.test(key)) return false;
  const span = (o: number) => { const v = strokes.flatMap((s) => s.filter((_, i) => i % 3 === o)); return Math.max(...v) - Math.min(...v); };
  return Math.max(span(0), span(1)) < 2 * MM;
}

/** A tap in the box of a letter or digit that has no dot: a slip of the pen or the hand, never part of it. */
export const strayDot = (key: string, s: number[]) => s.length === 3 && /[\p{L}\p{N}]/u.test(key) && !/[ijäöü]/i.test(key); // also in pairs and words: ei, ich, für

const bounds = (strokes: number[][]) => {
  const of = (o: number) => strokes.flatMap((s) => s.filter((_, i) => i % 3 === o)), x = of(0), y = of(1);
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) };
};

/**
 * How much larger (or smaller) everything has to be: the box says nothing about the size of somebody's writing, so 26 tiny letters are not meant as tiny writing.
 * The usual height is 5 mm for a, n, o and 7 mm for A, h, g, 4. 1 = about right already, then the letters stay exactly as written.
 * like: the heights of the handwriting they are added to, which count instead: written in several goes, all letters must come out the same size.
 * last: the factor of the time before, for signs that say nothing about the size.
 */
export function sizeFactor(chars: { key: string; ink: number[][] }[], like: Heights | null = null, last = 1): number {
  const fs = chars.flatMap(({ key, ink }) => {
    const mm = SMALL.test(key) ? like?.small ?? 5 : TALL.test(key) ? like?.tall ?? 7 : 0;
    if (!mm || !ink.length || onlyTouched(key, ink)) return [];
    const tall = ink.map((s) => { const { y0, y1 } = bounds([s]); return y1 - y0; }), { y0, y1 } = bounds(/[äöüÄÖÜ]/.test(key) ? ink.filter((_, i) => tall[i] > Math.max(...tall) / 2) : ink); // without the dots
    return y1 > y0 ? [(mm * MM) / (y1 - y0)] : [];
  }).sort((a, b) => a - b);
  const f = fs[fs.length >> 1] ?? (like ? last : 1);
  return f > (like ? 0.95 : 0.8) && f < (like ? 1.05 : 1.25) ? 1 : Math.max(0.5, Math.min(2.5, f));
}
const SMALL = /^[acemnorsuvwxzäöü]$/, TALL = /^[bdfhklgpqyßA-Z0-9ÄÖÜ]$/;
/** Height (mm, pen middle to pen middle) of a, n, o and of A, h, g in a handwriting. */
export interface Heights { small: number; tall: number }
export function heightsOf(have: Variant[]): Heights | null {
  const of = (re: RegExp) => {
    const hs = have.filter((v) => re.test(v.key) && !/[äöüÄÖÜ]/.test(v.key) && !isDerived(v)).map((v) => {
      const rows = Array.from({ length: v.h }, (_, y) => y).filter((y) => v.alpha.subarray(y * v.w, (y + 1) * v.w).some((a) => a >= 128));
      return (rows[rows.length - 1] - rows[0] + 1 - v.strokeW) / MM;
    }).filter((h) => h > 0).sort((a, b) => a - b);
    return hs[hs.length >> 1];
  };
  const small = of(SMALL), tall = of(TALL);
  return small || tall ? { small: small ?? tall / 1.4, tall: tall ?? small * 1.4 } : null;
}

const EDGE = 1.1; // mm: what lies closer to the border is not cut out (segmentation/extract INSET, plus half a pen)
/** The strokes of one box, larger by f from the base line up, and inside the box: what sticks out a little is moved and made smaller instead of cut off. The pen stays as wide as it is. */
export function fitBox(b: Box, ink: number[][], f: number): number[][] {
  const o = bounds(ink), w = (b.w - 2 * EDGE) * MM, h = (b.h - 2 * EDGE) * MM;
  const left = (b.x + EDGE) * MM, top = (b.y + EDGE) * MM, base = (b.y + GUIDES.base) * MM;
  const out = (o.x1 - o.x0) * f > w || o.x0 < left || o.x1 > left + w || base + (o.y0 - base) * f < top || base + (o.y1 - base) * f > top + h;
  if (f === 1 && !out) return ink;
  f *= Math.max(0.7, Math.min(1, w / ((o.x1 - o.x0) * f || 1), h / ((o.y1 - o.y0) * f || 1))); // far outside is a slip, not a large letter: the rest of it is cut off
  const mid = (o.x0 + o.x1) / 2, y0 = base + (o.y0 - base) * f, y1 = base + (o.y1 - base) * f;
  const dy = Math.max(0, top - y0) || Math.min(0, top + h - y1);
  const cx = Math.max(left + ((o.x1 - o.x0) * f) / 2, Math.min(left + w - ((o.x1 - o.x0) * f) / 2, mid));
  return ink.map((s) => s.map((v, i) => (i % 3 === 0 ? cx + (v - mid) * f : i % 3 === 1 ? base + (v - base) * f + dy : v)));
}

/** In the box or in the strip above it, which belongs to no other box: large letters begin there. x, y in template px. */
export const inside = (b: Box, x: number, y: number) => x >= b.x * MM && x <= (b.x + b.w) * MM && y > (b.y - LABEL) * MM && y <= (b.y + b.h) * MM;

/** How long the pen must rest before the next character comes by itself, in ms; 0 = not yet finished, wait for "Weiter". */
export function restAfter(key: string, strokes: number[][]): number {
  if (strokes.length < (PARTS[key] ?? 1)) return 0;
  if (onlyTouched(key, strokes)) return 0;
  return key.length > 1 || (strokes.length === 1 && OFTEN_TWO.includes(key)) ? LONG : PAUSE; // a pair in one go: its dots and bars come afterwards
}

/** All basic characters in small stages, the most frequent first (the first one is enough for the first of PROOF): whoever stops early has written what a text needs most (after two stages 86 % of the letters and digits in our test answers). */
const STAGES = ['enitarslhuodcmf', 'bgkwzpvx0123456', 'äöüßjqy789', 'ABCDEFGHIJKLM', 'NOPQRSTUVWXYZ', 'ÄÖÜ.,!?:-()"'];
/** What is still to be written, stage by stage. Little leftovers go together. */
export function stages(missing: Box[]): Box[][] {
  const out: Box[][] = [];
  for (const keys of STAGES) {
    const boxes = [...keys].flatMap((k) => missing.find((b) => b.key === k) ?? []), last = out.at(-1);
    if (last && last.length + boxes.length <= 13) last.push(...boxes); else if (boxes.length) out.push(boxes);
  }
  return out;
}

/** What can be shown in the own handwriting after each stage, the latest first: only with characters written by then, nothing borrowed. */
const PROOF = ['Das ist jetzt meine Schrift.', 'Das ist meine Schrift', 'Grüße aus Klasse 9b', 'schöne grüße aus der 9b', 'zwei plus drei gibt 5', 'das ist meine schrift'];
export const proof = (has: (key: string) => boolean) => PROOF.find((l) => [...l].every((c) => c === ' ' || has(c)));

/** How long this person takes for a character, in ms: the middle one of the last times measured. Longer than half a minute was a break. */
export function pace(gaps: number[]): number {
  const g = gaps.filter((t) => t < 30000).sort((a, b) => a - b);
  return g.length < 3 ? 5000 : g[g.length >> 1];
}
export function timeText(n: number, ms: number): string {
  const s = (n * ms) / 1000;
  return s <= 50 ? `etwa ${Math.max(1, Math.ceil(s / 10))}0 Sek.` : `etwa ${Math.max(1, Math.round(s / 60))} Min.`;
}

const NAMES: Record<string, string> = { '.': 'einen Punkt', ',': 'ein Komma', '!': 'ein Ausrufezeichen', '?': 'ein Fragezeichen', ':': 'einen Doppelpunkt', '-': 'einen Bindestrich', '(': 'eine Klammer auf', ')': 'eine Klammer zu', '"': 'Anführungszeichen' };
/** "ein kleines" o, "ein großes" O, "die Ziffer" 0: they look alike on the screen. */
export const nameOf = (key: string) => NAMES[key] ?? (/^\p{L}{2,}$/u.test(key) ? 'in einem Zug' : /\p{N}/u.test(key) ? 'die Ziffer' : /\p{Lu}/u.test(key) ? 'ein großes' : 'ein kleines');
