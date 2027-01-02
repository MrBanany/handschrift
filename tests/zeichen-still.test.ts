import { describe, expect, it } from 'vitest';
import { SYMBOLS, symbolVariants } from '../src/glyphstore/symbols';
import type { GlyphMeta, Variant } from '../src/glyphstore/types';
import { SUB, SUB_LETTERS, SUP, SUP_LETTERS, clean } from '../src/renderer/clean';
import { layout, type Settings } from '../src/renderer/layout';
import { FAECHER } from './ki-faecher';

// No sign goes missing in silence: it is written, replaced by something that says the same, or reported as missing (red in the page).
const own = new Set([...'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.,:;!?\'"-–()/+*=%&@•€']);
const drawn = new Set([...own, ...Object.keys(SYMBOLS), ...SUP, ...SUB, '⁺', '⁻', ...Object.values(SUP_LETTERS), ...Object.values(SUB_LETTERS)]);
const has = (c: string) => drawn.has(c);
const glyph = (key: string): GlyphMeta => ({
  src: `${key}-0`, key, w: 60, h: 120, baseline: 100, strokeW: 5,
  entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 58, y: 95, dx: 0.8, dy: -0.6, w: 5 },
});
const lib = new Map([...drawn].map((c) => [c, [glyph(c)]]));
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 };
/** What stands on the page for a text: the signs written and those reported. */
const page = (text: string) => { const r = layout(clean(text, has), lib, S); return { written: r.pages.flatMap((p) => p.glyphs.map((g) => g.g.key)).join(''), strokes: r.pages.reduce((n, p) => n + p.connectors.length, 0), missing: [...r.missing] }; };
const bare = page('Das hier');

// Markdown, TeX and invisible characters are marks, no signs; what looks like an emoji of its own is decoration.
const MARKUP = new Set('*_`$\\~|#<>{}[]^');
const BLOCKS: [string, number, number][] = [['Latein', 0x21, 0x17f], ['Griechisch', 0x391, 0x3f5], ['Zeichensetzung', 0x2010, 0x205e], ['hoch und tief', 0x2070, 0x209c], ['Währung', 0x20a0, 0x20bf],
  ['Buchstabenähnliche', 0x2100, 0x214e], ['Brüche, römische Zahlen', 0x2150, 0x2188], ['Pfeile', 0x2190, 0x21ff], ['Mathematik', 0x2200, 0x22ff], ['Technik', 0x2300, 0x232a], ['Formen', 0x25a0, 0x25ff], ['Symbole', 0x2600, 0x266f], ['Lautschrift', 0x250, 0x2ae]];

describe('kein Zeichen verschwindet still', () => {
  for (const [name, from, to] of BLOCKS) it(name, () => {
    const gone: string[] = [];
    for (let i = from; i <= to; i++) {
      const c = String.fromCodePoint(i);
      if (MARKUP.has(c) || !/^[\p{L}\p{N}\p{P}\p{S}]$/u.test(c)) continue;
      if (/\p{Emoji_Presentation}/u.test(c)) continue;
      const p = page(`Das ${c} hier`);
      if (p.written === bare.written && p.strokes === bare.strokes && !p.missing.length) gone.push(c);
    }
    expect(gone.join(' ')).toBe('');
  });
  it('die Zeichen der 30 Antworten sind alle geschrieben oder gemeldet', () => {
    const signs = new Set(Object.values(FAECHER).flatMap((t) => [...t]).filter((c) => /[^\p{L}\p{N}\s]/u.test(c) && !MARKUP.has(c) && !/[\p{Emoji_Presentation}\p{M}\u{fe0f}\u{1f570}]/u.test(c)));
    expect([...signs].filter((c) => { const p = page(`Das ${c} hier`); return p.written === bare.written && p.strokes === bare.strokes && !p.missing.length; })).toEqual([]);
  });
});

describe('Zeichen aus Bio, Musik, Latein, Beweis', () => {
  const c = (t: string) => clean(t, has);
  it('bleiben stehen', () => {
    expect(c('♀ und ♂️, 1 ♯, 2 ♭, 3 ♩, 6 ♪, – ᴗ ᴗ, ↯')).toBe('♀ und ♂, 1 ♯, 2 ♭, 3 ♩, 6 ♪, – ᴗ ᴗ, ↯');
    expect(c('| ♀ \\ ♂ | R |\n|---|---|\n| r | Rr |')).toMatch(/^♀ \/ ♂ /);
    expect(c('Also 2 | p und 2 | q ⚡')).toMatch(/↯$/);
  });
  it('ein Emoji mit Geschlecht bleibt Schmuck', () => expect(c('Super 🙋‍♀️')).toBe('Super'));
  it('∘ zwischen Vektoren und Funktionen, ° hinter einer Zahl', () => {
    expect(c('$f \\circ g$, $90^\\circ$, $35^{\\circ}$, 90∘ und $\\alpha = 40\\circ$')).toBe('f ∘ g, 90°, 35°, 90° und α = 40°');
  });
  it('Dollar als Preis', () => expect(c('1 US-$ = 0,92 €, $80 und 64 $, aber $x = 3$')).toBe('1 US-$ = 0,92 €, $80 und 64 $, aber x = 3'));
  it('gezeichnet in der Strichdicke der Schrift', () => {
    const v = symbolVariants([{ ...glyph('a'), alpha: new Uint8Array(60 * 120) } as Variant]);
    for (const k of '♀♂↯♯♭♮♩♪♫ᴗ$∘') expect(v.find((x) => x.key === k)?.strokeW, k).toBe(5);
  });
});
