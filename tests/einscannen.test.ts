import { describe, expect, it } from 'vitest';
import type { Variant } from '../src/glyphstore/types';
import { sift } from '../src/import/ergebnis';
import { blurOf, evened, straighten, turned } from '../src/import/foto';
import type { Word } from '../src/scan/page';
import { spread } from '../src/scan/bilder';
import { bestLine, learnStyle } from '../src/scan/stil';
import { mergeStyles } from '../src/segmentation/style';
import { extractPage } from '../src/segmentation/extract';
import { flatten, locate, lum, type Raster } from '../src/segmentation/register';
import { GUIDES, MM, PAGE, TEMPLATE_PAGES } from '../src/template/layout';
import { filledPage, rotation, warp } from './photo';
import { Painter, blankPage, writeU } from './synthetic';

const W = PAGE.w * MM, H = PAGE.h * MM;
/** Every pixel changed: [x, y, brightness] -> brightness. */
const map = (img: Raster, f: (x: number, y: number, v: number) => number): Raster => {
  const data = new Uint8ClampedArray(img.data);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const o = (y * img.width + x) * 4; data.fill(f(x, y, lum(data, o)), o, o + 3); }
  return { ...img, data };
};
const keys = (r: ReturnType<typeof extractPage>) => r.variants.map((v) => v.src);
const size = (r: ReturnType<typeof extractPage>) => r.variants.map((v) => [v.w, v.h, v.baseline]);

describe('Vorlage vom Foto', () => {
  const base = filledPage(0, 40), ref = extractPage(base);

  it('ein Schatten quer über die Buchstaben ändert sie nicht', () => {
    const r = extractPage(map(base, (x, y, v) => v * (0.9 - 0.45 / (1 + Math.exp((900 + 0.3 * x - y) / 5)))));
    expect(keys(r)).toEqual(keys(ref));
    size(r).forEach((s, i) => s.forEach((v, k) => expect(Math.abs(v - size(ref)[i][k])).toBeLessThan(6)));
  }, 60_000);

  it('blasser Stift: alle Buchstaben, aber keine aus den gedruckten Linien', () => {
    const r = extractPage(map(base, (_, y, v) => (v < 60 && y > 200 && y < 2780 ? 140 : v) * 0.9)); // the corner marks stay black
    expect(keys(r)).toEqual(keys(ref));
  }, 60_000);

  it('fast leere Seite: aus den gedruckten Linien werden keine Buchstaben', () => {
    for (const light of [1, 0.9]) for (const n of [0, 2]) {
      const p = blankPage(0), boxes = TEMPLATE_PAGES[0].slice(0, n);
      for (const b of boxes) writeU(p, b);
      expect(keys(extractPage(map(p.img, (_, __, v) => v * light)))).toEqual(boxes.map((b) => b.id));
    }
  }, 60_000);

  it('gewelltes Papier: die Grundlinie bleibt an der gedruckten Linie', () => {
    const bent: Raster = { ...base, data: new Uint8ClampedArray(base.data.length).fill(255) };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.round(y + 15 * Math.sin((x / W) * 5.5 + 0.6)); if (v >= 0 && v < H) { const o = (y * W + x) * 4, p = (v * W + x) * 4; bent.data[o] = bent.data[o + 1] = bent.data[o + 2] = 0.9 * base.data[p]; } }
    const r = extractPage(bent);
    expect(keys(r)).toEqual(keys(ref));
    r.variants.forEach((v, i) => expect(Math.abs(v.baseline - ref.variants[i].baseline)).toBeLessThan(4));
  }, 60_000);

  it('blasser Stift mit hartem Schatten: danach überall dunkel genug, das Papier bleibt leer', () => {
    const w = 300, h = 200, pen = (x: number, y: number) => x % 50 > 22 && x % 50 < 27 && y > 20 && y < 180, even = evened(map({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h }, (x, y) => (x + y < 250 ? 95 : 210) * (pen(x, y) ? 0.72 : 1) + ((x * 7 + y * 13) % 5)));
    let ink = 0, dirt = 0, all = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dark = 255 - even.data[(y * w + x) * 4] > 75, core = pen(x - 1, y) && pen(x + 1, y); if (core) { all++; if (dark) ink++; } else if (dark && Math.abs((x % 50) - 24.5) > 6) dirt++; }
    expect(ink / all).toBeGreaterThan(0.97);
    expect(dirt).toBeLessThan(200); // the rim of the shadow at most
  });

  it('unscharfe Fotos werden abgelehnt, scharfe nicht', () => {
    const flat = flatten(base);
    expect(blurOf(flat, locate(flat).T)).toBeLessThan(0.15);
    const smear = (img: Raster, step: number) => map(img, (x, y) => { let n = 0; for (let k = -5; k <= 5; k++) n += img.data[Math.max(0, Math.min(W * H - 1, y * W + x + k * step)) * 4]; return n / 11; }); // 1 mm
    const soft = smear(smear(map(base, (_, __, v) => 0.9 * v), 1), W);
    expect(() => extractPage(soft)).toThrow('unscharf');
  }, 60_000);

  it('am Kästchenrand abgeschnitten gilt als zweifelhaft', () => {
    const b = TEMPLATE_PAGES[0][0], p = new Painter();
    p.img = filledPage(0, 6);
    p.line([b.x + 8, b.y + GUIDES.base], [b.x + b.w + 4, b.y + GUIDES.base - 3], 0.3);
    expect([...extractPage(p.img).doubt]).toContain(b.id);
    expect(ref.doubt.size).toBe(0);
  });

  it('Zweifelhaftes fällt weg, wenn es dasselbe Zeichen gut gibt, sonst wird gefragt', () => {
    const [a, b, c] = [{ src: '1', key: 'a' }, { src: '2', key: 'a' }, { src: '3', key: 'b' }] as never[];
    const r = sift([a, b, c], new Set(['2', '3']), new Set());
    expect(r.keep).toEqual([a, c]);
    expect(r.ask).toEqual([c]);
    expect(sift([c], new Set(['3']), new Set(['b'])).keep).toEqual([]);
  });
});

describe('Notizen vom Foto', () => {
  const page = new Painter([10, 0, 0, 0, 10, 0], 1400, 1980);
  for (let n = 0; n < 14; n++) for (let i = 0; i < 40; i++) if (i % 6) page.line([14 + i * 2.7, 20 + n * 10], [14.6 + i * 2.7, 17.4 + n * 10], 0.2);
  /** How far the feet of the strokes of one line lie apart, px. */
  const spreadOf = (img: Raster) => {
    const rows = new Float64Array(img.height);
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x += 2) if (img.data[(y * img.width + x) * 4] < 130) rows[y]++;
    let full = 0; for (const v of rows) if (v > 2) full++;
    return full / 14;
  };
  it('schief und quer aufgenommen: die Zeilen liegen danach waagerecht', () => {
    const level = spreadOf(page.img), tilted = warp(page.img, 1400, 1980, rotation(8, 1400, 1980, 0.9));
    expect(spreadOf(tilted)).toBeGreaterThan(2 * level);
    for (const img of [tilted, turned(tilted, 1)]) expect(spreadOf([...straighten(img)].at(-1)!)).toBeLessThan(1.3 * level);
  }, 60_000);
  it('vier Vierteldrehungen sind keine', () => {
    let t = tiny; for (let i = 0; i < 4; i++) t = turned(t, 1);
    expect([...t.data]).toEqual([...tiny.data]);
    expect([...turned(tiny, 2).data]).toEqual([...turned(turned(tiny, 1), 1).data]);
  });
  const tiny: Raster = { width: 3, height: 2, data: Uint8ClampedArray.from({ length: 24 }, (_, i) => i) };
  it('bis drei Seiten ein Bild je Seite, danach zwei Seiten je Bild', () => {
    expect(spread(3)).toEqual([[1], [2], [3]]);
    expect(spread(5)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe('Schreibstil aus den Seiten', () => {
  // 10 px je mm: kleine Buchstaben 3 mm, Zeilen 8 mm, Rand 21 mm, Wortabstand 1,2 mal so groß wie die kleinen Buchstaben, Stift 0,34 mm
  const words: Word[] = [];
  for (let line = 0, nr = 0; line < 8; line++) for (let i = 0, x = 210; i < 5; i++, x += 120 + 36) {
    words.push({ text: [...'haus'], page: 1, line, nr: nr++, x: x - 2, y: 300 + 80 * line - 45, w: 124, h: 64, alpha: new Uint8Array(124 * 64).fill(200), mid: 30, slope: 0, xh: 30, shear: 0, ink: [{ w: 3.4, pts: Array.from({ length: 30 }, (_, k): [number, number] => [k, k]) }] });
  }
  const v = (key: string): Variant => ({ src: `t-${key}`, key, w: 40, h: 50, alpha: new Uint8Array(2000).fill(255), baseline: 50, strokeW: 5, entry: null, exit: null }) as Variant, vs = [...'haus'].map(v);

  it('Größe, Zeilenabstand, Rand, Wortabstand und Stift stimmen', () => {
    const s = learnStyle(words, new Map([[1, { mm: 10, sure: true }]]), vs);
    expect(s.xh).toBeCloseTo(3, 1); expect(s.lineH).toBeCloseTo(8, 1); expect(s.margin).toBeCloseTo(20, 1); expect(s.pen).toBeCloseTo(0.34, 2);
    expect(Math.abs(s.wordGap! - 1.2)).toBeLessThan(0.1); expect(s.letterGap).toBeGreaterThan(0);
  });

  it('Foto ohne Blattrand: nur die Abstände, keine geratene Größe', () => {
    const s = learnStyle(words.map(({ ink: _, ...w }) => w), new Map([[1, { mm: 10, sure: false }]]), vs);
    expect([s.xh, s.lineH, s.margin, s.pen]).toEqual([undefined, undefined, undefined, undefined]);
    expect(s.wordGap).toBeGreaterThan(1);
  });

  it('weitere Seiten ergänzen Rand und Stift, alte Stile ohne beides bleiben gültig', () => {
    const old = { xh: 3, lineH: 8, lines: 10 };
    expect(mergeStyles(old, { ...old, margin: 20, pen: 0.3 })).toMatchObject({ margin: 20, pen: 0.3, lines: 20 });
    expect(mergeStyles({ ...old, margin: 10, pen: 0.4 }, { ...old, margin: 20, pen: 0.3 })).toMatchObject({ margin: 15 });
  });

  it('die Vergleichszeile nimmt nur Wörter, die die App auch schreiben kann', () => {
    const sheets = new Map([[1, { mm: 10, sure: true }]]);
    expect(bestLine(words, sheets, vs)!.text).toBe('haus haus haus haus haus');
    expect(bestLine(words, sheets, vs.slice(1))).toBeNull();
  });
});
