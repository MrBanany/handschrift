import 'fake-indexeddb/auto';
import { beforeAll, expect, it } from 'vitest';
import { importBackup, loadSet, saveMany } from '../src/glyphstore/db';
import type { GlyphMeta, Variant } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { layout } from '../src/renderer/layout';
import { fromClipboard } from '../src/renderer/paste';
import { cpu } from './cpu';

const store = new Map<string, string>();
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
});
const KEYS = [...'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.,:;!?\'"-()/+*=%&@•'];
const lib = new Map(KEYS.map((key): [string, GlyphMeta[]] => [key, [{ src: key, key, w: 60, h: 120, baseline: 100, strokeW: 5, entry: null, exit: null }]]));
const S = { xh: 5, lineH: 14, margin: 30, pageW: 148, pageH: 210, hasty: 0, seed: 1 };
const write = (t: string) => layout(clean(t, (c) => lib.has(c)), lib, S).pages.flatMap((p) => p.glyphs);

it('ein langes Wort in einer Unterliste wird getrennt und bleibt auf dem Blatt', () => {
  for (const t of ['- a\n    3. 793: Hinrichturn\n  - D', '- a\n  - b\n    - 1789 Verfassungsgebung'])
    expect(Math.max(...write(t).map(({ g, m }) => m[4] + m[0] * g.w))).toBeLessThan(S.pageW - S.margin + 6);
});
it('ein Pfeil in der Beschriftung eines Pfeils bringt das Blatt nicht zum Absturz', () => {
  expect(write('\\xrightarrow{->Donaudampfschifffahrtsgesellschaftskapitän}').length).toBeGreaterThan(40);
});
it('tausende gleiche Zeichen halten das Einfügen nicht auf, Formeln danach gehen nicht verloren', () => {
  for (const p of ['$', '{', '\\frac{']) { const t0 = cpu(); fromClipboard(p.repeat(Math.ceil(20_000 / p.length))); expect(cpu() - t0).toBeLessThan(6000); }
  expect(fromClipboard(`${'Das ist ein ganz normaler Satz. '.repeat(500)}\nx2=9x^2 = 9x2=9`)).toContain('$x^2 = 9$');
}, 120_000);

const glyph = (src: string): Variant => ({ src, key: 'a', w: 4, h: 3, baseline: 2, entry: null, exit: null, strokeW: 1.5, alpha: new Uint8Array(12) });
it('ein Muster wird in einem Zug erneuert: scheitert es, ist das alte mit den eigenen Buchstaben noch da', async () => {
  await saveMany('Muster', [glyph('alt'), glyph('pen:a:1')]);
  await expect(saveMany('Muster', [glyph('neu'), { ...glyph('x'), src: undefined as never }], ['alt'])).rejects.toThrow();
  expect((await loadSet('Muster')).map((v) => v.src).sort()).toEqual(['alt', 'pen:a:1']);
  await saveMany('Muster', [glyph('neu')], ['alt']);
  expect((await loadSet('Muster')).map((v) => v.src).sort()).toEqual(['neu', 'pen:a:1']);
});
it.each(['kein JSON', '{"format":"handschrift","sets":[null]}', 'null'])('falsche Datei als Sicherung (%s): eine Meldung, die man versteht', async (t) => {
  await expect(importBackup(new File([t], 'x.json'))).rejects.toThrow('Kein gültiges Handschrift-Backup.');
});
