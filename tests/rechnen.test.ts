import { describe, expect, it } from 'vitest';
import type { GlyphMeta } from '../src/glyphstore/types';
import { inkStrokes } from '../src/export/goodnotes';
import { clean } from '../src/renderer/clean';
import { inkX, inkY, layout, type Settings } from '../src/renderer/layout';
import { RECHNEN } from '../src/renderer/markers';
import { parseTree, planRechnen, rechnenAsLines, type RechnenPlan } from '../src/renderer/rechnen';

const O = { width: 180, xh: 3, lineH: 10, maxRows: 24, measure: (t: string, s: number) => [...t].length * 2.2 * s, digit: [-3.9, 0] as [number, number], stacked: [-5, 3] as [number, number] };
const token = (src: string) => clean(src, () => true).split('\n').find((l) => l.startsWith(RECHNEN[0]))!;
const plan = (src: string) => planRechnen(token(`[[schriftlich: ${src}]]`), O)!;
/** The boxes of the squared paper as rows of text, carries and all. */
const paper = (p: RechnenPlan) => {
  const rows: string[][] = [];
  for (const l of p.labels) { if (l.text === ',' || l.text === '...') continue; const r = Math.round(l.y / 5 + 0.11), c = Math.round(l.x / 5 - 1.5); (rows[r] ??= [])[c] = l.text; }
  return Array.from(rows, (r) => Array.from(r ?? [], (c) => c ?? ' ').join(''));
};
const result = (src: string) => plan(src).text.split(' = ')[1];

describe('written calculations', () => {
  it('adds and subtracts with carries, digits under each other', () => {
    expect(paper(plan('345 + 278'))).toEqual([' 345', '+278', ' 11', ' 623']);
    expect(paper(plan('503 - 78'))).toEqual([' 503', '- 78', ' 11', ' 425']);
    expect(paper(plan('99 + 1'))).toEqual(['  99', '+  1', ' 11', ' 100']);
    expect(result('1003 − 47,5')).toBe('955,5');
    expect(result('12.345 + 1,05 + 20')).toBe('12366,05');
    expect(result('12 - 30')).toBe('-18');
    expect(result('345 + 278 = 999')).toBe('623'); // the app does the sum itself
  });
  it('multiplies, each partial product under its digit', () => {
    expect(paper(plan('345 * 27'))).toEqual([' 345·27', '   690', '+  2415', '   1', '   9315']);
    expect(paper(plan('345 \\cdot 7'))).toEqual([' 345·7', '  2415']);
    expect(result('3,45 · 2,07')).toBe('7,1415');
    expect(result('0,5 x 0,3'.replace('x', '×'))).toBe('0,15');
    expect(result('12 * 0')).toBe('0');
  });
  it('divides with every step, a remainder, a comma or a period', () => {
    expect(paper(plan('9320 : 27'))).toEqual([' 9320:27=345 R 5', '-81', ' 122', '-108', '  140', ' -135', '    5']);
    expect(result('7 : 4')).toBe('1 R 3');
    expect(result('7 : 4 = 1,75')).toBe('1,75');
    expect(result('7,5 : 0,25')).toBe('30');
    expect(result('0,75 : 5')).toBe('0,15');
    expect(result('612 : 6')).toBe('102');
    expect(result('3 : 7')).toBe('0 R 3');
    expect(result('7,5 : 0,9')).toBe('8,3...');
    expect(result('1,0 : 7')).toBe('0,142857...');
  });
  it('is right for many random numbers', () => {
    let x = 7;
    const r = (m: number) => (x = (x * 48271) % 2147483647) % m;
    for (let i = 0; i < 300; i++) {
      const a = r(99999), b = 1 + r(999);
      expect(result(`${a} + ${b}`)).toBe(String(a + b));
      expect(result(`${a} - ${b}`)).toBe(String(a - b));
      expect(result(`${a} * ${b}`)).toBe(String(a * b));
      expect(result(`${a} : ${b}`)).toBe(`${Math.floor(a / b)}${a % b ? ` R ${a % b}` : ''}`);
      const rows = paper(plan(`${a} : ${b}`));
      expect(rows.at(-1)!.trim()).toBe(String(a % b));
    }
  });
  it('divides polynomials', () => {
    const t = (s: string) => plan(s).text.replaceAll('\u0010', ' ');
    expect(t('(x^3 - 6x^2 + 11x - 6) : (x - 1)')).toBe('(x³ - 6x² + 11x - 6) : (x - 1) = x² - 5x + 6');
    expect(t('(x^2 - 1) : (x + 1)')).toContain('= x - 1');
    expect(t('(2x^3 + 3) : (x - 1)')).toContain('= 2x² + 2x + 2 + ');
  });
});

describe('probability trees', () => {
  it('reads what an AI writes', () => {
    const want = [{ name: 'rot', prob: '3/5', kids: [{ name: 'rot', prob: '2/4', kids: [] }, { name: 'blau', prob: '2/4', kids: [] }] }, { name: 'blau', prob: '2/5', kids: [] }];
    for (const s of ['rot 3/5 (rot 2/4, blau 2/4); blau 2/5', 'rot: 3/5 (rot: 2/4; blau: 2/4), blau: 2/5', 'rot (3/5) (rot (2/4), blau (2/4)), blau (2/5)', '3/5 rot (2/4 rot, 2/4 blau); 2/5 blau', 'P(rot) = 3/5 {rot = 2/4, blau = 2/4}; blau = 2/5']) expect(parseTree(s), s).toEqual(want);
    expect(parseTree('A 0,5, B 0,5')!.map((n) => n.prob)).toEqual(['0,5', '0,5']);
    expect(parseTree('6 1/6; keine 6 5/6')!.map((n) => n.name)).toEqual(['6', 'keine 6']);
  });
  it('writes the product at the end of every path', () => {
    const ends = planRechnen(token('[[baum: rot 3/5 (rot $\\frac{2}{4}$, blau 2/4); blau 2/5 (rot 3/4, blau 1/4)]]'), O)!.labels.filter((l) => l.text.includes('='));
    expect(ends).toHaveLength(4);
    expect(ends[0].text.endsWith('=\u0010\u00113\u001210\u0013')).toBe(true);
    expect(planRechnen(token('[[baum: A 20% (B 50%, C 50%), D 80%]]'), O)!.labels.some((l) => l.text.endsWith('10%'))).toBe(true);
  });
  it('too much for the page: a list', () => {
    const t = token(`[[baum: ${Array.from({ length: 20 }, (_, i) => `n${i} 1/20`).join('; ')}]]`);
    expect(planRechnen(t, { ...O, maxRows: 10 })).toBeNull();
    expect(rechnenAsLines(t)).toHaveLength(20);
  });
});

const glyph = (key: string, i: number): GlyphMeta => ({ src: `${key}-${i}`, key, w: 40, h: 120, baseline: 100, strokeW: 5, entry: null, exit: null } as unknown as GlyphMeta);
const S: Settings = { xh: 2.4, lineH: 8, margin: 12, pageW: 210, pageH: 297, hasty: 0.6, seed: 1 };
const write = (src: string) => {
  const text = clean(src, () => true);
  return layout(text, new Map([...new Set(text.replace(/[\s\u0001-\u001f\uf700-\uf7ff]/g, '') + '0123456789·=-+:,R')].map((c) => [c, [glyph(c, 0), glyph(c, 1)]])), S);
};
describe('on the page', () => {
  it('stays on the paper, clear of the next line, and arrives in GoodNotes as strokes', () => {
    for (const src of ['[[baum: rot 3/5 (rot 2/4, blau 2/4); blau 2/5 (rot 3/4, blau 1/4)]]', '[[schriftlich: 9320 : 27]]', '[[schriftlich: (x^3 - 6x^2 + 11x - 6) : (x - 1)]]']) for (const before of [1, 20, 28]) {
      const { pages } = write('a\n'.repeat(before) + src + '\nz');
      for (const p of pages) for (const { g, m } of p.glyphs) { expect(inkX(g, m)[1]).toBeLessThan(S.pageW); expect(inkY(g, m)[1]).toBeLessThan(S.pageH - 2); }
      const p = pages.find((q) => q.connectors.length)!, z = p.glyphs.at(-1)!;
      if (z.g.key === 'z') expect(Math.max(...p.connectors.flatMap((c) => c.p.map((q) => q[1])))).toBeLessThan(inkY(z.g, z.m)[0] + 1);
      expect(inkStrokes({ ...p, glyphs: [], missing: [] }, () => { throw new Error('no glyphs'); })).toHaveLength(p.connectors.length);
    }
  });
  it('bad input never crashes and leaves no code behind', () => {
    for (const bad of ['schriftlich: 345 + abc', 'schriftlich: 5 : 0', 'schriftlich: ', 'schriftlich: + - *', 'schriftlich: 3 + 4 - 2', `schriftlich: ${'9'.repeat(35)} * ${'9'.repeat(35)}`, `schriftlich: ${'9'.repeat(200)} + 1`, 'schriftlich: (x^2+) : (x)', 'schriftlich: x : 0', 'schriftlich: (x^2 - 1) : (x - 1', 'baum: ', 'baum: ((((', 'baum: rot 3/5 (rot', 'baum: 1/2', 'baum: a 1/0 (b 1/2, c 1/2), d', `baum: ${'a 1/2 ('.repeat(9)}b 1/2, c 1/2${')'.repeat(9)}`]) {
      const text = write(`[[${bad}]]`).pages.flatMap((p) => p.lines.map((l) => l.text)).join('\n');
      expect(text, bad).not.toMatch(/\[\[|\]\]|schriftlich|baum:/);
    }
  });
  it('a table keeps its empty corner cell (Vierfeldertafel)', () => {
    const rows = clean('|  | B | nicht B |\n|---|---|---|\n| A | 1 | 2 |', () => true).split('\n');
    expect(rows[0].split('\uF707')).toHaveLength(3);
    expect(rows[1].split('\uF707')).toHaveLength(3);
  });
});
