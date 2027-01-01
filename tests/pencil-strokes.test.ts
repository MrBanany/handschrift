import { expect, it } from 'vitest';
import { boxAt, tapToDot } from '../src/import/pencil';
import { MM, TEMPLATE_PAGES } from '../src/template/layout';

it('ein Antippen wird ein runder Punkt, ein Strich bleibt ein Strich', () => {
  expect(tapToDot([100, 100, 4])).toEqual([100, 100, 6.4]);
  expect(tapToDot([100, 100, 4, 101, 101, 7])).toEqual([100, 100, 7]);
  const comma = [100, 100, 4, 98, 112, 4];
  expect(tapToDot(comma)).toBe(comma);
});
it('ein Strich gehört zu dem Kästchen, in dem er anfängt', () => {
  const [a, b] = TEMPLATE_PAGES[0];
  expect(boxAt(TEMPLATE_PAGES[0], (a.x + 1) * MM, (a.y + 1) * MM)).toBe(a);
  expect(boxAt(TEMPLATE_PAGES[0], (b.x + 1) * MM, (b.y + 1) * MM)).toBe(b);
  expect(boxAt(TEMPLATE_PAGES[0], 0, 0)).toBeUndefined();
});
