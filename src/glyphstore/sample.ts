import { breather } from '../breathe';
import { HIGH, LIFTS } from '../connectors/connect';
import { penWidth } from './pen';
import { analyze, components } from '../segmentation/analyze';
import { extractBox } from '../segmentation/extract';
import { GUIDES, MM, SINGLES, SYMBOL_KEYS, TEMPLATE_PAGES, XH, type Box } from '../template/layout';
import { grow } from './grow';
import type { Anchor, Variant } from './types';

// The font files are cut down to Latin-1 and a few signs and to one weight (fontTools: instancer wght=400, subset --layout-features=* ), a third of the size:
// a character added to SINGLES beyond that has to be in them, or the device puts in a printed one.
import patrickHand from './fonts/PatrickHand-Regular.ttf?url';
import caveat from './fonts/Caveat.ttf?url';
import playwrite from './fonts/PlaywriteDELA.ttf?url'; // Lateinische Ausgangsschrift: its t has a bar (the VA one has none)

export const SAMPLE_SET = 'Muster';
/** Counted up when the samples are made differently: one made before is made anew when it is next used. */
export const SAMPLE_VERSION = '6';
/** Ready-made handwritings for everyone, built on the device on first use. Fonts are SIL OFL 1.1 (licence next to the files). */
export interface Sample { name: string; label: string; family?: string; url?: string; cursive?: boolean; own: string }
export const SAMPLES: Sample[] = [
  { name: SAMPLE_SET, label: 'Muster (Beispiel)', own: '19°' },
  { name: 'Muster Druckschrift', label: 'Muster: Druckschrift, ordentlich', family: 'Patrick Hand', url: patrickHand, own: ',;°7@×' },
  { name: 'Muster Locker', label: 'Muster: locker und schnell', family: 'Caveat', url: caveat, own: '°57×' },
  { name: 'Muster Schreibschrift', label: 'Muster: Schreibschrift, verbunden', family: 'Playwrite DE LA', url: playwrite, cursive: true, own: 'xXS()°×' },
];
/** Pen strokes (x-heights, as in SYMBOLS) for what a font writes unlike a German pupil: a 1 with a foot, a 9 down on the line like an a, a comma like a full stop, the x of the Ausgangsschrift that reads as æ, its S as a P, a 7 like a z with a bar, a 5 like an S, an @ that runs full of ink, a × that leans until it is a λ. */
export const STROKES: Record<string, [number, number][][]> = {
  '1': [[[0.02, -1.02], [0.45, -1.52], [0.42, 0]]],
  '9': [[[0.74, -1.22], [0.6, -1.48], [0.28, -1.46], [0.1, -1.18], [0.2, -0.86], [0.5, -0.8], [0.72, -1.04], [0.76, -1.34], [0.72, -0.6], [0.56, 0]]],
  '°': [[[0.24, -1.6], [0.08, -1.5], [0.06, -1.3], [0.2, -1.18], [0.38, -1.26], [0.42, -1.46], [0.24, -1.6]]], // no higher than the digits
  ',': [[[0.2, -0.12], [0.2, 0.06], [0.04, 0.32]]],
  ';': [[[0.22, -0.72]], [[0.2, -0.12], [0.2, 0.06], [0.04, 0.32]]],
  // both lines of x and × lean apart even after the hand's slant is added (else it read as τ), and neither ends up at 45°: thinning eats such a line, and × was drawn as λ
  x: [[[-0.2, -0.8], [-0.12, -0.95], [0.04, -0.8], [0.41, -0.2], [0.6, -0.02], [0.74, -0.14]], [[0.46, -0.95], [0.08, 0]]],
  '×': [[[-0.14, -0.8], [0.84, -0.18]], [[0.76, -0.79], [-0.08, -0.21]]],
  '5': [[[0.2, -1.48], [0.12, -0.86], [0.4, -0.96], [0.66, -0.74], [0.64, -0.32], [0.4, -0.02], [0.04, -0.12]], [[0.2, -1.48], [0.72, -1.53]]],
  '7': [[[0.02, -1.42], [0.7, -1.5], [0.24, 0]], [[0.18, -0.74], [0.66, -0.79]]],
  '@': [[[0.78, -0.95], [0.6, -1.08], [0.42, -0.92], [0.4, -0.62], [0.56, -0.5], [0.72, -0.66], [0.8, -1], [0.78, -0.6], [0.92, -0.48], [1.1, -0.62], [1.16, -0.95], [1, -1.3], [0.66, -1.46], [0.28, -1.3], [0.08, -0.88], [0.14, -0.38], [0.44, -0.06], [0.84, -0.08]]],
  X: [[[0.02, -1.4], [0.16, -1.52], [0.34, -1.3], [0.74, -0.2], [0.92, -0.02], [1.08, -0.16]], [[1.05, -1.52], [0.02, 0]]],
  S: [[[0.88, -1.3], [0.76, -1.5], [0.48, -1.54], [0.22, -1.36], [0.22, -1.06], [0.48, -0.84], [0.74, -0.6], [0.78, -0.26], [0.54, -0.02], [0.22, 0], [0.02, -0.2]]],
  '(': [[[0.42, -1.65], [0.14, -1.1], [0.1, -0.3], [0.38, 0.38]]],
  ')': [[[0.08, -1.65], [0.36, -1.1], [0.38, -0.3], [0.06, 0.38]]],
};
/** The letters a German text is made of: four more of each than the template asks for, so that the same one does not come round every few words. Not for joined-up writing: its letters come from joinedLetters. */
export const OFTEN: Box[] = [...'enirstadhulcgmo'].flatMap((key, i) => [0, 1, 2, 3].map((n) => ({ ...TEMPLATE_PAGES[0][4 * i + n], id: `muster:${key}+${n}`, key })));
export const sampleOf = (name: string) => SAMPLES.find((x) => x.name === name);
export const isSample = (name: string) => !!sampleOf(name);
/** Loads the sample's font (bundled, works offline once cached) and fills the template with it. */
/** soon: the first samples of the characters in `text`, long before the rest: enough to write that text. */
export async function sampleVariants(x: Sample, text = '', soon?: (vs: Variant[]) => void): Promise<Variant[]> {
  if (x.url && x.family) document.fonts.add(await new FontFace(x.family, `url(${x.url})`).load());
  // Arrows, Greek and the like are not in the fonts (the device would put in printed ones): pen strokes in this hand's height, slant and width.
  // No pairs and words: a print font sets them tighter than a hand, and they made the app take it for joined. Joined-up letters are cut out of joined words, see joinedLetters.
  const skip = new Set([...SYMBOL_KEYS, ...x.own]);
  const real = await buildSampleSet(x.family ? `"${x.family}"` : FONT, x.cursive ? 0.3 : 1, (b) => !skip.has(b.key) && [...b.key].length === 1 && !(x.cursive && isLetter(b.key)), text, soon && !x.cursive ? (vs) => soon(vs.map((v) => ({ ...v, entry: null, exit: null }))) : undefined);
  if (x.cursive) real.push(...await joinedLetters(`"${x.family}"`, [...SINGLES.filter((k) => isLetter(k) && !skip.has(k))]));
  if (!x.cursive) for (const v of real) v.entry = v.exit = null; // print: letters stand side by side, a guessed join pushed them into each other
  const rest = breather(40); // grow() measures every letter's pen: done here in bites, it finds them ready
  for (const v of real) { penWidth(v); await rest(); }
  const strokes = Object.fromEntries([...x.own].map((k) => [k, STROKES[k]]));
  return [...real, ...grow(real, strokes, 4).map((v) => ({ ...v, src: v.src.replace(/^derived:/, 'muster:') }))]; // part of the sample, not made up for the user
}
// Handwriting-style fonts that ship with iPadOS, Android, Windows and macOS; nothing is bundled.
const FONT = '"Bradley Hand", "Segoe Print", "Ink Free", "Noteworthy", "Comic Sans MS", cursive';

/**
 * Builds a demo set on the device: fills the template virtually with a system handwriting font
 * (each box a little different) and cuts it out with the same code as a real import.
 */
/** wild: how uneven (0 = as the font draws it, 1 = full); joined-up writing needs its lead-in and lead-out strokes in place. */
async function buildSampleSet(font: string, wild: number, want: (b: Box) => boolean, text: string, soon?: (vs: Variant[]) => void): Promise<Variant[]> {
  const g = document.createElement('canvas'), gc = g.getContext('2d', { willReadFrequently: true })!; // one box, cut out as if it lay on its page
  gc.font = `100px ${font}`;
  const size = (100 * XH * MM * 0.95) / (gc.measureText('x').actualBoundingBoxAscent || 50); // x-height = template x-height
  const out: (Variant | null)[] = [];
  // Each letter is drawn straight, then shifted row by row and column by column with a small wave (a hand's tremor), at a random slant, size and lean,
  // so no two boxes look printed. Fonts alone are too even to pass as handwriting. Shifted in plain numbers: a drawImage for every row and column took most of the time.
  let seed = 7;
  const rest = breather(40); // the start page is open meanwhile and has to answer to taps; longer bites than usual, for fewer interruptions
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; }; // -1..1, same set every time
  // the chances are drawn in the order of the pages, so the boxes can be made in any order and come out the same
  const jobs = [...TEMPLATE_PAGES, OFTEN].flatMap((p) => p.filter(want)).map((b, i) => ({ b, i, r: Array.from({ length: 12 }, rnd) })), twice = new Map<string, number>();
  const first = soon ? jobs.filter(({ b }) => { const n = (twice.get(b.key) ?? 0) + 1; twice.set(b.key, n); return n < 3 && text.includes(b.key); }) : [], early = new Set(first);
  for (const job of [...first, null, ...jobs.filter((j) => !early.has(j))]) {
    if (!job) { if (first.length) soon!(first.map(({ i }) => out[i]).filter((v) => !!v)); continue; }
    const { b, i, r } = job, k = size * (1 + r[0] * 0.05 * wild), X = Math.round(b.x * MM), Y = Math.round(b.y * MM);
    const W = g.width = Math.ceil(b.w * MM), H = g.height = Math.ceil(b.h * MM);
    gc.translate((2 + r[1] * 0.5 * wild) * MM, (GUIDES.base + r[2] * 0.3 * wild) * MM);
    gc.rotate(r[3] * 0.035 * wild);
    gc.transform(1 + r[4] * 0.06 * wild, 0, (-0.05 * r[5] - 0.05) * wild, 1 + r[6] * 0.06 * wild, 0, 0); // lean: mostly a little to the right
    gc.font = `${k}px ${font}`;
    gc.fillStyle = '#15151c';
    gc.fillText(b.key, 0, 0);
    const amp = (0.15 + 0.1 * Math.abs(r[7])) * MM * XH / 3 * wild, f = (1.5 + r[8]) / (XH * MM), ph = r[9] * 3, f2 = (1.8 + r[10]) / (XH * MM), ph2 = r[11] * 3;
    const px = gc.getImageData(0, 0, W, H).data, row = new Float32Array(W * H), data = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < H; y++) {
      const by = amp * Math.sin(y * f + ph), to = Math.floor(by), part = by - to;
      for (let x = 0; x < W; x++) { const ink = px[(y * W + x) * 4 + 3]; if (ink) { const q = x + to; if (q >= 0 && q < W) row[y * W + q] += ink * (1 - part); if (q >= -1 && q < W - 1) row[y * W + q + 1] += ink * part; } }
    }
    for (let x = 0; x < W; x++) {
      const by = 0.7 * amp * Math.sin(x * f2 + ph2), from = Math.floor(-by), part = -by - from;
      for (let y = Math.max(0, -from); y < H && y + from + 1 < H; y++) {
        const p = (y + from) * W + x, ink = row[p] * (1 - part) + row[p + W] * part;
        if (ink) { const q = (y * W + x) * 4; data[q] = data[q + 1] = 255 - ink * 0.918; data[q + 2] = 255 - ink * 0.89; } // #15151c on white
      }
    }
    out[i] = extractBox({ data, width: W, height: H }, [MM, 0, -X, 0, MM, -Y], b);
    await rest();
  }
  g.width = 0;
  return out.filter((v) => !!v);
}

const isLetter = (k: string) => /^\p{L}$/u.test(k);
/** The one stroke that crosses column x between two joined letters (rows y0 to y1), or null: nothing there, or more than one. */
function crossing(a: Uint8Array, w: number, x: number, y0: number, y1: number): { y: number; n: number } | null {
  let n = 0, sum = 0, last = -1;
  for (let y = y0; y < y1; y++) if (a[y * w + x] >= 128) { if (n && y > last + 1) return null; n++; sum += y; last = y; }
  return n ? { y: sum / n, n } : null;
}
/** Height (x-heights) at which a stroke that comes up from the line is parted: further up it runs through the foot of an l, h or k. */
const CUT = 0.22;
/**
 * Where to part two joined letters near column `at`, with the direction of the pen there. A stroke that comes up from the line is always parted at the same
 * height, so that any two halves meet; one that leaves high up (b, o, r, v, w) where the next letter begins.
 */
export function partAt(a: Uint8Array, w: number, at: number, base: number, high: boolean): Anchor | null {
  const xh = XH * MM, y0 = Math.max(0, Math.round(base - (high ? 1.08 : 0.6) * xh)), y1 = Math.round(base + 0.15 * xh), cross = (x: number) => crossing(a, w, x, y0, y1);
  let best: Anchor | null = null, cost = Infinity;
  for (let x = Math.max(4, Math.round(at - (high ? 0.3 : 0.5) * xh)); x <= Math.min(w - 5, at + 0.15 * xh); x++) {
    const c = cross(x), l = cross(x - 3), r = cross(x + 3);
    if (!c || !l || !r || (!high && c.n > 0.27 * xh)) continue; // a tall cut runs down a stem, not through the stroke between the letters
    const d = high ? c.n + 0.15 * Math.abs(x - at) : 0.3 * c.n + Math.abs(base - CUT * xh - c.y), len = Math.hypot(6, r.y - l.y);
    if (d < cost) { cost = d; best = { x, y: c.y, dx: 6 / len, dy: (r.y - l.y) / len, w: (c.n * 6) / len }; }
  }
  return best;
}
/** Is there still a whole letter beyond the cut at column x? Then the font does not join the two (A), and the neighbour would stay in the sample ("Anll"). */
export function strangers(a: Uint8Array, labels: Int32Array, w: number, x: number, side: number): boolean {
  const size = new Map<number, number>(), near = new Set<number>();
  for (let q = 0; q < a.length; q++) if (a[q] > 40) {
    if (((q % w) - x) * side > 0) size.set(labels[q], (size.get(labels[q]) ?? 0) + 1);
    else near.add(labels[q]);
  }
  return [...size].some(([l, n]) => n > 2 * XH * MM && !near.has(l));
}
/**
 * The letters of a joined-up font, cut out of joined words like a user's (Variant.cut): a font draws the stroke between two letters to suit both, and after
 * b, o, r, v, w it runs on high up. So each letter once for the start of a word, after a low and after a high stroke, each with and without a letter behind it.
 */
async function joinedLetters(font: string, keys: string[]): Promise<Variant[]> {
  const W = 340, H = 220, base = 130, xh = XH * MM, x0 = 70, out: Variant[] = [];
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = `100px ${font}`;
  const size = (100 * xh * 0.95) / (ctx.measureText('x').actualBoundingBoxAscent || 50);
  const rest = breather(40);
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  for (const key of keys) for (const before of key !== key.toLowerCase() ? [''] : ['', 'n', 'o']) for (const after of LIFTS.test(key) ? [''] : ['', 'n']) next: for (let i = 0; i < 3; i++) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.font = `${size}px ${font}`;
    const width = (t: string) => ctx.measureText(t).width, all = width(before + key + after), sx = 1 + 0.04 * rnd(), sy = 1 + 0.02 * rnd();
    ctx.setTransform(sx, 0.006 * rnd(), -0.015 - 0.015 * rnd(), sy, x0, base);
    ctx.fillText(before + key + after, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data, a = new Uint8Array(W * H), amp = 0.5 + 0.3 * rnd(), ph = 3 * rnd(), f = (1.5 + 0.7 * rnd()) / xh;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // a small wave, a hand's tremor
      const u = x + amp * Math.sin(y * f + ph), v = y + amp * Math.sin(x * f + ph), ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy;
      if (ix < 0 || iy < 0 || ix + 1 >= W || iy + 1 >= H) continue;
      const q = (i: number, j: number) => px[((iy + j) * W + ix + i) * 4 + 3];
      const ink = (q(0, 0) * (1 - fx) + q(1, 0) * fx) * (1 - fy) + (q(0, 1) * (1 - fx) + q(1, 1) * fx) * fy;
      a[y * W + x] = Math.max(0, Math.min(255, 2.34 * ink - 191)); // as dark as extractBox makes it
    }
    const entry = before ? partAt(a, W, x0 + (all - width(key + after)) * sx, base, before === 'o') : null, exit = after ? partAt(a, W, x0 + (all - width(after)) * sx, base, HIGH.test(key)) : null;
    if ((before && !entry) || (after && !exit)) continue;
    // cut through that one stroke: the piece that hangs on its other side is the neighbour (a loop may lean over it)
    for (const [p, side] of [[entry, -1], [exit, 1]] as const) if (p) {
      for (let y = Math.round(p.y - 0.2 * xh); y <= p.y + 0.2 * xh; y++) a[y * W + p.x + side] = 0;
      const { labels } = components(a.map((v) => (v > 40 ? 1 : 0)), W, H), near = (d: number) => { for (let k = 0; k < 6; k++) for (const s of [1, -1]) { const n = labels[(Math.round(p.y) + s * k) * W + p.x + d]; if (n >= 0) return n; } return -1; };
      const gone = near(2 * side);
      if (gone >= 0 && gone !== near(0)) for (let q = 0; q < a.length; q++) if (labels[q] === gone) a[q] = 0;
      if (gone === near(0)) for (let y = Math.round(base - 1.08 * xh); y < base + 0.15 * xh; y++) for (let x = p.x + side; x >= 0 && x < W; x += side) a[y * W + x] = 0; // they touch elsewhere too
      if (strangers(a, labels, W, p.x, side)) continue next;
    }
    let l = W, r = -1, t = H, b = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 40) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    if (r < 0) continue;
    l -= 2; t -= 2;
    const w = r + 3 - l, h = b + 3 - t, alpha = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) alpha.set(a.subarray((y + t) * W + l, (y + t) * W + l + w), y * w);
    const moved = (p: Anchor | null) => p && { ...p, x: p.x - l, y: p.y - t }, found = analyze(alpha, w, h, base - t);
    out.push({
      src: `muster:${key}:${before}-${after}:${i}`, key, w, h, alpha, baseline: base - t, ...found, entry: moved(entry) ?? found.entry, exit: moved(exit) ?? found.exit,
      ...(entry || exit ? { cut: `${entry ? 'l' : ''}${exit ? 'r' : ''}` as Variant['cut'] } : {}),
    });
    await rest();
  }
  c.width = 0;
  return out;
}
