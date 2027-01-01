import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { SYMBOLS } from '../src/glyphstore/symbols';
import { clean } from '../src/renderer/clean';
import { inkY, layout } from '../src/renderer/layout';

const glyph = (key: string): GlyphMeta => ({ src: `${key}-0`, key, w: 34, h: 62, baseline: 62, strokeW: 5 }) as GlyphMeta;
const span = (text: string, keys: string) => {
  const out = clean(text, (c) => c in SYMBOLS || /[\p{L}\p{N} .,:;!?'"\-()/+*=|•[\]{}]/u.test(c));
  const lib = new Map([...new Set(out)].map((c) => [c, [glyph(c)]]));
  const { pages } = layout(out, lib, { xh: 3.4, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 7 });
  return pages[0].glyphs.filter((g) => keys.includes(g.g.key)).flatMap((g) => inkY(g.g, g.m));
};

describe('hohe Blöcke untereinander', () => {
  it('Gauß-Matrix und Gleichungssystem darunter halten Abstand', () => {
    const text = '$$\\begin{pmatrix} 1 & 1 \\\\ 2 & 2 \\\\ 3 & 3 \\\\ 3 & 3 \\\\ 3 & 3 \\end{pmatrix}$$\n\\[\n\\begin{cases} x = 4 \\\\ y = 5 \\\\ z = 6 \\\\ z = 6 \\\\ z = 6 \\end{cases}\n\\]';
    expect(Math.max(...span(text, '123'))).toBeLessThan(Math.min(...span(text, 'xyz456')));
  });
});
