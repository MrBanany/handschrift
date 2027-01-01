import { describe, expect, it } from 'vitest';
import { inkStrokes } from '../src/export/goodnotes';
import type { GlyphMeta } from '../src/glyphstore/types';
import { clean } from '../src/renderer/clean';
import { figurSpec, figurText, planFigur, type FigurPlan } from '../src/renderer/figur';
import { layout } from '../src/renderer/layout';
import { decodePlot } from '../src/renderer/plot';

const opts = { width: 180, xh: 2.6, lineH: 8.7, maxRows: 28, measure: (t: string, size: number) => [...t].length * 0.95 * 2.6 * size };
const plan = (spec: string) => planFigur(spec, opts);
const texts = (p: FigurPlan) => p.labels.map((l) => l.text).join(' ');
const len = ([p, q]: [[number, number], [number, number]]) => Math.hypot(p[0] - q[0], p[1] - q[1]);

const GOOD = [
  'dreieck a=5 b=4 c=3', 'dreieck a = 5 cm, b = 4 cm, c = 3 cm', 'dreieck b=5 c=7 alpha=40°', 'Dreieck c=6 \\alpha=50^\\circ \\beta=60^\\circ', 'dreieck a=4 b=7 beta=90°', 'dreieck rechter Winkel bei C a=3 b=4 c=? h',
  'rechtwinkliges Dreieck a=x b=5', 'dreieck a=7 b=3 c=5 h', 'dreieck g=6 h=4', 'dreieck gleichseitig a=4 cm h=?', 'dreieck gleichschenklig a=5 c=3', 'dreieck', 'dreieck alpha=30 beta=120 c=4 gamma=?', 'dreieck a=100 b=100 c=4', 'dreieck c=5 h_c=3 b=4', 'dreieck a=5 b=6 c=7 h_a=?',
  'rechteck a=6 b=4', 'rechteck a=2,5 cm b=1,5 cm d=?', 'rechteck a=x b=2x', 'quadrat a=4', 'parallelogramm a=6 b=4 alpha=60° h=?', 'parallelogramm a=5 h=3', 'raute e=8 f=6', 'trapez a=8 c=5 h=3,5', 'trapez a=8 b=4 c=4 d=5', 'trapez gleichschenklig a=8 c=4 b=3 h=?', 'kreis r=3', 'kreis d=6 cm',
  'quader a b c', 'quader a=5 b=3 c=4', 'quader a=5 b=3 h=4', 'würfel a=3', 'zylinder r=2,5 h=6', 'zylinder d=4 h=10', 'kegel r=3 h=5 s=?', 'kegel r=3 s=5', 'pyramide a=4 h=6', 'pyramide a=6 h=2', 'pyramide a=4 b=3 h=5 s=?', 'pyramide a=4 h=6 h_a=?', 'kugel r=2', 'kugel d=x',
  "strahlensatz ZA=3 AA'=2 AB=4 A'B'=?", "strahlensatz ZA=3 ZA'=5 AB=2 A'B'=x ZB=2,5", "strahlensatz ZA ZB AB A'B'",
  'zahlenstrahl -3..5', 'zahlenstrahl -3..5 A=-1,5 B=2 [1;4[', 'zahlenstrahl x>=2', 'zahlenstrahl -10..10 -2 < x <= 7', 'zahlenstrahl 0..1 punkte 1/4; 0,5; 3/4', 'zahlenstrahl ]-∞;3]',
];

describe('figur', () => {
  it.each(GOOD)('%s: fits, and no label stands on a line or on another label', (spec) => {
    const p = plan(spec)!;
    expect(p).not.toBeNull();
    expect(p.width).toBeLessThanOrEqual(opts.width);
    expect(p.rows).toBeLessThanOrEqual(12);
    const all = [...p.edges, ...p.ticks, ...p.axes, ...p.curves.flatMap((c) => c.slice(1).map((q, i): [[number, number], [number, number]] => [c[i], q]))];
    expect(all.flat(2).every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    const boxes = p.labels.map((l) => [l.x, l.y - 1 * l.size * 2.6, l.x + opts.measure(l.text, l.size), l.y]);
    boxes.forEach(([x0, y0, x1, y1], i) => {
      for (const [a, b] of all) for (let t = 0; t <= 20; t++) { const x = a[0] + ((b[0] - a[0]) * t) / 20, y = a[1] + ((b[1] - a[1]) * t) / 20; expect(x > x0 && x < x1 && y > y0 && y < y1, p.labels[i].text).toBe(false); }
      for (const d of boxes.slice(i + 1)) expect(x0 < d[2] && d[0] < x1 && y0 < d[3] && d[1] < y1, p.labels[i].text).toBe(false);
    });
  });
  it('draws to scale', () => {
    const [a, b, c] = plan('dreieck a=5 b=4 c=3')!.edges.map(len);
    expect(a / c).toBeCloseTo(5 / 3); expect(b / c).toBeCloseTo(4 / 3);
    expect(len(plan('dreieck a=5 cm b=4 cm c=3 cm')!.edges[0])).toBeCloseTo(50); // a ruler agrees
    const sws = plan('dreieck b=5 c=7 alpha=40°')!.edges.map(len);
    expect(sws[0] / sws[2]).toBeCloseTo(Math.sqrt(25 + 49 - 70 * Math.cos((40 * Math.PI) / 180)) / 7);
    const asa = plan('dreieck c=6 alpha=50° beta=60°')!.edges.map(len);
    expect(asa[0] / asa[2]).toBeCloseTo(Math.sin((50 * Math.PI) / 180) / Math.sin((70 * Math.PI) / 180));
    const mixed = plan('rechteck a=50 cm b=1 m')!.edges.map(len);
    expect(mixed[1] / mixed[0]).toBeCloseTo(2);
  });
  it('labels with what was given', () => {
    const t = texts(plan('dreieck a=2.5 cm b=x c=? alpha=40°')!);
    for (const s of ['A', 'B', 'C', '2,5', 'cm', 'x', '?', '40°']) expect(t).toContain(s);
  });
  it('draws nothing for what is impossible, contradictory or unknown', () => {
    for (const bad of ['', 'dreieck a=10 b=2 c=3', 'dreieck a=5 b=4 c=3 alpha=40°', 'dreieck alpha=100° beta=90°', 'dreieck a=-3 b=4 c=5', 'dreieck a=0', 'rechteck a=3 b=4 d=9', 'kegel r=5 s=3', 'siebeneck a=3', 'rechteck a=3 q=7', 'kreis r=2 d=9', 'zahlenstrahl 5..-3', 'dreieck banane a=3', 'parallelogramm b=3 h=5', "strahlensatz ZA=3 ZA'=6 AB=2 A'B'=9"])
      expect(plan(bad), bad).toBeNull();
    expect(figurText('dreieck a=10 cm b=2 alpha=40^\\circ')).toBe('Skizze: Dreieck, a = 10 cm, b = 2, α = 40°');
  });
  it('comes through clean() as one token on its own line, brackets of an interval too', () => {
    const lines = clean('a) Skizze:\n[[figur: zahlenstrahl -3..5 [1;3]]]\nFertig [[Ethanol]] **x**', () => true).split('\n');
    expect(lines).toHaveLength(3);
    expect(figurSpec(decodePlot(lines[1])!)).toBe('zahlenstrahl -3..5 [1;3]');
    expect(figurSpec('x^2,-3..3')).toBeNull();
  });
  const pages = (src: string) => {
    const text = clean(src, () => true), glyph = (key: string): GlyphMeta => ({ src: `${key}-0`, key, w: 60, h: 120, baseline: 100, strokeW: 5 } as GlyphMeta);
    const lib = new Map([...new Set([...text, ...'ABCDSkizze=?'])].filter((c) => !/[\s\u0001-\u001f]/.test(c)).map((c) => [c, [glyph(c)]]));
    return layout(text, lib, { xh: 2.6, lineH: 8.7, margin: 15, pageW: 210, pageH: 297, hasty: 0.3, seed: 7, bridges: false }).pages;
  };
  it('reaches the page and the GoodNotes ink as pen strokes, the next line below it', () => {
    const [p] = pages('a) Skizze\n[[figur: quader a=5 b=3 c=4]]\nDanach');
    const ink = inkStrokes({ ...p, glyphs: [] }, () => { throw new Error('no glyphs'); });
    expect(ink.length).toBeGreaterThan(9 + 6); // nine edges in sight, three hidden ones in dashes
    const ys = ink.flatMap((k) => k.pts.map((q) => q[1]));
    const base = p.glyphs.map((g) => g.m[3] * 100 + g.m[5]);
    expect(Math.min(...ys)).toBeGreaterThan(base[0]);
    expect(Math.max(...base)).toBeGreaterThan(Math.max(...ys));
  });
  it('moves to the next page together with its line, and writes words instead of code if it cannot be drawn', () => {
    const two = pages(`${'Zeile\n'.repeat(24)}Qa\n[[figur: dreieck a=5 b=4 c=3]]`);
    expect(two).toHaveLength(2);
    expect(two[0].connectors).toHaveLength(0);
    expect(two[1].glyphs.some((g) => g.g.key === 'Q')).toBe(true);
    const [bad] = pages('[[figur: dreieck a=9 b=2 c=3]]'), t = bad.glyphs.map((g) => g.g.key).join('');
    expect(t).toContain('Skizze:Dreieck'); expect(t).not.toContain('[');
  });
});
