import { describe, expect, it } from 'vitest';
import { clean } from '../src/renderer/clean';
import { parseChart, parseDreisatz } from '../src/renderer/dreisatz';
import { RECHNEN, SP } from '../src/renderer/markers';
import { planRechnen, rechnenAsLines } from '../src/renderer/rechnen';

const O = { width: 180, xh: 3, lineH: 10, maxRows: 24, measure: (t: string, s: number) => [...t].length * 2.2 * s, digit: [-3.9, 0] as [number, number], stacked: [-5, 3] as [number, number] };
const cleaned = (src: string) => clean(src, () => true);
const tokens = (src: string) => cleaned(src).split('\n').filter((l) => l.startsWith(RECHNEN[0]));
const ops = (src: string) => { const t = parseDreisatz(src); return t && [t.left, t.right].map((o) => o.map((x) => x.replaceAll(SP, ''))); };

describe('rule of three', () => {
  it('works out the steps on both sides', () => {
    expect(ops('Äpfel in kg | Preis in €; 3 | 6; 1 | 2; 5 | 10')).toEqual([[':3', '·5'], [':3', '·5']]);
    expect(ops('Arbeiter | Stunden; 4 | 6; 1 | 24; 3 | 8')).toEqual([[':4', '·3'], ['·4', ':3']]);
    expect(ops('3 kg | 5 €; 1 kg | 1,67 €; 4 kg | 6,67 €')).toEqual([[':3', '·4'], [':3', '·4']]); // rounded prices
    expect(ops('4 | 6; 3 | ?')![1]).toEqual(['']); // not known, so not claimed
  });
  it('draws table, arrows and labels inside the page, or writes plain lines', () => {
    const [t] = tokens('[[dreisatz: Äpfel in kg | Preis in €; 3 | 6; 1 | 2; 5 | 10]]'), p = planRechnen(t, O)!;
    expect(p.curves).toHaveLength(4);
    expect(p.labels.every((l) => l.x >= 0 && l.x <= O.width && !l.text.includes(SP))).toBe(true);
    expect(planRechnen(t, { ...O, width: 30 })).toBeNull();
    expect(rechnenAsLines(t)).toEqual(['Äpfel in kg → Preis in €', '3 → 6', '1 → 2', '5 → 10']);
  });
  it('takes the table of an AI answer, but only a rule of three', () => {
    const table = '| kg | € |\n|---|---|\n| 3 | $6$ |\n| **1** | 2 |\n| 5 | 10 |\n';
    expect(tokens(`Wir nutzen den Dreisatz:\n\n${table}\nFertig.`)).toHaveLength(1);
    expect(tokens(`Preise:\n\n${table}`)).toHaveLength(0);
    expect(tokens(`Dreisatz\n\n${table.replace('| 5 | 10 |', '| 5 | 11 |')}`)).toHaveLength(0);
  });
});

describe('charts', () => {
  it('reads names, numbers and units', () => {
    expect(parseChart('säulen Apfel 5, Birne 3')!.parts.map((p) => [p.name, p.value])).toEqual([['Apfel', 5], ['Birne', 3]]);
    expect(parseChart('kreis Bus 50%, Rad 30%, zu Fuß 20 %')!.parts.map((p) => p.name)).toEqual(['Bus', 'Rad', 'zu Fuß']);
    expect(parseChart('säulen Mo 2,5, Di 3,75')!.parts.map((p) => p.value)).toEqual([2.5, 3.75]);
    for (const bad of ['säulen', 'säulen Apfel', 'kreis A 80%, B 70%', 'torte A 1, B 2', 'säulen A 0, B 0']) expect(parseChart(bad)).toBeNull();
  });
  it('draws every kind inside the page', () => {
    for (const k of ['säulen', 'balken', 'kreis']) {
      const p = planRechnen(tokens(`[[diagramm: ${k} Apfel 5, Birne 3, Kirsche 80]]`)[0], O)!;
      for (const [x0, , x1] of p.strokes) { expect(Math.min(x0, x1)).toBeGreaterThanOrEqual(0); expect(Math.max(x0, x1)).toBeLessThanOrEqual(O.width); }
      expect(p.labels.some((l) => l.text === 'Kirsche' || l.text === 'Kirsche:')).toBe(true);
    }
  });
  it('never leaves raw code', () => {
    for (const bad of ['[[diagramm: torte x]]', '[[dreisatz: abc]]', '[[dreisatz: 3 | 6]]']) expect(cleaned(bad)).not.toMatch(/\[\[|dreisatz:|diagramm:/);
  });
});

describe('calculations an AI wrote out itself', () => {
  const spec = (src: string) => tokens(src).map((t) => t.slice(2, -1).replaceAll(SP, ' '));
  it('draws them on paper', () => {
    expect(spec('So:\n\n```\n  4378\n+ 2956\n------\n  7334\n```\n\nFertig')).toEqual(['4378 + 2956']);
    expect(spec('$$\n\\begin{array}{r}\n8004 \\\\\n-\\,3769 \\\\\n\\hline\n4235\n\\end{array}\n$$')).toEqual(['8004 - 3769']);
    expect(spec('\\[\\begin{array}{r}347 \\cdot 26 \\\\ \\hline 6940 \\\\ +\\;2082 \\\\ \\hline 9022\\end{array}\\]')).toEqual(['347 * 26']);
    expect(spec('4536 : 12 = 378\n-36\n---\n  93\n -84\n ---\n   96\n  -96\n  ---\n    0\n\nAlso')).toEqual(['4536 : 12']);
    expect(spec('```\n84 | 2\n42 | 2\n21 | 3\n 7 | 7\n 1 |\n```')).toEqual(['Primfaktoren 84']);
  });
  it('keeps what does not add up as text, the plus too', () => {
    const t = cleaned('12\n+ 30\n---\n50');
    expect(t).not.toContain(RECHNEN[0]);
    expect(t).toContain('+30');
    expect(tokens('- 5 Äpfel\n- 3 Birnen\n\n2024\n- 36')).toHaveLength(0);
  });
  it('small signs', () => {
    expect(cleaned('$|-5| = 5$, $P(-3|-4)$')).toBe('|-5| = 5, P(-3|-4)');
    expect(cleaned('$x = 5 |\\cdot 5$')).toContain('| · 5');
    expect(cleaned('$\\frac{3}{5} : \\frac{9}{10}$')).toMatch(/\u0013 : \u0011/);
  });
});
