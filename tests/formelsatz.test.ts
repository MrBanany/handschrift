// Hochzahlen und der Faktor hinter einer Reaktionsgleichung.
import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { inkX, inkY, layout, type Settings } from '../src/renderer/layout';

const has = () => true;
/** About as tall as the real sign: an x-height is 40 px here, a digit 1.4 of them. */
const glyph = (key: string): GlyphMeta => {
  const small = [..."⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉"].includes(key), h = small ? 30 : /[acemnorsuvwxz]/.test(key) ? 45 : /[=+\-·:]/.test(key) ? 25 : 62;
  return { src: `${key}-0`, key, w: small ? 20 : 34, h, baseline: /[=+\-·:]/.test(key) ? 35 : /[gpqy]/.test(key) ? 42 : h, strokeW: 5 } as GlyphMeta;
};
const A4: Settings = { xh: 2.6, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0.2, seed: 7 };
const run = (text: string, s: Partial<Settings> = {}) => {
  const out = clean(text, has), lib = new Map([...new Set([...out].filter((c) => !/[\s\u0001-\u001f\uF700-\uF7FF]/.test(c)))].map((c) => [c, [glyph(c), { ...glyph(c), src: `${c}-1` }]]));
  return layout(out, lib, { ...A4, ...s }).pages;
};

const at = (text: string, key: string) => run(text)[0].glyphs.find((g) => g.g.key === key)!;

describe('Formelsatz', () => {
  it('E⁰_Kathode: the 0 stands over the start of the index, not behind it', () => {
    const t = 'Eₖₐₜₕ⁰';
    expect(inkX(at(t, '⁰').g, at(t, '⁰').m)[0]).toBeLessThan(inkX(at(t, 'ₕ').g, at(t, 'ₕ').m)[0]);
  });
  it('the exponent of a digit stands higher than that of a small letter', () => {
    const foot = (t: string) => inkY(at(t, '²').g, at(t, '²').m)[1];
    expect(foot('3²')).toBeLessThan(foot('a²'));
  });
  it('"| · 2" behind a reaction stands apart', () => {
    const gap = (t: string) => inkX(at(t, '|').g, at(t, '|').m)[0] - inkX(at(t, 'u').g, at(t, 'u').m)[1];
    expect(gap('Cu | · 2')).toBeGreaterThan(gap('Cu | und') + 3);
  });
});

describe('Formelsatz: Zeichen dicht beieinander', () => {
  const gap = (t: string, a: string, b: string, s: Partial<Settings> = {}) => { const g = run(t, s)[0].glyphs, x = g.find((p) => p.g.key === a)!, y = g.find((p) => p.g.key === b)!; return inkX(y.g, y.m)[0] - inkX(x.g, x.m)[1]; };
  it('a bracket keeps off the exponent before it', () => {
    expect(gap('sin⁻¹(x)', '¹', '(')).toBeGreaterThan(gap('sin(x)', 'n', '(') + 0.3);
  });
  it('a roman number stands apart from the "|" before it', () => {
    for (const t of ['x = 3 | II', 'und | II']) expect(gap(t, '|', 'I'), t).toBeGreaterThan(gap(t.replace('II', 'ab'), '|', 'a') + 2);
  });
});

describe('Formelsatz: römische Gleichungsnummern', () => {
  // the bars are pen strokes of their own
  const strokes = (t: string) => run(t, { bridges: false })[0].connectors.length;
  it('bars in a system of equations, none in prose or for V', () => {
    for (const t of ['II: x = 3', 'x = 3 | II - I', 'I + II', 'III + IV']) expect(strokes(t), t).toBeGreaterThanOrEqual(2);
    for (const t of ['I have lived here', 'V = 3', 'Wilhelm II. und I', 'I = U | · R']) expect(strokes(t), t).toBe(0);
  });
});
