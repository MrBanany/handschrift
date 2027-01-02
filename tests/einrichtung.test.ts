import { expect, it } from 'vitest';
import { fitBox, inside, sizeFactor, strayDot } from '../src/import/auto';
import { GUIDES, MM, TEMPLATE_PAGES } from '../src/template/layout';

const [a, b] = TEMPLATE_PAGES[0], base = (a.y + GUIDES.base) * MM, mid = (a.x + a.w / 2) * MM;
/** A letter w mm wide and h mm high, standing on the base line in the middle of the box. */
const letter = (w: number, h: number) => [[mid - (w * MM) / 2, base - h * MM, 5, mid + (w * MM) / 2, base, 5]];
const ys = (ink: number[][]) => ink.flatMap((s) => s.filter((_, i) => i % 3 === 1));
const xs = (ink: number[][]) => ink.flatMap((s) => s.filter((_, i) => i % 3 === 0));

it('sehr klein oder sehr groß geschriebene Zeichen bekommen zusammen die übliche Größe', () => {
  const all = (k: number) => [...'anoh'].map((key) => ({ key, ink: letter(3, (key === 'h' ? 7 : 5) * k) }));
  expect(sizeFactor(all(1))).toBe(1);
  expect(sizeFactor(all(0.9))).toBe(1); // about right: as written
  expect(sizeFactor(all(0.5))).toBeCloseTo(2);
  expect(sizeFactor(all(1.6))).toBeCloseTo(0.625);
  expect(sizeFactor([])).toBe(1);
  expect(sizeFactor([{ key: '.', ink: letter(0.1, 0.1) }])).toBe(1); // a full stop says nothing
});
it('vergrößern geht von der Grundlinie aus, der Stift bleibt gleich breit', () => {
  const big = fitBox(a, letter(2, 2.5), 2);
  expect(Math.max(...ys(big))).toBeCloseTo(base);
  expect(Math.min(...ys(big))).toBeCloseTo(base - 5 * MM);
  expect(big[0][2]).toBe(5);
  const same = letter(3, 5);
  expect(fitBox(a, same, 1)).toBe(same);
});
it('was über den Rand ragt, kommt ganz ins Kästchen', () => {
  for (const ink of [letter(3, 17), letter(17, 5), letter(3, 5).map((s) => s.map((v, i) => (i % 3 ? v : v + 70)))]) {
    const f = fitBox(a, ink, 1);
    expect(Math.min(...ys(f))).toBeGreaterThan(a.y * MM); expect(Math.max(...ys(f))).toBeLessThan((a.y + a.h) * MM);
    expect(Math.min(...xs(f))).toBeGreaterThan(a.x * MM); expect(Math.max(...xs(f))).toBeLessThan((a.x + a.w) * MM);
  }
});
it('ein Strich darf knapp über dem Kästchen anfangen, und jeder Punkt gehört nur zu einem', () => {
  expect(inside(a, mid, (a.y - 3) * MM)).toBe(true);
  for (const p of TEMPLATE_PAGES) for (const x of p) expect(p.filter((o) => inside(o, (x.x + 1) * MM, (x.y - 2) * MM))).toEqual([x]);
  expect(inside(b, mid, base)).toBe(false);
});
it('ein Punkt aus Versehen zählt nur bei Zeichen mit Punkt', () => {
  const dot = [1, 1, 6], line = [1, 1, 5, 30, 30, 5];
  expect([...'aZ7ß'].map((k) => strayDot(k, dot))).toEqual([true, true, true, true]);
  expect([...'ijäÜ.!?:'].map((k) => strayDot(k, dot))).toEqual(Array(8).fill(false));
  expect(['ei', 'ich', 'für', 'nicht'].map((k) => strayDot(k, dot))).toEqual(Array(4).fill(false));
  expect(strayDot('a', line)).toBe(false);
});
