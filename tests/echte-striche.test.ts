import 'fake-indexeddb/auto';
import { beforeAll, expect, it } from 'vitest';
import { glyphLines, goodnotesFile } from '../src/export/goodnotes';
import { deleteSet, exportBackup, importBackup, loadSet, saveMany } from '../src/glyphstore/db';
import { foreign, hand, vary } from '../src/glyphstore/grow';
import { optimize } from '../src/glyphstore/optimize';
import type { Variant } from '../src/glyphstore/types';
import type { PenStroke } from '../src/import/ink';
import { penStroke } from '../src/import/pencil';
import type { Page } from '../src/renderer/layout';
import { extractPage } from '../src/segmentation/extract';
import type { Affine } from '../src/segmentation/register';
import { GUIDES, MM, TEMPLATE_PAGES, type Box } from '../src/template/layout';
import { readGoodnotes } from './gn-reader';
import { blankPage, type Painter, type Pt } from './synthetic';

const store = new Map<string, string>();
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k),
    key: (i: number) => [...store.keys()][i] ?? null, get length() { return store.size; },
  } });
});

const W = 0.5; // mm
/** mm from the left edge of the box and from the base line, in the order they are written: the stem from its hook down, then the bar. */
const F: Pt[][] = [[[9, -8.6], [8.4, -9.4], [7.6, -9], [7.1, -7], [6.6, -3.5], [6, -0.2]], [[4.6, -4.6], [6.8, -4.9], [9, -5]]];
const boxes = TEMPLATE_PAGES.flat().filter((b) => b.key === 'f'), PAGE0 = boxes[0].page;
/** Written into the box like the app does it: painted onto the page, and the strokes beside it in px of the picture. */
function write(p: Painter, b: Box, strokes: Pt[][]): PenStroke[] {
  const [a, c, e, d, f, g] = p.T;
  return strokes.map((s) => {
    const mm = s.map(([x, y]): Pt => [b.x + x, b.y + GUIDES.base + y]);
    p.polyline(mm, W / 2);
    return penStroke(mm.flatMap(([x, y]) => [a * x + c * y + e + 0.5, d * x + f * y + g + 0.5, W * MM]));
  });
}
const filled = (strokes = F, T?: Affine) => {
  const p = blankPage(PAGE0, T), ink = boxes.filter((b) => b.page === PAGE0).flatMap((b) => write(p, b, strokes));
  return { p, ink };
};
/** How far the lines' ends lie from where the pen began and ended (px), seen from the very first point. */
const off = (lines: { pts: Pt[] }[]) => {
  const ends = (ls: Pt[][], k = 1) => ls.flatMap((l) => [l[0], l.at(-1)!]).map(([x, y], _, [o]) => [k * (x - o[0]), k * (y - o[1])]), a = ends(lines.map((l) => l.pts)), b = ends(F, MM);
  return Math.max(...a.map(([x, y], i) => Math.hypot(x - b[i][0], y - b[i][1])));
};
/** How far the strokes lie from the ink in the picture, at its top and its left (px). */
const beside = (v: Variant) => {
  const on = [...v.alpha.keys()].filter((i) => v.alpha[i] >= 128), all = v.ink!.flatMap((l) => l.pts.map(([x, y]) => [x - l.w / 2, y - l.w / 2])), least = (l: number[]) => l.reduce((a, b) => Math.min(a, b));
  return Math.hypot(least(all.map((q) => q[0])) - least(on.map((i) => i % v.w)), least(all.map((q) => q[1])) - Math.floor(on[0] / v.w));
};

it('ein mit Stift geschriebenes f kommt mit genau seinen zwei Strichen in GoodNotes an, auch nach Sicherung und Aufräumen', async () => {
  const { p, ink } = filled(), { variants } = extractPage(p.img, ink), v = variants[0];
  expect(v.ink).toHaveLength(2);
  expect(off(v.ink!)).toBeLessThan(0.3);
  expect(beside(v)).toBeLessThan(1.5);

  await saveMany('Stift', variants);
  const before = await loadSet('Stift'), file = new File([await exportBackup('Stift')], 'x.json');
  await deleteSet('Stift');
  await importBackup(file);
  const raw = await loadSet('Stift');
  expect(raw).toEqual(before);

  // a dozen letters, so that the pen is evened too; their pictures are other ones then, the strokes stay
  const more = Array.from({ length: 12 }, (_, i) => ({ ...raw[0], src: `x${i}`, alpha: raw[0].alpha.slice() })), tuned = optimize(more).variants[0];
  expect(tuned.alpha).not.toBe(more[0].alpha);
  expect(off(glyphLines(tuned))).toBeLessThan(0.3);

  const page = { glyphs: [{ g: tuned, m: [0.1, 0, 0, 0.1, 50, 50] }], connectors: [], marks: [], missing: [], lines: [] } as unknown as Page;
  const gn = readGoodnotes(await goodnotesFile(page, () => tuned, '#203040')), got = gn.notes.flatMap((n) => gn.strokes(n.path));
  expect(got).toHaveLength(2);
  const way = got.map(({ pts }) => [pts.at(-1)![0] - pts[0][0], pts.at(-1)![1] - pts[0][1]]);
  expect(way[0][1]).toBeGreaterThan(5 * Math.abs(way[0][0]) / 2); // first the stem, downwards
  expect(way[1][0]).toBeGreaterThan(5 * Math.abs(way[1][1])); // then the bar, to the right
});

it('auch aus einer schief und etwas größer ausgegebenen Seite', () => {
  const r = 0.01, { p, ink } = filled(F, [MM * 1.01 * Math.cos(r), -MM * Math.sin(r), 14, MM * Math.sin(r), MM * 1.01 * Math.cos(r), -9]), v = extractPage(p.img, ink).variants[0];
  expect(v.ink).toHaveLength(2);
  expect(off(v.ink!)).toBeLessThan(0.3);
  expect(beside(v)).toBeLessThan(1.5);
});

it('passen Striche und Bild nicht zusammen, zählt das Bild', () => {
  const { p, ink } = filled();
  expect(extractPage(p.img, ink.filter((_, i) => i % 2 === 0)).variants[0].ink).toBeUndefined(); // the bar is missing
  write(p, boxes[0], [[[2, -12], [3, -11]]]).forEach((s) => ink.push(s));
  expect(extractPage(filled().p.img, ink).variants[0].ink).toBeUndefined(); // a stroke that was erased
  expect(extractPage(p.img).variants[0].ink).toBeUndefined(); // a photo brings none
});

it('was aus dem Buchstaben gemacht wird, hat die passenden Striche oder keine', () => {
  const { p, ink } = filled(), v = extractPage(p.img, ink).variants[0], h = hand([v]), twin = vary(v, 0, h)!;
  expect(twin.ink).toHaveLength(2);
  for (const { pts } of twin.ink!) for (const [x, y] of pts) expect(twin.alpha[Math.floor(y) * twin.w + Math.floor(x)]).toBeGreaterThan(127);
  expect(vary({ ...v, ink: undefined }, 0, h)!.ink).toBeUndefined();
  const made = foreign(['a', '?'].map((key) => ({ ...v, key, src: key })), [v]).filter((x) => /[à¿]/.test(x.key));
  expect(made.length).toBeGreaterThan(1);
  for (const m of made) expect(m.ink).toBeUndefined();
});

it('eine alte Sicherung ohne Striche lädt weiter, kaputte Striche werden abgewiesen', async () => {
  const { p } = filled(), [v] = extractPage(p.img).variants, text = (more: object) => new File([JSON.stringify({ format: 'handschrift', version: 3, set: 'Alt', variants: [{ ...v, alpha: btoa(String.fromCharCode(...v.alpha)), ...more }] })], 'alt.json');
  await expect(importBackup(text({ ink: [{ w: 5, pts: [[1, 'x']] }] }))).rejects.toThrow('beschädigt');
  expect((await importBackup(text({}))).count).toBe(1);
  const [old] = await loadSet('Alt');
  expect('ink' in old).toBe(false);
  expect(old.alpha).toEqual(v.alpha);
  expect(glyphLines(old).length).toBeGreaterThan(0);
});
