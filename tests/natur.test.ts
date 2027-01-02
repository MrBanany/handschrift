// Nothing on a page may look stamped: copies of a sample, pen width, lines and gaps.
import { expect, it } from 'vitest';
import { inkStrokes } from '../src/export/goodnotes';
import { strangers } from '../src/glyphstore/sample';
import type { GlyphMeta, Variant } from '../src/glyphstore/types';
import { ownShape } from '../src/renderer/eigenform';
import { layout, profile, type Settings } from '../src/renderer/layout';
import { mergeStyles, penOf } from '../src/segmentation/style';

const KEYS = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-=().,:|'];
const variants: Variant[] = KEYS.flatMap((key, i) => [0, 1, 2, 3].map((n) => {
  const w = 40 + (i % 5) * 6, h = 60, alpha = new Uint8Array(w * h);
  for (let y = 2; y < 54; y++) for (let x = 0; x < 5; x++) alpha[y * w + 8 + x + Math.round((y * (i % 7 + n)) / 40)] = 255;
  return { src: `${key}-${n}`, key, w, h, baseline: 54, strokeW: 5, alpha, entry: null, exit: null } as Variant;
}));
const lib = new Map<string, GlyphMeta[]>(KEYS.map((k) => [k, variants.filter((v) => v.key === k)]));
const S: Settings = { xh: 2.6, lineH: 8.7, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 1 };
const TEXT = 'Der Mann rennt gern neben dem Fenster entlang und nennt den Namen der netten Nachbarn im Garten. '.repeat(6);

it('the same sample of a letter does not come back close by while others are free', () => {
  const [page] = layout(TEXT, lib, S).pages, at = page.glyphs.map(({ g, m }) => ({ src: g.src, x: m[4], y: m[3] * g.baseline + m[5] }));
  const near = at.filter((a, i) => at.some((b, j) => i !== j && a.src === b.src && Math.hypot(a.x - b.x, a.y - b.y) < 12)).length;
  expect(near / at.length).toBeLessThan(0.05); // picked blindly: 0.2
});

it('the pen is as wide in small writing as in big, in the joins and underlines too', () => {
  const bySrc = new Map(variants.map((v) => [v.src, v])), widths = (xh: number) => {
    const ink = inkStrokes(layout('\u0001Der Name\u0002 ist Anna', lib, { ...S, xh, lineH: 3.3 * xh }).pages[0], (src) => bySrc.get(src)!).filter((s) => s.pts.length > 1).map((s) => s.w);
    return [Math.min(...ink), Math.max(...ink)];
  };
  for (const xh of [1.3, 2.6, 5]) for (const w of widths(xh)) expect(w).toBeCloseTo(0.35, 5);
  const own = layout('Name', lib, { ...S, pen: 0.52 }).pages[0];
  for (const s of inkStrokes(own, (src) => bySrc.get(src)!)) expect(s.w).toBeCloseTo(0.52, 5);
});

it('learns the pen from the strokes of a PDF, not from a few or from a title in a thick pen', () => {
  const line = (w: number, mm: number) => ({ w: w * 10, pts: [[0, 0], [mm * 10, 0]] as [number, number][] }), page = (ink: ReturnType<typeof line>[]) => [{ ink, pxPerMm: 10 }];
  const text = Array.from({ length: 60 }, (_, i) => line(i % 2 ? 0.31 : 0.33, 6));
  expect(penOf(page([...text, line(1.2, 90), ...text.map(() => line(0.1, 0.2))]))).toBeCloseTo(0.33, 5);
  expect(penOf(page(text.slice(0, 5)))).toBeUndefined();
  expect(penOf(page([]))).toBeUndefined(); // a photo
  const st = { xh: 3, lineH: 9, lines: 10 };
  expect(mergeStyles(st, { ...st, pen: 0.33 }).pen).toBeCloseTo(0.33, 5);
  expect(mergeStyles({ ...st, pen: 0.33 }, st).pen).toBeCloseTo(0.33, 5); // pages without strokes change nothing
});

it('two copies of one sample differ in shape, a little, and the same letter looks the same wherever the page is moved', () => {
  const stem: [number, number][] = [[10, 4], [12, 20], [9, 36], [14, 54]], lines = [{ w: 5, pts: stem }, { w: 6, pts: [[12, -8]] as [number, number][] }];
  const g = { ...variants[0], key: 'i' }, at = (m: number[]) => ownShape(lines, { g, m } as never);
  const a = at([0.05, 0, 0.001, 0.052, 20, 30]), b = at([0.051, 0.0004, 0.002, 0.052, 20, 30]);
  expect(at([0.05, 0, 0.001, 0.052, 120, 230])).toEqual(a);
  const far = (p: typeof a, q: typeof a) => Math.max(...p.flatMap((l, i) => l.pts.map(([x, y], k) => Math.hypot(x - q[i].pts[k][0], y - q[i].pts[k][1]))));
  expect(far(a, b)).toBeGreaterThan(0.5);
  for (const s of [a, b]) expect(far(s, lines)).toBeLessThan(7); // px, an x-height is 50
  const held = { ...g, entry: { x: 10, y: 4, dx: 1, dy: 0, w: 5 } };
  expect(ownShape(lines, { g: held, m: [0.05, 0, 0.001, 0.052, 0, 0] } as never)[0].pts[0]).toEqual([10, 4]); // where the neighbour joins on
  expect(ownShape(lines, { g: { ...g, key: '=' }, m: [0.05, 0, 0, 0.05, 0, 0] } as never)).toBe(lines);
});

it('letters keep the same air between their ink in small writing, where the pen is thick against them', () => {
  const alpha = new Uint8Array(9 * 60).map((_, i) => (i >= 18 && i < 486 && i % 9 > 1 && i % 9 < 7 ? 255 : 0)); // a stem, its box close around it
  const stem = { src: 'stem', key: 'l', w: 9, h: 60, baseline: 54, strokeW: 5, alpha, entry: null, exit: null, prof: profile(alpha, 9, 60, 54) } as Variant, air = (xh: number) => {
    const ink = inkStrokes(layout('llllllllllll', new Map([['l', [stem]]]), { ...S, xh, lineH: 3.3 * xh, letterGap: 0.17 }).pages[0], () => stem);
    const gaps = ink.slice(1).map((s, i) => Math.min(...s.pts.map((p) => p[0])) - Math.max(...ink[i].pts.map((p) => p[0])) - s.w);
    return gaps.reduce((a, g) => a + g, 0) / gaps.length / xh;
  };
  expect(Math.abs(air(1.5) - air(4))).toBeLessThan(0.05); // without room for the pen: 0.15
});

it('no upstroke to the bar of a t: it read as an r', () => {
  const end = (key: string, rise: number): GlyphMeta => ({ ...lib.get(key)![0], entry: { x: 8, y: 54 - rise, dx: 1, dy: 0, w: 5 }, exit: { x: lib.get(key)![0].w - 10, y: 50, dx: 1, dy: 0, w: 5 } });
  const joins = (word: string, rise: number) => [1, 2, 3, 4, 5, 6, 7, 8].reduce((n, seed) => n + layout(word, new Map([['e', [end('e', 4)]], ['t', [end('t', rise)]], ['ab', [{ ...lib.get('a')![0], connected: true }]]]), { ...S, seed }).pages[0].connectors.length, 0);
  expect(joins('et', 4)).toBeGreaterThan(0);
  expect(joins('et', 40)).toBe(0);
});

it('a sample that still holds its whole neighbour is noticed: "All" came out as "Anll"', () => {
  const w = 60, a = new Uint8Array(w * 60), labels = new Int32Array(w * 60).fill(-1);
  const stem = (x: number, label: number) => { for (let y = 5; y < 55; y++) for (let i = 0; i < 4; i++) { a[y * w + x + i] = 255; labels[y * w + x + i] = label; } };
  stem(10, 0);
  expect(strangers(a, labels, w, 20, 1)).toBe(false);
  stem(40, 1);
  expect(strangers(a, labels, w, 20, 1)).toBe(true);
  expect(strangers(a, labels, w, 50, 1)).toBe(false);
});
