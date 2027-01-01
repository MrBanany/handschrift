import { expect, it } from 'vitest';
import { grow } from '../src/glyphstore/grow';
import { MM, XH } from '../src/template/layout';
import type { Variant } from '../src/glyphstore/types';

const bar = (key: string): Variant => {
  const w = 10, h = XH * MM, alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 3; x < 7; x++) alpha[y * w + x] = 255;
  return { src: key, key, w, h, alpha, baseline: h, entry: null, exit: null, strokeW: 4 };
};

it('own strokes take the place of the usual ones, as often as asked, each a little different', () => {
  const own = { x: [[[0, -1], [1, 0]]] as [number, number][][], '(': [[[0, -3], [0, 0]]] as [number, number][][] };
  const made = grow([bar('n'), bar('o')], own, 4), of = (k: string) => made.filter((v) => v.key === k);
  expect(of('x')).toHaveLength(4);
  expect(new Set(of('x').map((v) => v.alpha.join())).size).toBe(4);
  expect(Math.min(...of('(').map((v) => v.baseline))).toBeGreaterThan(2.5 * XH * MM); // 3 x-heights tall, the usual bracket has 1.6
  expect(of('γ')).toHaveLength(4);
  expect(grow([bar('n'), bar('o')]).filter((v) => v.key === 'x')).toHaveLength(0); // a user's letters are never made up
});
