import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { inkX, inkY, layout, type Settings } from '../src/renderer/layout';

const glyph = (key: string, i: number): GlyphMeta => ({
  src: `${key}-${i}`, key, w: 40, h: 120, baseline: 100, strokeW: 5,
  entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 38, y: 95, dx: 0.8, dy: -0.6, w: 5 },
});
const S: Settings = { xh: 2.4, lineH: 8, margin: 12, pageW: 210, pageH: 297, hasty: 0.6, seed: 1 };
const write = (src: string, s = S) => {
  const text = clean(src, () => true);
  return layout(text, new Map([...new Set(text.replace(/[\s\u0001-\u001f\uf700-\uf7ff]/g, ''))].map((c) => [c, [glyph(c, 0), glyph(c, 1)]])), s);
};
const row = (...c: string[]) => `| ${c.join(' | ')} |\n`;
const TABLE = row('Merkmal', 'Mitose', 'Meiose') + row('---', '---', '---') + row('Ort', 'Körperzellen', 'Keimdrüsen')
  + row('Tochterzellen', '2 gleiche, diploid', '4 verschiedene, haploid und auch noch ein langer Satz, der umbricht') + row('Brüche', '$\\frac{1}{2}$', '');

describe('line starts', () => {
  const at = (src: string, seed: number) => write(src, { ...S, seed }).pages[0].glyphs.map(({ g, m }) => ({ k: g.key, x: inkX(g, m)[0] }));
  it('puts no bullet on the number after it, and the steps of a calculation under each other', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const [dot, one] = at('- 14. Juli', seed);
      expect(one.x - dot.x, `seed ${seed}`).toBeGreaterThan(S.xh);
      const xs = at('a = 4\nb = 6\nc = 8\nd = 10', seed).filter((p) => /[a-d]/.test(p.k)).map((p) => p.x);
      expect(Math.max(...xs) - Math.min(...xs), `seed ${seed}`).toBeLessThan(0.6 * S.xh);
    }
  });
  it('leaves flag emoji out', () => expect(clean('🇫🇷 Ursachen 👍🏽', () => false).trim()).toBe('Ursachen'));
});
describe('tables', () => {
  it('draws the lines and keeps every letter inside its cell', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { pages: [p] } = write(TABLE, { ...S, seed });
      const up = p.connectors.filter((c) => Math.abs(c.p[3][1] - c.p[0][1]) > 20 && Math.abs(c.p[3][0] - c.p[0][0]) < 3).map((c) => (c.p[0][0] + c.p[3][0]) / 2).sort((a, b) => a - b);
      expect(up, `seed ${seed}`).toHaveLength(4); // the edges of three columns
      for (const { g, m } of p.glyphs) {
        const [l, r] = inkX(g, m);
        for (const x of up) expect(l > x - 0.4 || r < x + 0.4, `seed ${seed}: ${g.key} ${l}-${r} on the line at ${x}`).toBe(true);
        expect(r).toBeLessThan(up[3]);
      }
    }
  });
  it('goes on over the page with lines on both pages, no row split and nothing past the bottom', () => {
    const { pages } = write(TABLE + row('Zeile', 'mit', 'Text').repeat(50));
    expect(pages.length).toBe(2);
    for (const p of pages) {
      expect(p.connectors.filter((c) => Math.abs(c.p[3][1] - c.p[0][1]) > 20)).toHaveLength(4);
      expect(Math.max(...p.glyphs.map(({ g, m }) => inkY(g, m)[1]), ...p.connectors.flatMap((c) => c.p.map((q) => q[1])))).toBeLessThan(S.pageH - 1);
    }
  });
  it('keeps two tables with different columns apart, and fills up rows with cells missing or too many', () => {
    const { pages: [p] } = write(row('a', 'b') + row('---', '---') + row('Wort', '') + '\n' + row('x', '0', '1', '2', '3') + row('---', '---', '---', '---', '---') + row('y', '4', '2', '0', '-2') + row('z', '4'));
    const up = p.connectors.filter((c) => Math.abs(c.p[3][1] - c.p[0][1]) > 10 && Math.abs(c.p[3][0] - c.p[0][0]) < 3);
    expect(up).toHaveLength(3 + 6);
    const xs = up.slice(3).map((c) => c.p[0][0]), wide = xs.slice(2).map((x, k) => x - xs[k + 1]);
    expect(Math.max(...wide) - Math.min(...wide)).toBeLessThan(1); // a value table: equal columns
  });
  it('writes a table that cannot fit the page as lines, and nothing gets lost', () => {
    const wide = Array.from({ length: 6 }, (_, i) => `Donaudampfschifffahrt${i}`);
    const { pages } = write(row(...wide) + row(...wide.map(() => '---')) + row(...wide));
    expect(pages[0].connectors.filter((c) => Math.abs(c.p[3][1] - c.p[0][1]) > 10)).toHaveLength(0);
    expect(pages[0].lines.map((l) => l.text).join(' ').match(/Donaudampfschifffahrt\d/g)).toHaveLength(12);
  });
});
