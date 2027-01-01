import { breather } from '../breathe';
import { penWidth } from './pen';
import { extractBox } from '../segmentation/extract';
import type { Affine } from '../segmentation/register';
import { GUIDES, MM, PAGE, SYMBOL_KEYS, TEMPLATE_PAGES, XH, type Box } from '../template/layout';
import { grow } from './grow';
import type { Variant } from './types';

import patrickHand from './fonts/PatrickHand-Regular.ttf?url';
import caveat from './fonts/Caveat.ttf?url';
import playwrite from './fonts/PlaywriteDELA.ttf?url'; // Lateinische Ausgangsschrift: its t has a bar (the VA one has none)

export const SAMPLE_SET = 'Muster';
/** Counted up when the samples are made differently: one made before is made anew when it is next used. */
export const SAMPLE_VERSION = '2';
/** Ready-made handwritings for everyone, built on the device on first use. Fonts are SIL OFL 1.1 (licence next to the files). */
export interface Sample { name: string; label: string; family?: string; url?: string; cursive?: boolean; own: string }
export const SAMPLES: Sample[] = [
  { name: SAMPLE_SET, label: 'Muster (Beispiel)', own: '19°' },
  { name: 'Muster Druckschrift', label: 'Muster: Druckschrift, ordentlich', family: 'Patrick Hand', url: patrickHand, own: ',;°' },
  { name: 'Muster Locker', label: 'Muster: locker und schnell', family: 'Caveat', url: caveat, own: '°' },
  { name: 'Muster Schreibschrift', label: 'Muster: Schreibschrift, verbunden', family: 'Playwrite DE LA', url: playwrite, cursive: true, own: 'xXS()°' },
];
/** Pen strokes (x-heights, as in SYMBOLS) for what a font writes unlike a German pupil: a 1 with a foot, a 9 down on the line like an a, a comma like a full stop, the x of the Ausgangsschrift that reads as æ, its S as a P. */
const STROKES: Record<string, [number, number][][]> = {
  '1': [[[0.02, -1.02], [0.45, -1.52], [0.42, 0]]],
  '9': [[[0.74, -1.22], [0.6, -1.48], [0.28, -1.46], [0.1, -1.18], [0.2, -0.86], [0.5, -0.8], [0.72, -1.04], [0.76, -1.34], [0.72, -0.6], [0.56, 0]]],
  '°': [[[0.24, -1.6], [0.08, -1.5], [0.06, -1.3], [0.2, -1.18], [0.38, -1.26], [0.42, -1.46], [0.24, -1.6]]], // no higher than the digits
  ',': [[[0.2, -0.12], [0.2, 0.06], [0.04, 0.32]]],
  ';': [[[0.22, -0.72]], [[0.2, -0.12], [0.2, 0.06], [0.04, 0.32]]],
  x: [[[0, -0.82], [0.14, -0.96], [0.3, -0.8], [0.5, -0.2], [0.66, -0.02], [0.84, -0.16]], [[0.76, -0.95], [0.05, 0]]],
  X: [[[0.02, -1.4], [0.16, -1.52], [0.34, -1.3], [0.74, -0.2], [0.92, -0.02], [1.08, -0.16]], [[1.05, -1.52], [0.02, 0]]],
  S: [[[0.88, -1.3], [0.76, -1.5], [0.48, -1.54], [0.22, -1.36], [0.22, -1.06], [0.48, -0.84], [0.74, -0.6], [0.78, -0.26], [0.54, -0.02], [0.22, 0], [0.02, -0.2]]],
  '(': [[[0.42, -1.65], [0.14, -1.1], [0.1, -0.3], [0.38, 0.38]]],
  ')': [[[0.08, -1.65], [0.36, -1.1], [0.38, -0.3], [0.06, 0.38]]],
};
export const sampleOf = (name: string) => SAMPLES.find((x) => x.name === name);
export const isSample = (name: string) => !!sampleOf(name);
/** Loads the sample's font (bundled, works offline once cached) and fills the template with it. */
export async function sampleVariants(x: Sample): Promise<Variant[]> {
  if (x.url && x.family) document.fonts.add(await new FontFace(x.family, `url(${x.url})`).load());
  // Arrows, Greek and the like are not in the fonts (the device would put in printed ones): pen strokes in this hand's height, slant and width.
  // Pairs and words only for joined-up writing: a print font sets them tighter than a hand, and they made the app take it for joined.
  const skip = new Set([...SYMBOL_KEYS, ...x.own]);
  const real = await buildSampleSet(x.family ? `"${x.family}"` : FONT, x.cursive ? 0.3 : 1, (b) => !skip.has(b.key) && (!!x.cursive || [...b.key].length === 1));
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
async function buildSampleSet(font: string, wild: number, want: (b: Box) => boolean): Promise<Variant[]> {
  const W = PAGE.w * MM, H = PAGE.h * MM, T: Affine = [MM, 0, 0, 0, MM, 0];
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = `100px ${font}`;
  const size = (100 * XH * MM * 0.95) / (ctx.measureText('x').actualBoundingBoxAscent || 50); // x-height = template x-height
  const out: Variant[] = [];
  // One scratch canvas per letter: drawn there straight, then copied row by row and column by column with a small wave (a hand's tremor)
  // and a random slant, size and lean, so no two boxes look printed. Fonts alone are too even to pass as handwriting.
  const g = document.createElement('canvas'), gc = g.getContext('2d')!, g2 = document.createElement('canvas'), gc2 = g2.getContext('2d')!;
  let seed = 7;
  const rest = breather(40); // the start page is open meanwhile and has to answer to taps; longer bites than usual, for fewer interruptions
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; }; // -1..1, same set every time
  for (const boxes of TEMPLATE_PAGES.map((p) => p.filter(want)).filter((p) => p.length)) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    for (const b of boxes) {
      const k = size * (1 + rnd() * 0.05 * wild);
      g.width = g2.width = Math.ceil(b.w * MM); g.height = g2.height = Math.ceil(b.h * MM);
      gc.setTransform(1, 0, 0, 1, 0, 0);
      gc.translate((2 + rnd() * 0.5 * wild) * MM, (GUIDES.base + rnd() * 0.3 * wild) * MM);
      gc.rotate(rnd() * 0.035 * wild);
      gc.transform(1 + rnd() * 0.06 * wild, 0, (-0.05 * rnd() - 0.05) * wild, 1 + rnd() * 0.06 * wild, 0, 0); // lean: mostly a little to the right
      gc.font = `${k}px ${font}`;
      gc.fillStyle = '#15151c';
      gc.fillText(b.key, 0, 0);
      const amp = (0.15 + 0.1 * Math.abs(rnd())) * MM * XH / 3 * wild, f = (1.5 + rnd()) / (XH * MM), ph = rnd() * 3, f2 = (1.8 + rnd()) / (XH * MM), ph2 = rnd() * 3;
      for (let y = 0; y < g.height; y++) gc2.drawImage(g, 0, y, g.width, 1, amp * Math.sin(y * f + ph), y, g.width, 1);
      for (let x = 0; x < g.width; x++) ctx.drawImage(g2, x, 0, 1, g.height, b.x * MM + x, b.y * MM + 0.7 * amp * Math.sin(x * f2 + ph2), 1, g.height);
      await rest();
    }
    const img = { data: ctx.getImageData(0, 0, W, H).data, width: W, height: H }; // plain object: ImageData's getters, read per pixel in extractBox, cost most of the time
    for (const b of boxes) { const v = extractBox(img, T, b); if (v) out.push(v); await rest(); }
  }
  c.width = 0;
  return out;
}
