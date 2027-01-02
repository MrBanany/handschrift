import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { Variant } from '../src/glyphstore/types';
import { parseAnswers } from '../src/sheet/answers';
import { detect } from '../src/sheet/detect';
import { sheetPdf } from '../src/sheet/pdf';
import { place, roomOf, type Pen } from '../src/sheet/place';
import { sheetPrompt } from '../src/sheet/prompt';
import { MM } from '../src/template/layout';
import { Painter } from './synthetic';

// ---------- finding the places ----------
const rule = (p: Painter, x0: number, x1: number, y: number) => p.line([x0, y], [x1, y], 0.15);
const box = (p: Painter, x: number, y: number, w: number, h: number) => { rule(p, x, x + w, y); rule(p, x, x + w, y + h); p.line([x, y], [x, y + h], 0.15); p.line([x + w, y], [x + w, y + h], 0.15); };
/** Something like a printed word: upright strokes. */
const word = (p: Painter, x: number, y: number, n = 8) => { for (let i = 0; i < n; i++) p.line([x + i * 1.6, y - 2.2], [x + i * 1.6, y], 0.2); };
const spots = (p: Painter) => detect(p.img, MM).spots;

describe('places to write in', () => {
  it('lines below each other are one field, a gap in the text and a dotted line are their own', () => {
    const p = new Painter();
    word(p, 20, 40); rule(p, 36, 70, 40.3); word(p, 74, 40);
    for (let x = 36; x < 76; x += 1.5) p.line([x, 55], [x, 55], 0.2);
    for (const y of [90, 99, 108]) rule(p, 20, 190, y);
    const [gap, dots, block, ...rest] = spots(p);
    expect(rest).toEqual([]);
    expect(gap).toMatchObject({ rows: 1 }); expect(gap.x).toBeCloseTo(36, 0); expect(gap.x + gap.w).toBeCloseTo(70, 0); expect(gap.y + gap.h).toBeCloseTo(40.2, 0);
    expect(dots.rows).toBe(1); expect(dots.w).toBeGreaterThan(36);
    expect(block.rows).toBe(3); expect(block.h / 3).toBeCloseTo(9, 0); expect(block.y + block.h).toBeCloseTo(108, 0);
  });
  it('"a) ___" and "b) ___" stay two fields', () => {
    const p = new Painter();
    for (const y of [60, 69]) { word(p, 20, y, 2); rule(p, 25, 120, y); }
    expect(spots(p).map((s) => s.rows)).toEqual([1, 1]);
  });
  it('leaves underlined words, fraction bars and filled cells alone', () => {
    const p = new Painter();
    word(p, 20, 40, 12); rule(p, 20, 39, 41);
    word(p, 60, 58, 5); rule(p, 59, 68, 59.5); word(p, 60, 63, 5);
    rule(p, 100, 107, 38); rule(p, 100, 107, 39); word(p, 100.4, 41, 5); rule(p, 99, 108, 42); // bold letters joined at the top, underlined
    box(p, 20, 80, 40, 10); box(p, 60, 80, 40, 10); word(p, 23, 87);
    const found = spots(p);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ rows: 0 }); expect(found[0].x).toBeCloseTo(60, 0);
  });
  it('boxes, boxes to tick, and squared paper as one field', () => {
    const p = new Painter();
    box(p, 20, 30, 3.5, 3.5); box(p, 20, 50, 60, 30);
    for (let i = 0; i <= 12; i++) rule(p, 20, 120, 100 + i * 5);
    for (let i = 0; i <= 20; i++) p.line([20 + i * 5, 100], [20 + i * 5, 160], 0.1);
    const [tick, big, grid, ...rest] = spots(p);
    expect(rest).toEqual([]);
    expect(tick.w).toBeLessThan(4); expect(big.h).toBeGreaterThan(28);
    expect(grid.rows).toBe(6); expect(grid.w).toBeGreaterThan(98);
  });
  it('an empty page has none', () => expect(spots(new Painter())).toEqual([]));
});

// ---------- the AI's answer ----------
const read = (t: string) => { const { texts, unsure, complete } = parseAnswers(t); return { t: Object.fromEntries(texts), unsure: [...unsure], complete }; };

describe('answer of the AI', () => {
  it('reads the format it was asked for', () => {
    expect(read('Gern!\n```\nARBEITSBLATT 1\n1| Berlin\n2| $x = 4$\n2| Probe: 8 | 2\n3| [leer]\n4| Rom [?]\nENDE\n```\nViel Erfolg!'))
      .toEqual({ t: { 1: 'Berlin', 2: '$x = 4$\nProbe: 8 | 2', 3: '', 4: 'Rom' }, unsure: [4], complete: true });
  });
  it('copes with what chat apps make of it', () => {
    expect(read('| Nr | Antwort |\n|---|---|\n| 1 | Berlin |\n| **2** | Rom |').t).toEqual({ 1: 'Berlin', 2: 'Rom' });
    expect(read('1: Berlin\n2) Rom').t).toEqual({ 1: 'Berlin', 2: 'Rom' });
    expect(read('ARBEITSBLATT 1 1| Berlin 2| Rom ENDE')).toMatchObject({ t: { 1: 'Berlin', 2: 'Rom' }, complete: true });
    expect(read('{"1": "Berlin", "2": "Rom"}').t).toEqual({ 1: 'Berlin', 2: 'Rom' });
    expect(read('```\n1| eine Zeile\nund noch eine\n```\nFrag ruhig weiter.').t).toEqual({ 1: 'eine Zeile\nund noch eine' });
  });
  it('the whole chat: the example in the prompt does not count, the last answer does', () => {
    const ask = sheetPrompt([{ nr: 1, page: 1, room: 'höchstens 9 Zeichen' }]);
    expect(read(`${ask}\n1| falsch\nENDE\nNoch einmal:\n1| richtig\nENDE`).t).toEqual({ 1: 'richtig' });
    expect(read(ask).t).toEqual({});
  });
  it('an answer cut off is not complete, nonsense is nothing, a flood has an end', () => {
    expect(read('1| Berlin\n2| Ro').complete).toBe(false);
    expect(read('Ich sehe das Blatt nicht.').t).toEqual({});
    expect(read(`1| ${'x'.repeat(500_000)}`).t[1].length).toBeLessThanOrEqual(2000);
  });
});

it('the prompt says what fits, equal fields in one row', () => {
  const t = sheetPrompt([1, 2, 3].map((nr) => ({ nr, page: 1, room: 'höchstens 9 Zeichen' })).concat({ nr: 4, page: 2, room: '3 Zeilen, höchstens 20 Wörter' }));
  expect(t).toContain('1-3: Blattseite 1, höchstens 9 Zeichen\n4: Blattseite 2, 3 Zeilen, höchstens 20 Wörter\n');
});

// ---------- writing into a field ----------
const bar = (key: string): Variant => {
  const w = 20, h = 60, alpha = new Uint8Array(w * h);
  for (let y = 5; y < 50; y++) for (let x = 8; x < 12; x++) alpha[y * w + x] = 255;
  return { src: key, key, w, h, alpha, baseline: 50, strokeW: 4, entry: null, exit: null } as unknown as Variant;
};
const lib = new Map([...'abcdefghijklmnopqrstuvwxyzDB'].map((c) => [c, [bar(c)]])), by = new Map([...lib.values()].flat().map((v) => [v.src, v]));
const pen: Pen = { lib, get: (s) => by.get(s)!, ink: '#203040', weight: 1, s: { xh: 2.4, lineH: 8, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 } };
const inside = (strokes: { pts: [number, number][] }[], w: number, h: number) => strokes.every((s) => s.pts.every(([x, y]) => x >= 0 && x <= w && y >= -1 && y <= h + 2.6));

describe('writing into a field', () => {
  const line = { x: 0, y: 0, w: 40, h: 8, rows: 1 };
  it('stands on the line', () => {
    const r = place('abc', line, pen);
    expect(r.fits).toBe(true); expect(r.strokes).toHaveLength(3); expect(inside(r.strokes, 40, 8)).toBe(true);
    for (const s of r.strokes) expect(Math.abs(Math.max(...s.pts.map((p) => p[1])) - 8)).toBeLessThan(1);
  });
  it('wraps over several lines and gets smaller before it gives up', () => {
    const text = 'aber das geht auch noch in die zweite und die dritte zeile', r = place(text, { ...line, w: 60, h: 24, rows: 3 }, pen);
    expect(r.fits).toBe(true); expect(inside(r.strokes, 60, 24)).toBe(true);
    const small = place('abcdefghijklmnop', { ...line, w: place('abcdefghijklmnop', { ...line, w: 200 }, pen).strokes.at(-1)!.pts[0][0] * 0.75 }, pen);
    expect(small.fits).toBe(true); expect(small.xh).toBeLessThan(2.4);
  });
  it('says so when it does not fit, and writes nothing over the edge', () => {
    for (const f of [line, { ...line, h: 24, rows: 3 }, { ...line, h: 20, rows: 0 }]) expect(place('ein langer text '.repeat(40), f, pen)).toMatchObject({ fits: false, strokes: [] });
    expect(place('donaudampfschifffahrtsgesellschaft', { ...line, w: 12 }, pen).fits).toBe(false);
  });
  it('a box without lines: inside it; missing characters are named', () => {
    const r = place('ab\ncd', { ...line, h: 25, rows: 0 }, pen);
    expect(r.fits).toBe(true); expect(r.strokes.every((s) => s.pts.every(([x, y]) => x > 0 && x < 40 && y > 0 && y < 25))).toBe(true);
    expect(place('a7', line, pen).missing).toEqual(['7']);
  });
  it('what the prompt promises does fit', () => {
    const n = Number(/(\d+) Zeichen/.exec(roomOf(pen)(line))![1]);
    expect(place('abcdefghijklmnopqrstuvwxyz'.repeat(3).slice(0, n), line, pen).fits).toBe(true);
  });
});

// ---------- the finished PDF ----------
it('draws on the page as it is shown, also on a turned one', async () => {
  for (const turn of [0, 90, 180, 270]) {
    const doc = await PDFDocument.create(), page = doc.addPage([600, 800]);
    page.drawText('Aufgabe'); page.setRotation(degrees(turn));
    const [w, h] = turn % 180 ? [800, 600] : [600, 800], mm = 25.4 / 72;
    const out = await sheetPdf(new Blob([(await doc.save({ useObjectStreams: false })) as BlobPart]), [{ w: w * mm, h: h * mm, picture: new Blob(), strokes: [{ pts: [[10 * mm, 20 * mm], [30 * mm, 20 * mm]], w: 0.3 }] }], '#203040');
    const back = (await PDFDocument.load(await out.arrayBuffer())).getPages()[0];
    expect(back.getRotation().angle).toBe(turn); expect(back.node.Contents()).toBeDefined();
    const { decodePDFRawStream, PDFArray, PDFRawStream } = await import('pdf-lib');
    const all = back.node.Contents() as InstanceType<typeof PDFArray>, text = all.asArray().map((r) => new TextDecoder().decode(decodePDFRawStream(back.doc.context.lookup(r) as InstanceType<typeof PDFRawStream>).decode())).join('\n');
    const [, x, y] = /([\d.]+) ([\d.]+) m\n/.exec(text)!.map(Number);
    const want = { 0: [10, 780], 90: [20, 10], 180: [590, 20], 270: [580, 790] }[turn]!;
    expect(x).toBeCloseTo(want[0], 1); expect(y).toBeCloseTo(want[1], 1);
  }
});
