import { expect, it } from 'vitest';
import { detect } from '../src/sheet/detect';

const K = 4, W = 210 * K, H = 297 * K; // px per mm
const page = () => {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  const ink = (x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) data.fill(0, (j * W + x) * 4, (j * W + x + w) * 4); };
  return { ink, img: { data, width: W, height: H } };
};
/** The tops of a printed word as a blurred photo shows them: one thick short bar, the letters going on below. */
const word = (ink: ReturnType<typeof page>['ink'], x: number, y: number) => {
  ink(x * K, y * K, 50, 5);
  for (let i = 0; i < 50; i += 6) ink(x * K + i, y * K + 5, 2, 8);
};

it('a blurred printed word is not a line to write on', () => {
  const p = page();
  word(p.ink, 70, 120);
  expect(detect(p.img, K).spots).toEqual([]);
});

it('a box with a blurred "Rechnung:" in it is still a box to write in', () => {
  const p = page();
  for (const y of [40, 75]) p.ink(20 * K, y * K, 160 * K, 2);
  for (const x of [20, 180]) p.ink(x * K, 40 * K, 2, 35 * K + 2);
  word(p.ink, 22, 43);
  const spots = detect(p.img, K).spots;
  expect(spots.length).toBe(1);
  expect(spots[0].w).toBeGreaterThan(150);
});
