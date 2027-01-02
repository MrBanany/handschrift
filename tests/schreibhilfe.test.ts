import { expect, test } from 'vitest';
import { countWords, lengthNote } from '../src/schreibhilfe';

test('counts words, not formulas', () => {
  expect(countWords('## My summary\n- The text, written by A. Smith, is about $x^2 + 1$ and the U.S. army.\n2x + 4 = 10\n[[plot: x^2]]\n**Ende**')).toBe(15);
  expect(lengthNote(1, '2x + 4 = 10')).toBe('1 Seite');
  expect(lengthNote(2, 'Wort '.repeat(120))).toBe('2 Seiten · 120 Wörter');
});
