import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { proof, stages } from '../src/import/auto';
import { quickBoxes } from '../src/template/layout';

it('nach jeder Etappe gibt es einen Satz, der nur aus selbst geschriebenen Zeichen besteht, jedes Mal einen neuen', () => {
  const have = new Set<string>(), seen = new Set<string>();
  expect(proof((k) => have.has(k))).toBeUndefined();
  for (const lot of stages(quickBoxes(new Set()))) {
    lot.forEach((b) => have.add(b.key));
    const line = proof((k) => have.has(k))!;
    expect([...line].every((c) => c === ' ' || have.has(c))).toBe(true);
    expect(seen.has(line)).toBe(false);
    seen.add(line);
  }
});

it('am Handy blendet die Regel für kurze Knöpfe nur Wörter aus, nie das Fenster mit den Buchstaben (.sheet.wide)', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  expect(css).toMatch(/max-width: 480px\) \{ span\.wide \{ display: none/);
  expect(css).not.toMatch(/[{}]\s*\.wide\s*\{/);
});
