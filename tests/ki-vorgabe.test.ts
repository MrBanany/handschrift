import { describe, expect, it } from 'vitest';
import { AI_PROMPT } from '../src/prompt';
import { clean as cleanFor } from '../src/renderer/clean';
import { inkX, inkY, layout } from '../src/renderer/layout';
import type { GlyphMeta } from '../src/glyphstore/types';
import { decodePlot } from '../src/renderer/plot';
import { parseStep } from '../src/renderer/steps';

const clean = (t: string) => cleanFor(t, () => true);

describe('KI-Vorgabe', () => {
  it('bleibt kurz und passt zur App', () => {
    expect(AI_PROMPT.length).toBeLessThan(4500);
    const examples = AI_PROMPT.match(/\[\[[^\]]+\]\]/g)!;
    expect(examples.length).toBeGreaterThan(6);
    for (const e of examples) expect(clean(e), e).not.toContain('[['); // every drawing it shows is one the app takes
    const plots = examples.filter((e) => e.startsWith('[[plot'));
    for (const p of plots) expect(decodePlot(clean(p)), p).not.toBeNull();
  });
  it('Zeilen aus der Vorgabe werden sauber', () => {
    const math = AI_PROMPT.match(/^\$.+\$$/gm)!;
    expect(math.length).toBeGreaterThan(5);
    for (const m of math) expect(clean(m), m).not.toMatch(/[\\$]/);
  });
});

it('zwei Umformungen hinter einer Zeile stehen in der Spalte', () => {
  const p = parseStep('v = 2 | :m | ·2')!;
  expect(p.tokens[p.op]).toBe('|');
  expect(parseStep('y = | x | + 3')!.op).toBe(7); // a modulus is none
});

it('aligned zwischen einzelnen $ lässt kein $ übrig', () => {
  expect(clean('$\\begin{aligned} A &= 2 \\cdot 3 \\\\ &= 6 \\end{aligned}$')).toBe('A = 2 · 3\n= 6');
});

it('ein Winkel im unterstrichenen Ergebnis behält seine Striche', () => {
  expect(clean('$\\underline{\\underline{\\alpha = 36^\\circ}}$')).toBe(clean('$\\underline{\\underline{\\alpha = 36°}}$'));
});

const page = (text: string) => {
  const out = clean(text), lib = new Map([...new Set(out.replace(/[\s\u0001-\u001f\uF700-\uF7FF]/g, ''))].map((k) => [k, [{ src: k, key: k, w: 34, h: 60, baseline: 60, strokeW: 5 } as GlyphMeta]]));
  return layout(out, lib, { xh: 2.6, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.2, seed: 7 }).pages[0];
};
it('die Ergebnisstriche liegen unter dem Nenner', () => {
  const p = page('$\\underline{\\underline{x = \\frac{3}{7}}}$'), den = p.glyphs.find((g) => g.g.key === '7')!;
  const long = p.connectors.filter((c) => c.p[3][0] - c.p[0][0] > 7);
  expect(long).toHaveLength(2);
  for (const c of long) expect(Math.min(c.p[0][1], c.p[3][1])).toBeGreaterThan(inkY(den.g, den.m)[1]);
});
it('1a) und 1b) stehen nebeneinander auf gleicher Höhe', () => {
  const p = page('1a)\n$x = 3$\n$\\underline{\\underline{x = 4}}$\n\n1b)\n$y = 5$'), at = (k: string) => p.glyphs.find((g) => g.g.key === k)!;
  expect(Math.abs(at('a').m[5] - at('b').m[5])).toBeLessThan(2);
  expect(inkX(at('b').g, at('b').m)[0]).toBeGreaterThan(80);
});
