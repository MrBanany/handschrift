import { describe, expect, it } from 'vitest';
import { filmSet, timeline, writeOrder } from '../src/export/film';
import type { InkStroke } from '../src/export/goodnotes';

const line = (x: number, len = 2, extra: Partial<InkStroke> = {}): InkStroke => ({ pts: [[x, 0], [x + len, 0]], w: 0.5, ...extra });

describe('film', () => {
  it('writes each join after the letter it leaves, the highlighter last', () => {
    const mark = line(0, 20, { mark: true }), a = line(0), b = line(3), join = line(2, 1), box = line(9, 2, { missing: true });
    expect(writeOrder([mark, a, b, join, box], { marks: [{} as never], connectors: [{} as never], missing: [{} as never] }, [1, 1])).toEqual([a, join, b, box, mark]);
  });
  it('writes the lines of one character from left to right, from the upper left', () => {
    const right = line(5), back: InkStroke = { pts: [[3, 0], [1, 0]], w: 0.5 };
    expect(writeOrder([right, back], { marks: [], connectors: [], missing: [] }, [2]).map((s) => s.pts[0][0])).toEqual([1, 5]);
  });
  it('cuts long texts to a short page', () => {
    const s = filmSet({ xh: 3.6, lineH: 10, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 });
    expect([s.pageW, s.pageH, s.margin]).toEqual([72, 80, 5]);
  });
  it('keeps writing between 4 and 9.5 seconds, strokes one after the other', () => {
    const short = timeline([line(0), line(3)]);
    expect(short.seconds).toBe(4);
    expect(short.steps[1].at).toBeGreaterThan(short.steps[0].at + short.steps[0].len);
    expect(short.total).toBe(short.steps[1].at + short.steps[1].len);
    expect(timeline(Array.from({ length: 2000 }, (_, i) => line(i % 70))).seconds).toBe(9.5);
  });
});
