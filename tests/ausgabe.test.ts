// The GoodNotes page is the page of the preview: same line breaks, same place left and right, same number of pages.
import { expect, it } from 'vitest';
import { GN_A4, gnFrame, gnPaper } from '../src/export/goodnotes';
import { pageName } from '../src/export/name';
import { toPng } from '../src/export/png';
import type { GlyphMeta } from '../src/glyphstore/types';
import { layout, type Page, type Settings } from '../src/renderer/layout';
import { randAt } from '../src/renderer/rand';

const lib = new Map<string, GlyphMeta[]>([...'abcdefghijklmnopqrstuvwxyzDS.'].map((key) => [key, [{ src: key, key, w: 40, h: 60, baseline: 50, strokeW: 5, entry: { x: 2, y: 40, dx: 1, dy: 0, w: 5 }, exit: { x: 38, y: 40, dx: 1, dy: 0, w: 5 } } as GlyphMeta]]));
const text = Array(60).fill('Das ist ein langer satz mit vielen worten der oft umbricht. So geht es immer weiter bis zum ende der seite.').join('\n');
const lines = (pages: Page[]) => pages.map((p) => p.lines.map((l) => l.text));

it.each([['lined', 8.7, 15], ['lined', 8.7, 20], ['blank', 8.7, 15], ['blank', 10, 25]] as const)('%s, %s mm, margin %s: breaks lines and pages like the preview', (paper, lineH, margin) => {
  const s = { xh: 2.6, lineH, margin, pageW: GN_A4.w, pageH: GN_A4.h, dx: 0, hasty: 0, seed: 1 } as Settings & { dx: number }, f = gnFrame(gnPaper(paper, lineH, margin), s);
  const seen = layout(text, lib, s).pages, gn = layout(text, lib, { ...s, ...f }).pages;
  expect(seen.length).toBeGreaterThan(1);
  expect(lines(gn)).toEqual(lines(seen));
  expect(f.dx + f.margin).toBeCloseTo(margin, 6);
  expect(f.dx + f.pageW - f.margin).toBeCloseTo(GN_A4.w - margin, 6);
});

it('squared paper and a correction margin: the writing keeps its edges', () => {
  const beside = randAt('links', GN_A4.w, 15, 8.7), f = gnFrame(gnPaper('grid', 8.7, 15), { lineH: 8.7, margin: 15, ...beside });
  expect(f.dx + f.margin).toBeCloseTo(beside.dx + 15, 6);
  expect(f.dx + f.pageW - f.margin).toBeCloseTo(GN_A4.w - 15, 6);
  expect(f.pageH).toBe(GN_A4.h); // wider lines: as many as fit
});

it('numbers the files of several pages so that they stay in order', () => {
  expect([pageName('Referat', 0, 1), pageName('Referat', 1, 9), pageName('Referat', 1, 12)]).toEqual(['Referat', 'Referat-2', 'Referat-02']);
});

it('says in German that a picture failed', async () => {
  await expect(toPng({ toBlob: (f: BlobCallback) => f(null) } as HTMLCanvasElement)).rejects.toThrow('Das Bild ließ sich nicht erstellen.');
});
