import { describe, expect, it } from 'vitest';
import { centerlines, glyphLines } from '../src/export/goodnotes';
import { better, hand } from '../src/glyphstore/grow';
import { finest, judge } from '../src/glyphstore/judge';
import { hardToRead, readable, unclear } from '../src/glyphstore/legible';
import { widen } from '../src/glyphstore/pen';
import { SCHOOL, SYMBOLS, symbolVariants } from '../src/glyphstore/symbols';
import type { Variant } from '../src/glyphstore/types';
import { zhangSuen } from '../src/segmentation/analyze';

type Pt = [number, number];
/** A glyph drawn with a round pen of radius r along the given strokes. */
function pen(key: string, w: number, h: number, strokes: Pt[][], r: number, src = key): Variant {
  const alpha = new Uint8Array(w * h);
  for (const s of strokes) for (let k = 0; k < Math.max(1, s.length - 1); k++) {
    const [ax, ay] = s[k], [bx, by] = s[k + 1] ?? s[k], n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2) || 1;
    for (let i = 0; i <= n; i++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (Math.hypot(x - ax - ((bx - ax) * i) / n, y - ay - ((by - ay) * i) / n) <= r) alpha[y * w + x] = 255;
    }
  }
  return { src, key, w, h, alpha, baseline: h - 4, entry: null, exit: null, strokeW: 2 * r } as Variant;
}
/** How far a line strays from the straight way between its ends. */
const stray = (pts: Pt[]) => {
  const [ax, ay] = pts[0], [bx, by] = pts.at(-1)!, l = Math.hypot(bx - ax, by - ay);
  return Math.max(...pts.map(([x, y]) => Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / l));
};
const lines = (v: Variant) => centerlines(v.alpha, v.w, v.h).map((l) => l.pts as Pt[]);

describe('strokes of a letter', () => {
  it('draws an x as two straight strokes through the crossing', () => {
    const x = lines(pen('x', 60, 70, [[[8, 8], [50, 60]], [[50, 8], [8, 60]]], 3));
    expect(x).toHaveLength(2);
    for (const l of x) expect(stray(l)).toBeLessThan(2);
  });

  it('draws a thick < with one tip, not a Y', () => {
    const l = lines(pen('<', 80, 60, [[[68, 10], [12, 30], [68, 50]]], 6));
    expect(l).toHaveLength(2);
    for (const leg of l) { expect(Math.min(...leg.map((p) => p[0]))).toBeLessThan(16); expect(stray(leg)).toBeLessThan(2); } // both legs reach the tip, straight
  });

  it('keeps a stem whole where the pen was thin', () => {
    const v = pen('l', 20, 90, [[[10, 6], [10, 84]]], 3);
    for (let y = 40; y < 46; y++) for (let x = 0; x < 20; x++) if (Math.abs(x - 10) > 1) v.alpha[y * 20 + x] = 0;
    expect(glyphLines(widen(v, 3))).toHaveLength(1);
  });
});

describe('signs that are hard to read', () => {
  const body: Pt[] = [[10, 40], [40, 40], [40, 65], [10, 65], [10, 40]];
  const good = (n: number) => pen('ä', 50, 75, [body, [[15, 20]], [[35, 20]]], 3, `g${n}`), bad = (n: number) => pen('ä', 50, 75, [body, [[15, 20], [35, 20]]], 3, `b${n}`);

  it('sees a line where two dots belong, and says nothing about other letters', () => {
    expect(unclear(bad(1))).toBe(true);
    expect(unclear(good(1))).toBe(false);
    expect(unclear(pen('a', 50, 75, [body], 3))).toBe(false);
  });

  it('leaves them out only while two better ones are there', () => {
    expect(readable([good(1), bad(1), good(2)]).map((v) => v.src)).toEqual(['g1', 'g2']);
    expect(readable([good(1), bad(1)])).toHaveLength(2);
  });

  it('asks for a sign only when every written sample is hard to read', () => {
    expect(hardToRead([bad(1), bad(2)])).toEqual(['ä']);
    expect(hardToRead([bad(1), good(1)])).toEqual([]);
  });
});

it('draws £ where a handwriting has none, without asking for it', () => {
  expect(symbolVariants([]).filter((v) => v.key === '£')).toHaveLength(3);
  expect(SYMBOLS['£']).toBeDefined();
  expect(SCHOOL.has('£')).toBe(false);
});

describe('thinning', () => {
  it('keeps a stroke at every slant and width', () => {
    for (let deg = 0; deg < 180; deg += 7.5) for (const wide of [3, 4, 5, 6, 8]) for (const off of [0, 0.25, 0.5]) {
      const w = 90, bin = new Uint8Array(w * w), c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
        const t = Math.max(-30, Math.min(30, (x - 45 - off) * c + (y - 45) * s));
        if (Math.hypot(x - 45 - off - t * c, y - 45 - t * s) <= wide / 2) bin[y * w + x] = 1;
      }
      const at = [...zhangSuen(bin, w, w)].flatMap((v, i) => (v ? [(i % w - 45) * c + (Math.floor(i / w) - 45) * s] : []));
      expect(Math.max(...at) - Math.min(...at), `${deg} Grad, ${wide} px`).toBeGreaterThan(48);
    }
  });
});

describe('made samples are checked', () => {
  const bow = (x: number, y: number, rx: number, ry: number, from: number, to: number): Pt[] => Array.from({ length: 25 }, (_, i) => { const a = from + ((to - from) * i) / 24; return [x + rx * Math.cos(a), y + ry * Math.sin(a)]; });
  const o = (rx = 20, ry = 25, r = 2.5, more: Pt[][] = []) => pen('o', 100, 130, [bow(45, 100, rx, ry, 0, 2 * Math.PI), ...more], r);
  const good = o(), why = (v: Variant, plan = {}, model = good) => judge(v, model, 50, 5, plan).why;
  const l = pen('l', 60, 130, [[[30, 30], [30, 126]]], 2.5), dots = (a: Pt, b: Pt, ra = 3.5, rb = 3.5) => {
    const v = o(), p = pen('', 100, 130, [[a]], ra), q = pen('', 100, 130, [[b]], rb);
    return { ...v, key: 'ö', alpha: v.alpha.map((x, i) => Math.max(x, p.alpha[i], q.alpha[i])) };
  };
  it('lets a slightly different letter pass', () => {
    expect(why(o(21, 24.5))).toBe('');
    expect(why(dots([37, 62], [53, 62]), { marks: 2 })).toBe('');
  });
  it('throws bad ones away', () => {
    expect(why(o(20, 15))).toBe('Größe');
    expect(why(o(20, 25, 5))).toBe('Strichdicke');
    expect(why(o(20, 25, 2.5, [bow(82, 100, 10, 12, 0, 2 * Math.PI)]))).not.toBe(''); // a flourish
    expect(why(pen('o', 100, 130, [bow(45, 100, 20, 25, 0, 4.6)], 2.5))).toBe('Schlaufe zu'); // not closed: a c
    expect(why(pen('l', 60, 130, [[[30, 30], [38, 55], [22, 75], [38, 95], [22, 110], [30, 126]]], 2.5), {}, l)).not.toBe(''); // shaky
    expect(why(dots([37, 72], [53, 72]), { marks: 2 })).not.toBe(''); // on the letter
    expect(why(dots([37, 20], [53, 20]), { marks: 2 })).toBe('zu weit weg');
    expect(why(dots([37, 60], [53, 60], 3, 6), { marks: 2 })).toBe('Punkte ungleich');
  });
  it('starts from the usual sample, not from a slip', () => {
    const slip = o(33, 20);
    expect(finest([slip, o(), o(21, 25), o(19, 25)], 50).at(-1)).toBe(slip);
  });
  it('makes two that differ and both pass', () => {
    const h = hand([good, l]), a = better(good, 0, h)!, b = better(good, 1, h)!;
    expect(a.src).toBe('derived:more:o:0');
    for (const v of [a, b]) expect(judge(v, good, h.xh, h.pen).why).toBe('');
    expect(Math.abs(a.w - b.w) + Math.abs(a.h - b.h)).toBeGreaterThan(1);
  });
});
