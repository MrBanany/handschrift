import { describe, expect, it } from 'vitest';
import { clean } from '../src/renderer/clean';
import { layout } from '../src/renderer/layout';
import { drawGraph, parseGraph } from '../src/renderer/uebergang';

const o = { width: 180, xh: 2.5, lineH: 9, maxRows: 30, measure: (t: string, s: number) => t.length * 2 * s, digit: [-4, 0] as [number, number], stacked: [-6, 2] as [number, number] };

describe('Übergangsgraph', () => {
  it('liest Kanten mit Komma-Zahlen, Brüchen und Pfeilen', () => {
    expect(parseGraph('A>A 0,7; A->B 0,3, B → A: 2/5; B>B 60%')?.edges.map((e) => e.p)).toEqual(['0,7', '0,3', '2/5', '60%']);
    for (const bad of ['A>B', 'A>A 1', 'A>B 0,5; A>B 0,5']) expect(parseGraph(bad)).toBeNull();
  });
  it('bleibt im Rand', () => {
    for (const names of ['AB', 'ABC', 'ABCD', 'ABCDE']) {
      const p = drawGraph([...names].flatMap((a) => [...names].map((b) => `${a}>${b} 0,2`)).join('; '))!.plan(o)!;
      const xs = [...p.labels.map((l) => l.x), ...p.curves!.flatMap((c) => c.p.map((q) => q[0]))];
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...xs)).toBeLessThanOrEqual(o.width);
    }
  });
});

it('meldet nur Zeichen als fehlend, die auf dem Blatt stehen', () => {
  const { missing } = layout(clean('[[übergang: A>B 1/4; B>A 0,7]]', () => true), new Map(), { xh: 2.4, lineH: 8, margin: 12, pageW: 210, pageH: 297, hasty: 0.6, seed: 1 });
  expect([...missing].filter((c) => !/[AB0-9,]/.test(c))).toEqual([]);
});
