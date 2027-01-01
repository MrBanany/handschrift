import { describe, expect, it } from 'vitest';
import { foreign } from '../src/glyphstore/grow';
import type { GlyphMeta, Variant } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { layout, type Settings } from '../src/renderer/layout';
import { EMPH, HEAD, INDENT } from '../src/renderer/markers';
import { glued } from '../src/renderer/prosa';

const has = () => true;
const glyph = (key: string): GlyphMeta => ({ src: key, key, w: 60, h: 120, baseline: 100, strokeW: 5, entry: null, exit: null });
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 };
const write = (text: string, seed = 7) => layout(text, new Map([...new Set(text)].filter((c) => c > ' ').map((c) => [c, [glyph(c)]])), { ...S, seed }).pages;

describe('written-out answers', () => {
  it('underlines only the first bold part of each paragraph when an essay is full of them', () => {
    const p = 'Das **Gedicht** von **Eichendorff** gehört zur **Romantik** und handelt vor allem von der **Sehnsucht** nach der Ferne.';
    expect(clean(`${p}\n\n${p}`, has).split(EMPH[0]).length - 1).toBe(2);
    expect(clean(p, has).split(EMPH[0]).length - 1).toBe(4); // one paragraph alone (a gap text) keeps them
  });
  it('puts text that goes on under a list item below the item, formulas stay', () => {
    expect(clean('- **Merkmale:**\n  Karl ist groß.\n- b', has)).toContain(`\n${INDENT}Karl ist groß.`);
    expect(clean('1. Rechnung\n   x = 3', has)).not.toContain(INDENT);
  });
  it('writes deeper headings smaller and right above their text', () => {
    const t = clean('# Titel\n\n## Teil\n\nText steht hier.', has);
    expect(t).toBe(`${HEAD}${EMPH[0]}Titel${EMPH[1]}\n\n${HEAD}${HEAD}${EMPH[0]}Teil${EMPH[1]}\nText steht hier.`);
    expect(clean('## Teil\n\nText steht hier.', has)).toContain('\n\nText');
  });
  it('turns the quotes of German books round', () => expect(clean('Er sagt »ja« und « oui ».', has)).toBe('Er sagt „ja“ und « oui ».'));
  it('knows what stays together at the end of a line', () => {
    for (const [a, b] of [['z.', 'B.'], ['(V.', '5'], ['Art.', '67'], ['ca.', '10'], ['5', '%'], ['14.', 'Juli'], ['langue', '?'], ['«', 'Oui']]) expect(glued(a, b), `${a} ${b}`).toBe(true);
    for (const [a, b] of [['Zeit.', 'Das'], ['im', 'Jahr'], ['es.', '5']]) expect(glued(a, b), `${a} ${b}`).toBe(false);
    for (let seed = 1; seed < 30; seed++) for (const l of write('Das sind alles Reime z. B. hier '.repeat(8).trim(), seed).flatMap((p) => p.lines)) expect(l.text).not.toMatch(/ z\.$/);
  });
  it('leaves no single line of a paragraph alone at the top or bottom of a page', () => {
    const para = 'ein Satz mit vielen Wörtern darin und noch mehr davon '.repeat(4).trim();
    for (let n = 15; n < 26; n++) {
      const pages = write(['x', ...Array<string>(n).fill('x'), '', para].join('\n'));
      const rows = pages.map((p) => p.lines.filter((l) => l.text !== 'x').length).filter(Boolean);
      expect(Math.min(...rows), `${n}: ${rows}`).toBeGreaterThan(1);
    }
  });
  it('keeps the cells of a table row on one line when the first one is bold', () => {
    const [p] = write(clean('| a | b | c |\n|---|---|---|\n| **one** | two | six |', has));
    const y = (k: string) => p.glyphs.find((q) => q.g.key === k)!.m[5];
    expect(Math.abs(y('n') - y('w'))).toBeLessThan(3);
    expect(Math.abs(y('n') - y('s'))).toBeLessThan(3);
  });
});

describe('foreign()', () => {
  // a ring for e, a stem with a dot for i, two dots one above the other for ?
  const box = (key: string, ink: (x: number, y: number) => boolean): Variant => ({ ...glyph(key), alpha: Uint8Array.from({ length: 7200 }, (_, i) => (ink(i % 60, Math.floor(i / 60)) ? 255 : 0)) });
  const own = [box('e', (x, y) => Math.abs(Math.hypot(x - 30, y - 75) - 20) < 3), box('i', (x, y) => Math.abs(x - 30) < 3 && (y > 60 || (y > 30 && y < 37)) && y < 100), box('?', (x, y) => Math.abs(x - 30) < 3 && y > 20 && y < 100), box('"', (x, y) => Math.abs(x - 30) < 3 && y > 20 && y < 40)];
  it('makes accents, ¿ and „ from the hand’s own ink, and nothing the hand already has', () => {
    const made = foreign(own, own), keys = new Set(made.map((v) => v.key));
    for (const k of 'éèêëíîï¿„«»') expect(keys.has(k), k).toBe(true);
    expect(keys.has('á')).toBe(false); // no a to put it on
    for (const v of made) expect(v.alpha.length).toBe(v.w * v.h);
    const low = made.find((v) => v.key === '„')!;
    expect(low.baseline).toBeLessThan(41); // on the line, not up in the air
    expect(foreign([...own, { ...own[0], key: 'é' }], own).some((v) => v.key === 'é')).toBe(false);
  });
});
