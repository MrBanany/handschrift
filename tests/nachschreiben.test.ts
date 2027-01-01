import { expect, it } from 'vitest';
import { TEMPLATE_PAGES, moreBoxes } from '../src/template/layout';

it('asks for one more sample in a box the handwriting has not used yet', () => {
  const first = moreBoxes(['e', '7'], new Set());
  expect(first.map((b) => b.key)).toEqual(['e', '7']);
  const next = moreBoxes(['e', '7'], new Set(first.map((b) => b.id)));
  expect(next.map((b) => b.key)).toEqual(['e', '7']);
  for (const b of next) expect(first).not.toContain(b);
});

it('leaves out a character whose boxes are all used', () => {
  const all = new Set(TEMPLATE_PAGES.flat().filter((b) => b.key === 'e').map((b) => b.id));
  expect(moreBoxes(['e', 'n'], all).map((b) => b.key)).toEqual(['n']);
});
