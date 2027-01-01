import { expect, it } from 'vitest';
import { nameOf, restAfter } from '../src/import/auto';
import { QUICK_KEYS } from '../src/template/layout';

const line = [100, 100, 5, 130, 160, 5], dot = [110, 80, 5];

it('moves on by itself only when the character can be finished', () => {
  expect(restAfter('a', [line])).toBeGreaterThan(0);
  expect(restAfter('i', [line])).toBe(0); // the dot is missing
  expect(restAfter('i', [line, dot])).toBeGreaterThan(0);
  expect(restAfter('ä', [line, dot])).toBe(0);
  expect(restAfter('ä', [line, dot, dot])).toBeGreaterThan(0);
  expect(restAfter('t', [line])).toBeGreaterThan(restAfter('t', [line, line])); // the bar may still come
  expect(restAfter('a', [dot])).toBe(0); // only touched
  expect(restAfter('.', [dot])).toBeGreaterThan(0);
  expect(restAfter('a', [])).toBe(0);
});

it('names every character of the quick start', () => {
  expect(['o', 'O', '0', 'ß', '.'].map(nameOf)).toEqual(['ein kleines', 'ein großes', 'die Ziffer', 'ein kleines', 'einen Punkt']);
  for (const k of QUICK_KEYS) if (!/[\p{L}\p{N}]/u.test(k)) expect(nameOf(k)).not.toBe('ein kleines');
});
