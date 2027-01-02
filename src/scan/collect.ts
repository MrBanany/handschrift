import { tidy } from '../export/goodnotes';
import { penWidth, widen } from '../glyphstore/pen';
import type { Anchor, Variant } from '../glyphstore/types';
import type { PenStroke } from '../import/ink';
import { analyze, components } from '../segmentation/analyze';
import { CURSIVE_KEYS, MM, PAIRS, SINGLES, SYMBOL_KEYS, WORDS, XH } from '../template/layout';
import { cutLetters, FITS, fitOf, jointOf, maskOf, type Joint, type Piece, type Shapes } from './letters';
import { roughWidth, stamp, type Word } from './page';
import { cutStrokes, jointIn, linesOf } from './strokes';

/** A letter found in the notes, in template scale. sure: good enough to be taken without a look. */
export interface Found { v: Variant; conf: number; sure: boolean; word: string }

const xhPx = XH * MM, PAD = 3;
const SITS = /^[a-eh-ik-orstuvwxäöüA-IK-PR-ZÄÖÜ0-9.:!?]$/u, SMALL = /^[acemnorsuvwx]$/u;
const KEEP = new Set([...SINGLES, ...SYMBOL_KEYS]), UNITS = [...new Set([...WORDS, ...PAIRS, ...CURSIVE_KEYS])];
const PER_LETTER = 6, PER_UNIT = 3;
// From SURE on well over 95 % of the letters are cut out right, below LOWEST too many are not; FITS: see fitOf. Measured on 20 handwritings, from pixels and from pen strokes.
const LIMITS = { pixels: { SURE: 0.52, LOWEST: 0.3, FITS }, pen: { SURE: 0.7, LOWEST: 0.45, FITS: 0.092 } }, limits = (w: Word) => (w.ink ? LIMITS.pen : LIMITS.pixels);
const isLetter = (c = '') => /\p{L}/u.test(c);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };

/** Ink rows of a mask, measured from the middle of the small letters (px, down is positive). */
function extent(w: Word, mask: Uint8Array) {
  let top = Infinity, bottom = -Infinity, x0 = Infinity, x1 = -Infinity, n = 0;
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) if (mask[y * w.w + x] >= 128) {
    const v = y - w.mid - w.slope * x;
    top = Math.min(top, v); bottom = Math.max(bottom, v); x0 = Math.min(x0, x); x1 = Math.max(x1, x); n++;
  }
  return n ? { top, bottom, x0, x1, n } : null;
}
type Extent = NonNullable<ReturnType<typeof extent>>;

/** Could this ink be this character at all? up / down / wide in x-heights from the baseline. Catches what a wrong reading leaves behind. */
function plausible(key: string, up: number, down: number, wide: number): boolean {
  const tall = up + down;
  // a unit, or a small letter: ink above or below where none of its letters reaches is a piece of the letter next to it
  if (/^\p{L}+$/u.test(key) && ((down > 0.35 && !/[gjpqyfßzGJQYZ]/.test(key)) || (up > 1.5 && /^[acemnorsuvwxz]+$/.test(key)))) return false;
  if (/^[\p{L}\d]+$/u.test(key) && down < -0.35) return false; // only the dot of an i, the top of a t: the letter itself is missing
  if (/^[gpqy]$/.test(key) && up > 1.55) return false;
  if (key === '.') return up < 0.6 && tall < 0.6 && wide < 0.6;
  if (key === ',') return up < 0.7 && down > 0 && tall < 1.1 && wide < 0.8;
  if (key === ':') return up > 0.4 && up < 1.9 && down < 0.3 && wide < 0.8;
  if (key === ';') return up > 0.4 && up < 1.5 && down > 0 && wide < 0.9;
  if (/^[-–•·→←=~]$/.test(key)) return up > 0.1 && up < 1.3 && down < 0 && tall < (key === '=' || key === '→' || key === '←' ? 1 : 0.6) && (key === '-' ? wide > 0.2 : true);
  if (/^["'*°²³]$/.test(key)) return up > 1 && down < -0.3;
  if (/^[acemnorsuvwxz]$/.test(key)) return up > 0.6 && up < 1.55 && down < 0.5;
  if (/^[bdhklßA-ZÄÖÜ0-9!?%&€]$/.test(key)) return up > 1.1 && up < 4.2 && down < 1.3;
  if (/^[ftiäöü]$/.test(key)) return up > 0.95 && up < 3.6;
  if (/^[gpqyj]$/.test(key)) return down > 0.2 && down < 2.6 && up > 0.5;
  return true;
}

/** Signs made of a fixed number of strokes: anything else caught a bit of a neighbour. */
const PARTS: Record<string, number> = { '.': 1, ',': 1, '-': 1, '–': 1, ':': 2, ';': 2, '!': 2, '=': 2 };
export function wholeSign(key: string, w: Pick<Word, 'w' | 'h' | 'xh'>, mask: Uint8Array): boolean {
  if (!PARTS[key]) return true;
  const { comps } = components(mask.map((v) => (v >= 128 ? 1 : 0)), w.w, w.h), most = Math.max(...comps.map((c) => c.size));
  const parts = comps.filter((c) => c.size > 0.08 * most), tall = (c: { y0: number; y1: number }) => c.y1 - c.y0 + 1;
  // the AI put a colon behind "Mi": what was cut out for it is the i before it
  if (key === ':' && Math.max(...parts.map(tall)) > Math.max(0.35 * w.xh, 1.7 * Math.min(...parts.map(tall)))) return false;
  return parts.length === PARTS[key];
}

/**
 * An AI corrects spelling mistakes: "ging" for the written "gieng". Then the word has a letter more or less than its text, and one cut holds two letters
 * or a part of one. Such a cut is much wider or narrower than the other samples of its letter.
 */
export const oddWidth = (wide: number, usual: number) => wide > 1.5 * usual + 0.15 || wide < 0.6 * usual;

/**
 * The place of a word can be wrong while its letters still look fairly right: "Stoffe" cut out of "Erbanlagen" gives an E for the S. Then most of its letters look more
 * like other letters of the same writer. Measured on scattered text: wrong words 0.75 and up, right ones hardly ever above 0.5.
 */
export function strayWord(letters: Pick<Piece, 'lead' | 'conf'>[]): boolean {
  const known = letters.flatMap((l) => (l.lead == null ? [] : [l.lead]));
  return (known.length >= 3 && known.filter((l) => l < -0.02).length >= 0.6 * known.length) || (letters.length >= 3 && letters.reduce((s, l) => s + l.conf, 0) < 0.35 * letters.length);
}

/** In how many pieces the ink is, specks left out: a letter torn by a pale stroke has more than the others of its kind, one with a bit of its neighbour too. */
function partsOf(w: Word, mask: Uint8Array): number {
  const { comps } = components(mask.map((v) => (v >= 128 ? 1 : 0)), w.w, w.h), most = Math.max(...comps.map((c) => c.size));
  return comps.filter((c) => c.size > 0.02 * most).length;
}

/** What a letter is made of: its pen lines if the page came with them, otherwise its pixels. */
interface Cut { mask: Uint8Array; lines?: PenStroke[] }

/** Enlarged pixels are blurred and, from a photo, frayed: a little more blur rounds the edge off, then it is made as steep as a pen's. Dots and thin strokes keep their width. */
function smooth(a: Uint8Array, w: number, h: number, k: number) {
  const t = Float32Array.from(a), line = (o: number, n: number, step: number) => { for (let i = 0, before = 0; i < n; i++) { const p = o + i * step, v = t[p]; t[p] = (before + 2 * v + (i < n - 1 ? t[p + step] : 0)) / 4; before = v; } };
  for (let pass = 0; pass < Math.min(6, Math.round(1.6 * k * k)); pass++) { for (let y = 0; y < h; y++) line(y * w, w, 1); for (let x = 0; x < w; x++) line(x, h, w); }
  for (let i = 0; i < a.length; i++) a[i] = Math.max(0, Math.min(255, (t[i] - 104) * 2.2 + 128));
}

/** Cut, scaled to the template's size, pen as thick as the other samples. l / r: where the pen came from and ran on to. line: stroke width in the word. */
function toVariant(key: string, w: Word, { mask, lines }: Cut, e: Extent, base: number, xh: number, pen: number, src: string, l: Joint, r: Joint, line: number): Variant | null {
  let y0 = w.h, y1 = 0;
  for (let p = 0; p < mask.length; p++) if (mask[p] >= 128) { const y = (p / w.w) | 0; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const k = xhPx / xh, x0 = e.x0, W = Math.ceil((e.x1 - x0 + 1) * k) + 2 * PAD, H = Math.ceil((y1 - y0 + 1) * k) + 2 * PAD;
  if (W > 1500 || H > 600) return null;
  const cx = (e.x0 + e.x1) / 2, baseline = (w.mid + w.slope * cx + base - y0 + 0.5) * k + PAD;
  const a = new Uint8Array(W * H), at = (x: number, y: number) => (x < 0 || y < 0 || x >= w.w || y >= w.h ? 0 : mask[y * w.w + x]);
  // the same strokes written once more with the pen of the other samples: sharp, whatever the size of the original
  const own = lines?.map(({ pts, w }): PenStroke => ({ w: pen * Math.max(0.7, Math.min(1.5, w / line)), pts: pts.map(([x, y]) => [(x - x0 + 0.5) * k + PAD - 0.5, (y - y0 + 0.5) * k + PAD - 0.5]) }));
  if (own) for (const s of own) stamp(a, W, H, s);
  else for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x0 + (x - PAD + 0.5) / k - 0.5, v = y0 + (y - PAD + 0.5) / k - 0.5, X = Math.floor(u), Y = Math.floor(v), fx = u - X, fy = v - Y;
    a[y * W + x] = at(X, Y) * (1 - fx) * (1 - fy) + at(X + 1, Y) * fx * (1 - fy) + at(X, Y + 1) * (1 - fx) * fy + at(X + 1, Y + 1) * fx * fy;
  }
  if (!lines) smooth(a, W, H, k);
  const plain: Variant = { src, key, w: W, h: H, alpha: a, baseline, entry: null, exit: null, strokeW: 1, ...(own?.length && { ink: own.map(({ pts, w }) => ({ w, pts: tidy(pts.map(([x, y]) => [x + 0.5, y + 0.5])) })) }) }, wide = lines ? pen : isLetter([...key][0]) || /\d/.test(key) ? penWidth(plain) : line * k; // dots and dashes have no stroke to measure
  const d = wide ? Math.max(-0.42 * wide, Math.min(PAD - 0.5, (pen - wide) / 2)) : 0, v = Math.abs(d) > 0.1 ? widen(plain, d) : plain;
  const out: Variant = { ...v, ...analyze(v.alpha, W, H, baseline) };
  const anchor = (j: NonNullable<Joint>): Anchor => ({ x: Math.max(0, Math.min(W - 1, (j.x - x0 + 0.5) * k + PAD - 0.5)), y: Math.max(0, Math.min(H - 1, (j.y - y0 + 0.5) * k + PAD - 0.5)), dx: j.dx, dy: j.dy, w: pen });
  if (l) out.entry = anchor(l);
  if (r) out.exit = anchor(r);
  if (l || r) out.cut = `${l ? 'l' : ''}${r ? 'r' : ''}` as Variant['cut'];
  // a cut stroke gets the round end a pen leaves
  for (const a of [l && out.entry, r && out.exit]) if (a) for (let y = Math.max(0, Math.floor(a.y - pen)); y <= Math.min(H - 1, a.y + pen); y++) for (let x = Math.max(0, Math.floor(a.x - pen)); x <= Math.min(W - 1, a.x + pen); x++)
    out.alpha[y * W + x] = Math.max(out.alpha[y * W + x], 255 * Math.max(0, Math.min(1, pen / 2 + 0.5 - Math.hypot(x - a.x, y - a.y))));
  return out;
}

/**
 * Turns the words found on the pages into samples like those of a filled-in template: the best few of every character, pair and short word
 * the app uses. `doubt`: pages whose text does not seem to belong to them. `tall`: how tall the small letters really are, as a share of the words' xh.
 * `ownPen`: stroke width of the samples already there (template px); without any it is as thick beside the letters as on the pages. `id` keeps the names of two runs apart.
 */
export function collect(words: Word[], prior: { pixels: Shapes; pen: Shapes }, ownPen?: number, id = Date.now().toString(36)): { found: Found[]; doubt: number[]; tall: number } {
  const flat = cutLetters(words.filter((w) => !w.ink), prior.pixels), penned = cutStrokes(words.filter((w) => w.ink), prior.pen), letters = [...flat.letters, ...penned.letters];
  const strips = new Map(flat.strips.map((s) => [s.word, s])), trails = new Map(penned.trails.map((t) => [t.word, t])), penOf = (w: Word) => (trails.get(w) ?? strips.get(w)!).pen;
  const cutOf = (w: Word, from: number, to: number): Cut => {
    const t = trails.get(w);
    if (!t) return { mask: maskOf(strips.get(w)!, from, to) };
    const mask = new Uint8Array(w.w * w.h), lines = linesOf(t, from, to);
    for (const l of lines) stamp(mask, w.w, w.h, l);
    return { mask, lines };
  };
  const doubt = [...new Set(words.map((w) => w.page))].filter((n) => { const l = letters.filter((p) => p.word.page === n); return l.length > 0 && (fitOf(l) ?? 1) < limits(l[0].word).FITS; });
  const inWord = new Map<Word, Piece[]>();
  for (const p of letters) inWord.set(p.word, [...(inWord.get(p.word) ?? []), p]);
  const stray = new Set([...inWord].filter(([, l]) => strayWord(l)).map(([w]) => w));
  const pieces = letters.map((p) => { const { mask } = cutOf(p.word, p.from, p.to); return { ...p, conf: p.conf - (stray.has(p.word) ? 0.3 : 0) + Math.min(0, (p.lead ?? 0) + 0.08), e: extent(p.word, mask), parts: partsOf(p.word, mask) }; });
  // where the line really is and how tall the small letters are: measured on the letters now that they are known
  const lineKey = (w: Word) => `${w.page}/${w.line}`, sits = new Map<string, { x: number; b: number }[]>(), small = new Map<string, number[]>();
  const put = <T,>(m: Map<string, T[]>, k: string, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const p of pieces) if (p.e && p.conf > limits(p.word).LOWEST) {
    if (SITS.test(p.key)) put(sits, lineKey(p.word), { x: p.word.x + p.e.x0, b: p.e.bottom });
    if (SMALL.test(p.key)) put(small, lineKey(p.word), (p.e.bottom - p.e.top) / p.word.xh);
  }
  const usual = median([...small.values()].flat()) || 1;
  const sizeOf = (w: Word) => { const l = small.get(lineKey(w)) ?? [], m = l.length >= 6 ? median(l) : usual; return (Math.abs(m / usual - 1) > 0.12 ? m : usual) * w.xh; };
  const baseOf = (w: Word, x: number) => { const l = sits.get(lineKey(w)); return l && l.length >= 3 ? median([...l].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).slice(0, 7).map((q) => q.b)) : w.xh / 2; };

  const pen = ownPen ?? Math.max(3.5, Math.min(8, median(words.filter((w) => w.text.some(isLetter)).map((w) => (penOf(w) / sizeOf(w)) * xhPx)) || 4.5));

  const by = new Map<string, Piece[]>();
  for (const p of pieces) if (KEEP.has(p.key)) put(by, p.key, p);
  const at = new Map<Word, Piece[]>();
  for (const p of pieces) { if (!at.has(p.word)) at.set(p.word, []); at.get(p.word)![p.from] = p; }
  for (const [word, ls] of at) for (const u of UNITS) {
    const n = [...u].length;
    for (let i = word.text.join('').indexOf(u); i >= 0 && i + n <= ls.length; i = word.text.join('').indexOf(u, i + 1)) if (word.text.slice(i, i + n).join('') === u) put(by, u, { key: u, conf: Math.min(...ls.slice(i, i + n).map((l) => l.conf)), word, from: i, to: i + n });
  }

  const wideOf = (p: (typeof pieces)[number]) => (p.e!.x1 - p.e!.x0 + 1) / p.word.xh, usually = new Map<string, number>();
  for (const [key, l] of by) { const ws = (l as typeof pieces).filter((p) => isLetter(key) && p.e).map(wideOf); if (ws.length >= 4) usually.set(key, median(ws)); }
  const odd = (key: string, e: Extent, w: Word) => { const wide = (e.x1 - e.x0 + 1) / w.xh; return usually.has(key) ? oddWidth(wide, usually.get(key)!) : isLetter(key) && [...key].length === 1 && wide > 2 * roughWidth(key) + 0.5; };
  const whole = new Map<string, number>();
  for (const [key, l] of by) { const n = (l as typeof pieces).flatMap((p) => p.parts || []); if (n.length >= 3) whole.set(key, n.sort((a, b) => a - b)[n.length >> 2]); else if (/^[a-hk-zA-Zß]$/.test(key)) whole.set(key, 1); } // on a pale photo half of the m can be torn: the better quarter counts
  const inkIn = (p: (typeof pieces)[number]) => p.e!.n / p.word.xh ** 2, full = new Map<string, number>();
  for (const [key, l] of by) { const ns = (l as typeof pieces).filter((p) => isLetter(key) && p.e).map(inkIn); if (ns.length >= 4) full.set(key, median(ns)); }
  /** Not in one piece like the others of its kind, or with much less or more ink. Two dots over a letter can be written as one dash. */
  const torn = (p: Piece): boolean => {
    const q = p as (typeof pieces)[number], u = whole.get(p.key), f = full.get(p.key), share = f && q.e ? inkIn(q) / f : 1;
    if (q.parts === undefined) return at.get(p.word)!.slice(p.from, p.to).some(torn); // a pair or a word
    return share < 0.72 || share > 1.5 || (/[äöüÄÖÜ]/.test(p.key) ? q.parts < 2 || q.parts > 3 : u !== undefined && q.parts !== u);
  };

  const jointAt = (p: Piece, i: number) => (isLetter(p.word.text[i - 1]) && isLetter(p.word.text[i]) ? (trails.has(p.word) ? jointIn(trails.get(p.word)!, i) : jointOf(strips.get(p.word)!, i)) : null);
  const out: Found[] = [];
  for (const [key, all] of by) {
    const one = [...key].length === 1, max = one ? PER_LETTER : PER_UNIT, kept: Found[] = [];
    // a cut through more than the one connecting stroke leaves a bit of the neighbour: such samples come last
    const ranked = all.map((p) => { const l = jointAt(p, p.from), r = jointAt(p, p.to); return { p, l, r, score: p.conf - 0.06 * (Math.max(0, (l?.ink ?? 0) - 1.8) + Math.max(0, (r?.ink ?? 0) - 1.8)) - (torn(p) ? 0.15 : 0) }; }).sort((a, b) => b.score - a.score);
    const take = (q: (typeof ranked)[number]) => {
      const { p, l, r } = q, { SURE } = limits(p.word);
      ranked.splice(ranked.indexOf(q), 1);
      const cut = cutOf(p.word, p.from, p.to), e = extent(p.word, cut.mask);
      if (!e) return;
      const xh = sizeOf(p.word), base = baseOf(p.word, p.word.x + e.x0);
      if (!plausible(key, (base - e.top) / xh, (e.bottom - base) / xh, (e.x1 - e.x0 + 1) / xh) || !wholeSign(key, p.word, cut.mask) || odd(key, e, p.word)) return;
      const v = toVariant(key, p.word, cut, e, base, xh, pen, `scan:${id}:${key}:${kept.length}`, l, r, cut.lines || p.word.text.some(isLetter) ? penOf(p.word) : 0);
      if (!v) return;
      if (!one) v.connected = Array.from({ length: p.to - p.from - 1 }, (_, i) => jointAt(p, p.from + i + 1)).every(Boolean);
      kept.push({ v, conf: q.score, sure: q.score >= SURE && !torn(p) && !doubt.includes(p.word.page), word: p.word.text.join('') });
    };
    const fill = (n: number, ok = (_: (typeof ranked)[number]) => true) => { for (let q; kept.length < n && (q = ranked.find((c) => c.score >= limits(c.p.word)[one ? 'LOWEST' : 'SURE'] && (one || !torn(c.p)) && ok(c)));) take(q); };
    fill(max - 2, (c) => !torn(c.p));
    // joined-up writing: one from the start and one from the end of a word, they have no loose end there
    if (!kept.some((f) => !f.v.cut?.includes('l'))) fill(kept.length + 1, (c) => !c.l && c.score >= limits(c.p.word).SURE);
    if (!kept.some((f) => !f.v.cut?.includes('r'))) fill(kept.length + 1, (c) => !c.r && c.score >= limits(c.p.word).SURE);
    fill(max, (c) => kept.length < 3 || !torn(c.p)); // better three good ones than six with holes
    out.push(...kept);
  }
  return { found: out, doubt, tall: usual };
}
