import { expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { layout, type Settings } from '../src/renderer/layout';

const has = (ch: string) => /[a-zäöüß0-9 .,:;!?()+=-]/i.test(ch);
const glyph = (key: string): GlyphMeta => ({ src: key, key, w: 60, h: 120, baseline: 100, strokeW: 5, entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 58, y: 95, dx: 0.8, dy: -0.6, w: 5 } });
const lib = new Map([...'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,:;!?()+=-'].map((c) => [c, [glyph(c)]]));
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 };

it.each<[string, string]>([
  ['60.000 Zeichen', 'Die Lösung ist x = 4, weil 2x + 3 = 11 gilt.\n'.repeat(1300)],
  ['60.000 Zeichen ohne Leerzeichen', 'a'.repeat(60_000)],
  ['nur Emojis', '😀👨‍👩‍👧🇩🇪👍🏽'.repeat(50)],
  ['Arabisch', 'مرحبا بالعالم، هذا اختبار.\n'.repeat(20)],
  ['Chinesisch', '你好，世界。这是一个测试。'.repeat(40)],
  ['Nullzeichen und Steuerzeichen', 'a\u0000b\u0001c\u0007d\u000ee\u000ff\u001bg\u2028h\ufeff'],
  ['halbes Emoji', 'Hallo \ud83d Welt \ude00'],
  ['nur Leerzeichen', ' \n\t\u00a0\n'],
  ['leer', ''],
])('%s: bringt das Schreiben nicht zum Absturz und bleibt auf dem Blatt', (_, text) => {
  const { pages } = layout(clean(text, has), lib, S);
  expect(pages.length).toBeGreaterThan(0);
  for (const p of pages) for (const { m } of p.glyphs) expect(m.every(Number.isFinite) && m[4] > -5 && m[4] < S.pageW && m[5] > -20 && m[5] < S.pageH + 5).toBe(true);
}, 20_000);
it('normaler Text neben fremden Zeichen wird weiter geschrieben', () => {
  const { pages } = layout(clean('Hallo 你好 Welt \u0000 😀 Ende', has), lib, S);
  const got = pages[0].glyphs.map(({ g }) => g.key).join('');
  for (const w of ['Hallo', 'Welt', 'Ende']) expect(got).toContain(w);
});
