import { SAMPLES } from '../glyphstore/sample';
import type { Variant } from '../glyphstore/types';
import { MM, SINGLES, SYMBOL_KEYS, XH } from '../template/layout';
import { shapeOf, type Shapes } from './letters';

const LEAN: Record<string, number> = { Caveat: 0.2, 'Playwrite DE LA': 0.25 }; // how far the font's letters lean to the right
const SIZE = XH * MM, H = 5.2 * SIZE, BASE = 3 * SIZE;
let fonts: Promise<Shapes> | null = null;

/** Every character as the three sample handwritings that come with the app write it: a first idea of what an "a" looks like. */
async function fromFonts(): Promise<Shapes> {
  const out: Shapes = new Map(), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!;
  for (const s of SAMPLES) {
    if (!s.url || !s.family) continue;
    document.fonts.add(await new FontFace(s.family, `url(${s.url})`).load());
    x.font = `100px "${s.family}"`;
    const font = `${(100 * SIZE) / (x.measureText('x').actualBoundingBoxAscent || 50)}px "${s.family}"`;
    for (const key of [...SINGLES, ...SYMBOL_KEYS]) {
      x.font = font;
      const m = x.measureText(key), left = Math.ceil(m.actualBoundingBoxLeft) + 2;
      c.width = Math.max(4, left + Math.ceil(m.actualBoundingBoxRight) + 2); c.height = H;
      x.font = font; // setting the size of a canvas resets it
      x.fillText(key, left, BASE);
      const d = x.getImageData(0, 0, c.width, H).data, alpha = new Uint8Array(c.width * H);
      for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
      if (alpha.some((a) => a >= 128)) out.set(key, [...(out.get(key) ?? []), shapeOf({ alpha, w: c.width, h: H, baseline: BASE }, SIZE, LEAN[s.family] ?? 0)]);
    }
  }
  return out;
}

/** What letters can look like: the sample handwritings, and the writer's own samples if there are some already. lean: of the pages being read. */
export async function knownShapes(own: Variant[], lean: number): Promise<Shapes> {
  const base = await (fonts ??= fromFonts().catch((e) => { fonts = null; throw e; })), out: Shapes = new Map([...base].map(([k, l]) => [k, [...l]]));
  for (const v of own) {
    if ([...v.key].length > 1) continue;
    const l = out.get(v.key) ?? [];
    if (l.length < 9) out.set(v.key, [...l, shapeOf(v, SIZE, lean)]);
  }
  return out;
}
