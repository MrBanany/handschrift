import { expect, it } from 'vitest';
import { centerlines, tpl } from '../src/export/goodnotes';

type Pt = [number, number];
/** A letter drawn with a round pen: soft edges like a real sample's. */
function draw(strokes: Pt[][], pen: number, w = 70, h = 110) {
  const a = new Uint8Array(w * h);
  const far = (x: number, y: number) => Math.min(...strokes.flatMap((s) => s.slice(1).map((q, i) => {
    const p = s[i], dx = q[0] - p[0], dy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy);
  })));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Math.round(255 * Math.max(0, Math.min(1, pen / 2 + 0.5 - far(x + 0.5, y + 0.5))));
  return centerlines(a, w, h, true);
}
/** How many pieces the lines fall into when drawn with the thinnest pen: the lines themselves have to meet. */
function pieces(lines: { pts: Pt[] }[]) {
  const dense = lines.map(({ pts }) => pts.flatMap((p, i): Pt[] => {
    if (!i) return [p];
    const q = pts[i - 1], n = Math.ceil(2 * Math.hypot(p[0] - q[0], p[1] - q[1])) || 1; // every half px
    return Array.from({ length: n }, (_, k) => [q[0] + ((p[0] - q[0]) * (k + 1)) / n, q[1] + ((p[1] - q[1]) * (k + 1)) / n]);
  }));
  const part = lines.map((_, i) => i);
  dense.forEach((a, i) => dense.forEach((b, j) => { if (j < i && part[i] !== part[j] && a.some((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1.3))) { const from = part[i], to = part[j]; part.forEach((p, k) => { if (p === from) part[k] = to; }); } }));
  return new Set(part).size;
}
const LETTERS: Record<string, (s: number, y: number) => Pt[][]> = { // s: lean, y: where the bar is
  f: (s, y) => [[[48 + s, 14], [42 + s, 8], [36 + s, 14], [30, 50], [24 - s, 100]], [[10, y + 2], [52, y - 1]]],
  t: (s, y) => [[[38 + s, 8], [30, 50], [24 - s, 84], [30 - s, 92], [44, 82]], [[10, y], [54, y - 4]]],
  F: (s, y) => [[[20 + s, 12], [18 - s, 98]], [[20 + s, 12], [56, 9]], [[19, y + 4], [50, y]]],
  H: (s, y) => [[[16 + s, 8], [14 - s, 98]], [[52 + s, 10], [50 - s, 100]], [[15, y + 3], [51, y]]],
  T: (s) => [[[8, 12], [60, 9]], [[34 + s, 11], [30 - s, 98]]],
  k: (s, y) => [[[18 + s, 8], [14 - s, 98]], [[46, y - 8], [17, y + 14]], [[24, y + 9], [48, 98]]],
};

it('f, t, F, H, T, k: kein Stück löst sich an der Kreuzung, auch nicht mit dünnem Stift', () => {
  const torn: string[] = [];
  for (const [key, make] of Object.entries(LETTERS)) for (const pen of [2.5, 3.5, 5, 7]) for (const s of [0, 4, 9]) for (const y of [44, 49]) {
    const n = pieces(draw(make(s, y), pen));
    if (n > 1) torn.push(`${key} Stift ${pen} Neigung ${s} Balken ${y}: ${n} Teile`);
  }
  expect(torn).toEqual([]);
});

it('f und t: der lange Strich läuft an der Kreuzung gerade weiter und biegt nicht in den Querstrich ab', () => {
  for (const key of ['f', 't']) for (const pen of [3.5, 5]) for (const s of [0, 4, 9]) {
    const lines = draw(LETTERS[key](s, 49), pen), tall = lines.filter(({ pts }) => { const y = pts.map((p) => p[1]); return Math.min(...y) < 20 && Math.max(...y) > 80; });
    expect(tall, `${key} Stift ${pen} Neigung ${s}`).toHaveLength(1);
  }
});

it('GoodNotes-Datei: jede Ecke liegt auf der Linie, GoodNotes liest jeden zweiten Punkt nur als Kurvenpunkt', () => {
  const pts: Pt[] = [[0, 0], [10, 0], [4, 20], [30, 24]], out = tpl(1, pts), dv = new DataView(out.buffer, out.byteOffset);
  const f = (i: number) => dv.getFloat32(out.length - 6 - 4 * (4 * (pts.length - 1) - i), true); // the pairs stand right before the last 6 bytes
  const pairs = pts.slice(1).map((_, i) => [0, 1, 2, 3].map((k) => f(4 * i + k)));
  expect(pairs.map((q) => [q[2], q[3]])).toEqual(pts.slice(1)); // every corner is the end of a curve
  expect(pairs.map((q) => [q[0], q[1]])).toEqual([[5, 0], [7, 10], [17, 22]]); // the control in the middle: a straight piece
});
