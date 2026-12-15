import { expect, it } from 'vitest';
import { copy, lazy } from '../src/glyphstore/optimize';

it('a lazy field is made once, on first read, and stays lazy when copied', () => {
  let made = 0;
  const a = lazy({ n: 1, bits: 0 }, 'bits', () => ++made), b = copy(a, { n: 2 });
  expect(made).toBe(0);
  expect([b.n, b.bits, a.bits, { ...a }]).toEqual([2, 1, 1, { n: 1, bits: 1 }]);
});
