import { expect, it } from 'vitest';
import { tpl } from '../src/export/goodnotes';

type Pt = [number, number];

it('GoodNotes-Datei: jede Ecke liegt auf der Linie, GoodNotes liest jeden zweiten Punkt nur als Kurvenpunkt', () => {
  const pts: Pt[] = [[0, 0], [10, 0], [4, 20], [30, 24]], out = tpl(1, pts), dv = new DataView(out.buffer, out.byteOffset);
  const f = (i: number) => dv.getFloat32(out.length - 6 - 4 * (4 * (pts.length - 1) - i), true); // the pairs stand right before the last 6 bytes
  const pairs = pts.slice(1).map((_, i) => [0, 1, 2, 3].map((k) => f(4 * i + k)));
  expect(pairs.map((q) => [q[2], q[3]])).toEqual(pts.slice(1)); // every corner is the end of a curve
  expect(pairs.map((q) => [q[0], q[1]])).toEqual([[5, 0], [7, 10], [17, 22]]); // the control in the middle: a straight piece
});
