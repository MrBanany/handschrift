import type { Placed } from './layout';

type Line = { pts: [number, number][]; w: number };
const BEND = 1.7; // glyph px (an x-height is 50): two real letters of one hand differ about twice as much
const HOLD = 25; // px around the place where a letter is joined to its neighbour that stay put
const DOT = 15; // px: an i dot is no longer than this …
const ABOVE = 58; // … and floats this far above the baseline

/**
 * The strokes of one placed letter in a shape of its own: gently bent, its dot a hair elsewhere, so no two copies of a sample are alike.
 * The bend comes from the letter's own size and slant on the page (m), not from its place: preview, picture, PDF, GoodNotes file and
 * worksheet all get the same shape. Only letters and digits bend, signs and brackets keep theirs.
 */
export function ownShape(lines: Line[], { g, m }: Placed): Line[] {
  if (!/^[\p{L}\p{N}]+$/u.test(g.key)) return lines;
  let h = 2166136261;
  for (const v of [m[0], m[1], m[2], m[3]]) h = Math.imul(h ^ Math.round(v * 1e7), 16777619);
  const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  const wave = () => { const f = (2 * Math.PI) / (60 + 50 * r()), at = 2 * Math.PI * r(); return (v: number) => Math.sin(v * f + at); };
  const [a, b, c, d] = [wave(), wave(), wave(), wave()], dot = [(r() - 0.5) * 6, (r() - 0.5) * 5];
  const fixed = [g.entry, g.exit].filter((q) => q !== null);
  return lines.map((l) => {
    const ys = l.pts.map((p) => p[1]), xs = l.pts.map((p) => p[0]);
    const off = /[ijäöü]/.test(g.key) && Math.max(...ys) < g.baseline - ABOVE && Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < DOT ? dot : [0, 0];
    return { ...l, pts: l.pts.map(([x, y]): [number, number] => {
      const k = fixed.reduce((n, q) => Math.min(n, Math.hypot(x - q.x, y - q.y) / HOLD), 1) * BEND;
      return [x + off[0] + k * (0.7 * a(y) + 0.5 * b(x)), y + off[1] + k * (0.6 * c(x) + 0.3 * d(y))];
    }) };
  });
}
