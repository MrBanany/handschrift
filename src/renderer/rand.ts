import type { Page } from './layout';

/** Correction margin as in a German exercise book: a strip with a line, left or right, that the writing keeps out of. */
export type Rand = '' | 'links' | 'rechts';
const GAP = 2.5; // mm between the line and the writing: letters may reach a little past their column

/**
 * Where the line is (x) and how to lay the text out beside it: on a page this much narrower (pageW), moved right by dx afterwards.
 * Everything in whole boxes of squared paper (half a line), so drawn axes stay on the squares. 30 mm on A4, less on a smaller page.
 */
export function randAt(side: Rand, pageW: number, margin: number, lineH: number): { x?: number; pageW: number; dx: number } {
  if (!side) return { pageW, dx: 0 };
  const box = lineH / 2, wide = Math.min(30, pageW / 7), on = (x: number) => margin + Math.round((x - margin) / box) * box;
  if (side === 'rechts') { const x = on(pageW - wide); return { x, dx: 0, pageW: Math.min(pageW, x - GAP + margin) }; }
  const x = on(wide), dx = Math.max(0, Math.ceil((x + GAP - margin) / box) * box);
  return { x, dx, pageW: pageW - dx };
}

/** The laid out pages, everything on them moved right by dx and down by dy mm. */
export function moved<T extends { pages: Page[] }>(res: T, dx: number, dy = 0): T {
  if (dx || dy) for (const p of res.pages) {
    p.glyphs = p.glyphs.map((g) => ({ ...g, m: [g.m[0], g.m[1], g.m[2], g.m[3], g.m[4] + dx, g.m[5] + dy] }));
    p.connectors = p.connectors.map((c) => ({ ...c, p: c.p.map(([x, y]) => [x + dx, y + dy]) as typeof c.p }));
    p.missing = p.missing.map((m) => ({ ...m, x: m.x + dx, y: m.y + dy }));
    p.marks = p.marks.map((k) => ({ ...k, x0: k.x0 + dx, x1: k.x1 + dx, y0: k.y0 + dy, y1: k.y1 + dy }));
  }
  return res;
}
