import { describe, expect, it } from 'vitest';
import { change, type Look } from '../src/fach';
import type { GlyphMeta } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { layout, type Page, type Settings } from '../src/renderer/layout';
import { moved, randAt, type Rand } from '../src/renderer/rand';

const look = (o: Partial<Look> = {}): Look => ({ hasty: '0.3', xh: '2.6', lineH: '8.7', margin: '15', weight: '0', ink: '#1c2340', headInk: '', markInk: '', background: 'lined', rand: '', page: 'a4', ...o });

describe('subjects', () => {
  it('starts a subject with its paper and ink, keeps the rest, and remembers what was set', () => {
    const a = change({}, 'andere', 'mathe', look({ xh: '3.1', rand: 'rechts' }));
    expect(a.fresh).toBe(true);
    expect(a.look).toEqual(look({ xh: '3.1', rand: 'rechts', background: 'grid', ink: '#1f4fbf' }));
    const mine = look({ background: 'dots', ink: '#22684a' });
    const b = change(a.looks, 'mathe', 'andere', mine);
    expect(b).toMatchObject({ fresh: false, look: look({ xh: '3.1', rand: 'rechts' }) }); // exactly as it was before
    expect(change(b.looks, 'andere', 'mathe', b.look)).toMatchObject({ fresh: false, look: mine });
  });
});

describe('correction margin', () => {
  const glyph = (key: string, i: number): GlyphMeta => ({ src: `${key}-${i}`, key, w: 60, h: 120, baseline: 100, strokeW: 5, entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 58, y: 95, dx: 0.8, dy: -0.6, w: 5 } });
  const lib = new Map([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-=().,:/|<>'].map((c) => [c, [glyph(c, 0), glyph(c, 1)]]));
  const text = `${'das blut fliesst durch das herz und wird in der lunge mit sauerstoff angereichert '.repeat(12)}\n\n2x^2 + 4x = 0 | :2\nx^2 + 2x = 0\n\n| x | 0 | 1 |\n|---|---|---|\n| y | 2 | 3 |\n\n[[plot: x^2 - 1, -3..3]]\n\n[[schriftlich: 345 + 278]]\n\n[[figur: dreieck a=5 cm b=4 cm gamma=90° c=?]]\n\n[[baum: rot 3/5 (rot 2/4, blau 2/4); blau 2/5 (rot 3/4, blau 1/4)]]\n\n[[diagramm: säulen Apfel 5, Birne 3]]\n\n[[schaltplan: Batterie 9V, Schalter, Lampe]]\n\n[[kräfte: schiefe Ebene 30°, F_G, F_N]]\n\n> Merke: die kammer pumpt das blut in den koerper und wieder zurueck\n\n\\frac{a+b}{c} = 3`;
  const span = (pages: Page[]) => {
    const xs = pages.flatMap((p) => [...p.glyphs.flatMap(({ g, m }) => [m[4], m[0] * g.w + m[4]]), ...p.connectors.flatMap((c) => c.p.map(([x]) => x)), ...p.missing.flatMap((m) => [m.x, m.x + m.w]), ...p.marks.flatMap((k) => [k.x0, k.x1])]);
    return [Math.min(...xs), Math.max(...xs)];
  };

  it('no margin: nothing changes', () => expect(randAt('', 210, 15, 8.7)).toEqual({ pageW: 210, dx: 0 }));

  for (const [page, pageW, pageH] of [['a4', 210, 297], ['a4q', 297, 210], ['a5', 148, 210]] as const) for (const lineH of [6.4, 8.7, 10, 12]) for (const side of ['links', 'rechts'] as Rand[])
    it(`the writing stays out of it: ${page}, ${lineH} mm, ${side}`, () => {
      const { x, ...beside } = randAt(side, pageW, 15, lineH);
      const s: Settings = { xh: 0.3 * lineH, lineH, margin: 15, hasty: 1, seed: 1, pageH, ...beside };
      for (let seed = 1; seed < 6; seed++) {
        const { pages } = moved(layout(clean(text, (ch) => lib.has(ch)), lib, { ...s, seed }), beside.dx), [l, r] = span(pages);
        if (side === 'links') { expect(l).toBeGreaterThan(x!); expect(r).toBeLessThan(pageW); } else { expect(r).toBeLessThan(x!); expect(l).toBeGreaterThan(0); }
      }
      const boxes = (x! - 15) / (lineH / 2); // on a line of squared paper, as drawn axes are
      expect(boxes).toBeCloseTo(Math.round(boxes), 6);
      expect(beside.dx / (lineH / 2)).toBeCloseTo(Math.round(beside.dx / (lineH / 2)), 6);
    });
});
