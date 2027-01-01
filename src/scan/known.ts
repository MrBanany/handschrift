import { SAMPLES } from '../glyphstore/sample';
import type { Variant } from '../glyphstore/types';
import { MM, SINGLES, SYMBOL_KEYS, XH } from '../template/layout';
import { shapeOf, type Shapes } from './letters';
import { shapeOfGlyph } from './strokes';

const LEAN: Record<string, number> = { Caveat: 0.2, 'Playwrite DE LA': 0.25 }; // how far the font's letters lean to the right
const SIZE = XH * MM, H = 5.2 * SIZE, BASE = 3 * SIZE;
interface Glyph { alpha: Uint8Array; w: number; h: number; baseline: number; lean: number; pixels?: Float32Array; pen?: Float32Array | null }
let fonts: Promise<Map<string, Glyph[]>> | null = null;

/** Every character as the three sample handwritings that come with the app write it: a first idea of what an "a" looks like. */
async function fromFonts() {
  const out = new Map<string, Glyph[]>(), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!;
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
      if (alpha.some((a) => a >= 128)) out.set(key, [...(out.get(key) ?? []), { alpha, w: c.width, h: H, baseline: BASE, lean: LEAN[s.family] ?? 0 }]);
    }
  }
  return out;
}

/**
 * What letters can look like: the sample handwritings, and the writer's own samples if there are some already. As pixels and as pen directions,
 * each only where needed. keys: the characters on the pages. lean: of the writing there.
 */
export async function knownShapes(own: Variant[], keys: Set<string>, lean: number, need: { pixels: boolean; pen: boolean }): Promise<{ pixels: Shapes; pen: Shapes }> {
  const base = await (fonts ??= fromFonts().catch((e) => { fonts = null; throw e; })), out = { pixels: new Map() as Shapes, pen: new Map() as Shapes };
  const put = (m: Shapes, k: string, v: Float32Array | null | undefined) => { if (v) m.set(k, [...(m.get(k) ?? []), v]); };
  for (const key of new Set([...keys, ...'abcdefghijklmnopqrstuvwxyz'])) { // the small letters always: whether ink looks like a letter shows only beside the others
    for (const g of base.get(key) ?? []) {
      if (need.pixels) put(out.pixels, key, (g.pixels ??= shapeOf(g, SIZE, g.lean)));
      if (need.pen) put(out.pen, key, (g.pen ??= shapeOfGlyph(g, SIZE, g.lean)));
    }
    for (const v of own.filter((v) => v.key === key).slice(0, 6)) {
      if (need.pixels) put(out.pixels, key, shapeOf(v, SIZE, lean));
      if (need.pen) put(out.pen, key, shapeOfGlyph(v, SIZE, lean));
    }
  }
  return out;
}
