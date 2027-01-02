import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ersatz, isErsatz } from '../src/glyphstore/ersatz';
import type { Variant } from '../src/glyphstore/types';
import { fitBox, heightsOf, pace, sizeFactor, stages, timeText } from '../src/import/auto';
import { isDerived } from '../src/scan/derive';
import { extractBox } from '../src/segmentation/extract';
import { CELL, GUIDES, MM, QUICK_KEYS, SINGLES, TEMPLATE_PAGES, quickBoxes } from '../src/template/layout';

const keys = (have: string) => stages(quickBoxes(new Set(have))).map((l) => l.map((b) => b.key).join(''));
it('alle Zeichen in kleinen Etappen, jedes genau einmal, die häufigsten zuerst', () => {
  const all = keys('');
  expect(all.length).toBe(6); expect(all[0].startsWith('enit')).toBe(true);
  for (const p of all) expect([...p].length).toBeLessThanOrEqual(15);
  expect([...all.join('')].sort()).toEqual([...QUICK_KEYS].sort());
});
it('wer schon etwas hat, schreibt nur den Rest, kleine Reste zusammen', () => {
  expect(keys(QUICK_KEYS.filter((k) => !'eßQ?'.includes(k)).join(''))).toEqual(['eßQ?']);
  expect(keys(QUICK_KEYS.join(''))).toEqual([]);
  expect(keys('enit')[0]).toBe('arslhuodcmf');
});
it('die Zeit kommt vom gemessenen Tempo, Pausen zählen nicht', () => {
  expect(pace([])).toBe(5000);
  expect(pace([3000, 3200, 2800, 600000])).toBe(3000);
  expect(timeText(30, 5000)).toBe('etwa 3 Min.');
  expect(timeText(10, 3000)).toBe('etwa 30 Sek.');
  expect(timeText(1, 2000)).toBe('etwa 10 Sek.');
});

/** An own letter: a bar of that height (px) with the pen r. */
function bar(key: string, tall: number, r: number): Variant {
  const width = CELL.w * MM, height = CELL.h * MM, data = new Uint8ClampedArray(width * height * 4).fill(255), B = GUIDES.base * MM;
  for (let y = B - tall; y <= B; y++) for (let x = 75 - r; x <= 75 + r; x++) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return extractBox({ data, width, height }, [MM, 0, 0, 0, MM, 0], { ...TEMPLATE_PAGES.flat().find((b) => b.key === key)!, x: 0, y: 0 })!;
}
const rise = (v: Variant) => v.baseline - Math.floor(v.alpha.findIndex((a) => a >= 128) / v.w);
it('leiht jedes fehlende Zeichen, so hoch wie die eigene Schrift, und nur die fehlenden', () => {
  const raw = [bar('n', 50, 2), bar('l', 90, 2), bar('o', 50, 2)], got = ersatz(raw), have = new Set(got.map((v) => v.key));
  const letters = SINGLES.filter((k) => /[\p{L}\p{N}]/u.test(k) && !'nlo'.includes(k));
  expect(letters.filter((k) => !have.has(k) && !'äöüÄÖÜ'.includes(k))).toEqual([]);
  expect(['n', 'l', 'o'].some((k) => have.has(k))).toBe(false);
  expect(got.every(isDerived)).toBe(true);
  const A = got.filter((v) => v.key === 'A');
  expect(A.every(isErsatz)).toBe(true);
  expect(got.filter((v) => v.key === 'O').some(isErsatz)).toBe(false); // from the own o
  for (const v of A) expect(Math.abs(rise(v) - 86)).toBeLessThan(14);
  expect(ersatz([])).toEqual([]);
});
it('Gelöschtes und Weiter liegen nie nebeneinander, Knöpfe im Schreibfeld mindestens 48 px', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  expect(/\.pencil\.quick \.pencil-bar button \{[^}]*min-height: (\d+)px/.exec(css)![1]).toBe('52');
  expect(css).toMatch(/#pencilUndo \{ grid-column: 1;/); expect(css).toMatch(/#pencilNextBox \{ grid-column: 4;/);
});

it('in Etappen geschrieben: neue Zeichen werden so hoch wie die vorhandenen, auch bei alter kleiner Schrift', () => {
  const old = [...'anoe'].map((k) => bar(k, 34, 2)).concat([...'hlb'].map((k) => bar(k, 48, 2))), like = heightsOf(old)!;
  expect(like.small).toBeGreaterThan(2.7); expect(like.small).toBeLessThan(3.7);
  const box = TEMPLATE_PAGES[0][0], mid = (box.x + box.w / 2) * MM, base = (box.y + GUIDES.base) * MM;
  const ink = (mm: number) => [[mid - 10, base - mm * MM, 5, mid + 10, base, 5]];
  const after = (k: number, key: string, mm: number) => { const f = sizeFactor([{ key, ink: ink(mm * k) }], like), ys = fitBox(box, ink(mm * k), f)[0].filter((_, i) => i % 3 === 1); return (Math.max(...ys) - Math.min(...ys)) / MM; };
  for (const k of [1, 0.8, 1.3]) { // however large it is written this time
    expect(Math.abs(after(k, 'u', 3.4) - like.small)).toBeLessThan(0.25);
    expect(Math.abs(after(k, 'K', 4.8) - like.tall)).toBeLessThan(0.3);
  }
  expect(sizeFactor([{ key: '+', ink: ink(2) }], like, 1.3)).toBe(1.3); // signs alone: as the time before
  expect(sizeFactor([{ key: '+', ink: ink(2) }])).toBe(1);
  expect(heightsOf([])).toBeNull();
});
