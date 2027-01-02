import { describe, expect, it } from 'vitest';
import { SYMBOLS } from '../src/glyphstore/symbols';
import type { GlyphMeta } from '../src/glyphstore/types';
import { SUB, SUB_LETTERS, SUP, SUP_LETTERS, clean } from '../src/renderer/clean';
import { flat } from '../src/renderer/latex';
import { layout, type Settings } from '../src/renderer/layout';
import { FAECHER } from './ki-faecher';

const extra = new Set([...SUP, ...SUB, '⁺', '⁻', ...Object.values(SUP_LETTERS), ...Object.values(SUB_LETTERS), ...Object.keys(SYMBOLS), '⇌', '–', '€', '£', '$', '¿', '¡']);
const has = (ch: string) => extra.has(ch) || /[\p{L}\p{N} .,:;!?'"\-()/+*=%&@•]/u.test(ch);
const c = (t: string) => clean(t, has), words = (t: string) => flat(c(t)).replace(/\u0010/g, ' ');
const glyph = (key: string): GlyphMeta => ({
  src: `${key}-0`, key, w: 60, h: 120, baseline: 100, strokeW: 5,
  entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 58, y: 95, dx: 0.8, dy: -0.6, w: 5 },
});
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 };
// signs without a stroke of their own: none any more
const OPEN = new Set<string>();

/** All digits of a text, raised and lowered ones too, sorted: the order may change (²³⁵₉₂U), none may be lost. */
const digits = (t: string) => [...t.normalize('NFKC')].filter((x) => /\d/.test(x)).sort().join('');
/** Words of four letters and more outside of LaTeX commands. */
const long = (t: string) => t.replace(/\\ce|\\begin\{[^}]*\}(?:\{[^}]*\})?|\\end\{[^}]*\}|\\[A-Za-z]+/g, ' ').match(/\p{L}{4,}/gu) ?? [];

describe('30 ganze Antworten aus allen Fächern', () => {
  for (const [name, answer] of Object.entries(FAECHER)) it(`${name}: kein Formel-Code, nichts verloren, nichts über den Rand`, () => {
    const out = c(answer), line = words(answer);
    expect(out).not.toMatch(/\\|\$\$|\*\*|```|(?:frac|sqrt|text|quad|cdot|begin|boxed|mathrel|mathrm|overset)(?![a-zäöü])/);
    if (!name.startsWith('informatik')) expect(out.replace(/\{[^{}\n_^]*\}/g, '')).not.toMatch(/[{}]/);
    expect([...new Set([...flat(out)].filter((ch) => ch > ' ' && !/[\u0001-\u001f\uf700-\uf7ff[\]{}]/.test(ch) && !has(ch) && !OPEN.has(ch)))]).toEqual([]);
    const source = answer.replace(/^```(?:sql|java)$/gm, '');
    expect(digits(line)).toBe(digits(source));
    expect(long(source).filter((w) => !line.includes(w))).toEqual([]);
    const lib = new Map([...new Set(out.replace(/\s/g, ''))].map((ch) => [ch, [glyph(ch), { ...glyph(ch), src: `${ch}-1` }]]));
    const text = out.replace(/\u000e[^\u000f]*\u000f/g, ' '); // a structure needs smiles-drawer, see structure.test.ts
    for (const p of layout(text, lib, S).pages) for (const g of p.glyphs) expect(g.m[4] + g.m[0] * g.g.w).toBeLessThan(S.pageW - S.margin / 2);
  });
});

describe('Was dabei falsch war', () => {
  it('\\mathrel{\\widehat{=}}', () => expect(words('$4\\,\\text{cm} \\mathrel{\\widehat{=}} 1\\,\\text{km}$')).toBe('4 cm entspricht 1 km'));
  it('Dollar in einer Formel', () => expect(c('$\\$80 - 20\\,\\% = \\$64$, 5 \\$ und 6 \\$')).toBe('$80 - 20 % = $64, 5 $ und 6 $'));
  it('Gauß: der Schritt steht neben seiner Zeile', () => expect(words(String.raw`$$\left(\begin{array}{cc|c} 1 & 2 & 3 \\ 0 & 1 & 9 \end{array}\right) \begin{matrix} \\ \text{II} - \text{I} \end{matrix}$$`)).toBe('(1 2 | 3; 0 1 | 9 II - I)'));
  it('Klimatabelle mit zwölf Monaten steht untereinander, eine Zeile je Monat', () => expect(c(FAECHER.erdkunde8_klima)).toMatch(/Monat \S T in °C \S N in mm \S\nJ \S 26 \S 264 \S\n/));
  it('Strukturformel aus Strichen wird gezeichnet', () => expect(c(FAECHER.chemie11_strukturformeln)).toContain('\u000eCCO\u0010voll\u000f'));
  it('Umlaute aus einer PDF, Versmaß', () => {
    expect(c('U\u0308ber Ho\u0308he')).toBe('Über Höhe');
    expect(c('x x\u0301 | x x\u0301')).toBe('x X | x X');
  });
});
