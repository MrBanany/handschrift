import type { PenStroke } from '../import/ink';

/** Stroke anchor in glyph pixel space (MM px/mm). dx/dy: pen direction (unit). w: local stroke width (px). */
export interface Anchor { x: number; y: number; dx: number; dy: number; w: number }

export interface GlyphMeta {
  src: string; // template box id, unique per variant
  key: string; // "a", "ch", "und"
  w: number; h: number;
  baseline: number; // pixel row of the baseline in the bitmap
  entry: Anchor | null; // where the pen arrives from the left
  exit: Anchor | null; // where the pen leaves to the right
  strokeW: number; // mean stroke width (px)
  connected?: boolean; // multi-letter units: were the letters joined?
  /** Cut out of a joined word on the left / right: entry / exit is then the very place where the pen ran on, not an estimate. */
  cut?: 'l' | 'r' | 'lr';
  scale?: number; // size correction from optimizing (1 = as written)
  /** Leftmost/rightmost ink x per horizontal band (renderer/layout BANDS), derived on load, not stored. */
  prof?: { l: (number | null)[]; r: (number | null)[] };
}

/** ink: the strokes the pen really made (glyph px, the first pixel covers 0..1, in writing order), if they are known. Always the same ink as alpha: who changes one changes or drops the other. */
export interface Variant extends GlyphMeta { alpha: Uint8Array; set?: string; ink?: PenStroke[] }
