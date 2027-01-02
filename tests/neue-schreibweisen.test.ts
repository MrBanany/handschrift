import { expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { layout, type Settings } from '../src/renderer/layout';
import { cpu } from './cpu';

// [[figur: …]], [[baum: …]], [[schriftlich: …]], [[plot: …]] with absurd values: never a crash, a hang, a stroke beside the page or a lost word of the text around it.
const has = (ch: string) => /[\p{L}\p{N} .,:;!?'"\-()/+*=%&@•]/u.test(ch);
const glyph = (key: string): GlyphMeta => ({
  src: `${key}-0`, key, w: 60, h: 120, baseline: 100, strokeW: 5,
  entry: { x: 2, y: 98, dx: 0.7, dy: -0.7, w: 5 }, exit: { x: 58, y: 95, dx: 0.8, dy: -0.6, w: 5 },
});
const lib = new Map([...'abcdefghijklmnopqrstuvwxyzäöüßABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.,:;!?\'"-()/+*=%&@•'].map((c) => [c, [glyph(c)]]));
const S: Settings = { xh: 3, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7 };

const VALUES = ['1e99', '1e-99', '1e400', '-5', '0', '00', '9'.repeat(40), '9'.repeat(400), '0,' + '0'.repeat(60) + '1', 'NaN', 'Infinity', '?', 'x', '', '5 km', '3/0', '=', '[', ']]', '__proto__', 'constructor', '5 5 5', '1'.repeat(900)];
const FIG = ['kreis r=#', 'kreis d=#', 'quadrat a=#', 'rechteck a=# b=4', 'rechteck a=5 b=#', 'dreieck a=# b=4 c=3', 'dreieck a=5 b=4 alpha=#', 'trapez a=# c=3 h=2', 'raute a=# alpha=#', 'parallelogramm a=6 b=# h=3', 'quader a=# b=3 c=4', 'zylinder r=# h=4', 'kegel r=3 s=#', 'pyramide a=3 h=#', 'kugel r=#', 'strahlensatz ZA=# AA\'=2 AB=4', 'zahlenstrahl -3..#', 'zahlenstrahl #..5 A=2', 'zahlenstrahl 0..1 x>=#', 'constructor a=#', 'kreis constructor=#', '#'].map((f) => `[[figur: ${f}]]`);
const CALC = ['# + 1', '1 - #', '# * #', '# : 7', '1 : #', '# : 3 = 0,1', '(x^# - 1) : (x - 1)', '(x^8 - #) : (x - 1)', '(#x^2 - 1) : (x)', '#'].map((f) => `[[schriftlich: ${f}]]`);
const PLOT = ['x^2, -3..#', 'x^2, #..3', '#*x, -3..3', 'x^#', '1/(x-#), -3..3', '(#|2)', 'x^2, y=-#..#', 'flaeche x^2 0..#', 'asymptote x=#', '#'].map((f) => `[[plot: ${f}]]`);
const TREE = ['rot # (rot #, blau #); blau #', '# 1/2, # 1/2', `${'('.repeat(3000)}#`, 'a (b (c (d (e (f #)))))', Array.from({ length: 200 }, (_, i) => `ast${i} 1/200`).join(', '), 'a 1/2 ('.repeat(500)].map((f) => `[[baum: ${f}]]`);

it('riesige, leere und unsinnige Werte: kein Absturz, kein Hängen, nichts neben dem Blatt, der Text bleibt', () => {
  const bad = new Map<string, string>();
  for (const f of [...FIG, ...CALC, ...PLOT, ...TREE]) for (const v of f.includes('#') ? VALUES : ['']) { // without a # it is the same block every time
    const block = f.replaceAll('#', v), why = (w: string) => { const k = `${w} ${f.slice(0, 50)}`; if (!bad.has(k)) bad.set(k, v.slice(0, 30)); }, t0 = cpu();
    try {
      const { pages } = layout(clean(`Vorher steht das.\n\n${block}\n\nNachher quillt Tinte.`, has), lib, S);
      const text = pages.flatMap((p) => p.glyphs.map((g) => g.g.key)).join('');
      if (!text.startsWith('Vorherstehtdas')) why('Anfang fehlt');
      if (!text.includes('NachherquilltTinte')) why('Ende fehlt');
      if (pages.length > 4 + block.length / 500) why(`${pages.length} Seiten`);
      for (const p of pages) {
        if (p.glyphs.some((g) => !g.m.every(Number.isFinite) || g.m[4] < -2 || g.m[4] > S.pageW + 1)) why('Zeichen neben dem Blatt');
        if (!p.connectors.every((c) => c.p.every(([x, y]) => x > -2 && x < S.pageW + 2 && y > -2 && y < S.pageH + 2))) why('Strich neben dem Blatt');
      }
    } catch (e) { why(String((e as Error).stack).split('\n').slice(0, 2).join(' ')); }
    if (cpu() - t0 > 1500) why('langsam');
  }
  expect([...bad]).toEqual([]);
}, 300_000);

it('Wörter wie „constructor“ sind Text, kein Treffer in den Tabellen', () => {
  for (const t of ['[[constructor]]', '\\constructor', '\\valueOf{x}', '$\\toString$', '\\si{\\constructor}', '\\SI{3}{\\kilo\\valueOf}', 'Der constructor und hasOwnProperty', '[[figur: constructor]]', '[[figur: kreis r=3 constructor=x]]']) {
    const out = clean(`A ${t} B`, has);
    expect(out).not.toMatch(/native code|function |\[object/);
    expect(layout(out, lib, S).pages.length).toBe(1);
  }
});
