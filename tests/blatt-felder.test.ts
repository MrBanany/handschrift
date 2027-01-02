import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Variant } from '../src/glyphstore/types';
import type { Raster } from '../src/segmentation/register';
import { detect, type Spot } from '../src/sheet/detect';
import { flatPaper } from '../src/sheet/paper';
import { place, type Pen } from '../src/sheet/place';
import { NAMES, photo, picture, sheetOf, type Want } from './blatt-blaetter';

const over = (a: number, aw: number, b: number, bw: number) => Math.max(0, Math.min(a + aw, b + bw) - Math.max(a, b)) / (Math.max(a + aw, b + bw) - Math.min(a, b));
/** rows -1: squared paper, however many lines are made of it. */
const same = (w: Want, s: Spot, d: number) => w.rows > 0 && !w.maybe ? w.rows === s.rows && over(w.x, w.w, s.x, s.w) > 0.7 && Math.abs(w.y + w.h - s.y - s.h) < d : over(w.x, w.w, s.x, s.w) > (w.maybe ? 0.3 : 0.7) && over(w.y, w.h, s.y, s.h) > (w.maybe ? 0.3 : 0.6) || (w.w < 5 && Math.hypot(w.x + w.w / 2 - s.x - s.w / 2, w.y + w.h / 2 - s.y - s.h / 2) < 1);
function judge(want: Want[], spots: Spot[], d: number) {
  const left = new Set(spots), miss: Want[] = [];
  let must = 0;
  for (const w of want) { const s = [...left].find((q) => same(w, q, d)); if (s) left.delete(s); if (!w.maybe) { must++; if (!s) miss.push(w); } }
  return { must, miss, wrong: [...left] };
}

/** As load.ts does it: cut out, set straight, look again. */
function read(taken: Raster, isPhoto: boolean) {
  let img = (isPhoto && flatPaper(taken)) || taken;
  let found = detect(img, 10);
  if (isPhoto && Math.abs(found.slope) > 0.003) {
    const c = createCanvas(img.width, img.height), o = createCanvas(img.width, img.height), x = o.getContext('2d'), i = c.getContext('2d').createImageData(img.width, img.height);
    i.data.set(img.data); c.getContext('2d').putImageData(i, 0, 0);
    x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.translate(o.width / 2, o.height / 2); x.rotate(-Math.atan(found.slope)); x.drawImage(c, -o.width / 2, -o.height / 2);
    img = { data: x.getImageData(0, 0, o.width, o.height).data as unknown as Uint8ClampedArray, width: o.width, height: o.height }; found = detect(img, 10);
  }
  return { img, found };
}

/** Photos take long: only these two, all of them with BLATT_BILDER. */
const PHOTOS = ['Textaufgaben', 'Karoraster'];

/** BLATT_BILDER=folder: draws what was found (green), missed (red) and made up (orange). */
function show(file: string, img: Raster, spots: Spot[], r: ReturnType<typeof judge>) {
  const dir = process.env.BLATT_BILDER;
  if (!dir) return;
  const c = createCanvas(img.width, img.height), x = c.getContext('2d'), i = x.createImageData(img.width, img.height), o = createCanvas(img.width / 2, img.height / 2), y = o.getContext('2d');
  i.data.set(img.data); x.putImageData(i, 0, 0); x.lineWidth = 5;
  for (const [l, s] of [[spots, '#0a0'], [r.wrong, '#f80'], [r.miss, '#e00']] as const) for (const f of l) { x.strokeStyle = s; x.strokeRect(f.x * 10, f.y * 10, f.w * 10, f.h * 10); }
  y.drawImage(c, 0, 0, o.width, o.height);
  mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/${file}.png`, o.toBuffer('image/png'));
}

/** A handwriting of plain bars. */
const bar = (key: string): Variant => { const w = 20, h = 60, alpha = new Uint8Array(w * h); for (let y = 5; y < 50; y++) alpha.fill(255, y * w + 8, y * w + 12); return { src: key, key, w, h, alpha, baseline: 50, strokeW: 4, entry: null, exit: null } as unknown as Variant; };
const lib = new Map([...'abcdefghijklmnopqrstuvwxyz0123456789<>=+-'].map((c) => [c, [bar(c)]])), by = new Map([...lib.values()].flat().map((v) => [v.src, v]));
const pen: Pen = { lib, get: (s) => by.get(s)!, ink: '#203040', weight: 0, s: { xh: 2.4, lineH: 8, margin: 15, pageW: 210, pageH: 297, hasty: 0, seed: 1 } };

describe('short answers in a field', () => {
  const field = { x: 0, y: 0, w: 30, h: 8, rows: 1 }, n = (t: string) => place(t, field, pen).strokes.length;
  it('">" and "- 3" are not a quote and a list', () => { expect(n('>')).toBe(1); expect(n('> 5')).toBe(2); expect(n('- 3')).toBe(2); expect(n('+ 4')).toBe(2); expect(place('- 3', field, pen).missing).toEqual([]); });
  it('small writing is as thick as a pen', () => { for (const xh of [1.3, 2.4]) { const w = place('abc', field, pen, 1, xh).strokes.map((s) => s.w); expect(Math.min(...w)).toBeGreaterThan(0.34); expect(Math.max(...w)).toBeLessThan(0.7); } });
});

describe('fields of usual school sheets', () => {
  const sum = { pdf: [0, 0, 0], foto: [0, 0, 0] };
  for (const [nr, name] of NAMES.entries()) it(name, async () => {
    const { pdf, want } = await sheetOf(name), page = await picture(pdf), told: string[] = [];
    if (process.env.BLATT_BILDER) { mkdirSync(process.env.BLATT_BILDER, { recursive: true }); writeFileSync(`${process.env.BLATT_BILDER}/w3c-${nr + 1}.pdf`, pdf); }
    for (const kind of process.env.BLATT_BILDER || PHOTOS.includes(name) ? ['pdf', 'foto'] as const : ['pdf'] as const) {
      const { img, found } = read(kind === 'pdf' ? page : await photo(page), kind === 'foto'), r = judge(want, found.spots, kind === 'pdf' ? 1.6 : 3);
      show(`w3c-${nr + 1}-${kind}`, img, found.spots, r);
      [r.must, r.must - r.miss.length, r.wrong.length].forEach((n, i) => { sum[kind][i] += n; });
      told.push(`${kind} ${r.must - r.miss.length}/${r.must} falsch ${r.wrong.length}`);
      if (!process.env.BLATT_MESSEN) expect({ kind, miss: r.miss.length > (kind === 'pdf' ? 0 : 1) && r.miss, wrong: r.wrong.length > (kind === 'pdf' ? 0 : 2) && r.wrong }).toEqual({ kind, miss: false, wrong: false });
    }
    if (process.env.BLATT_BILDER) console.log(`#${nr + 1} ${name}: ${told.join(' | ')}`);
  }, 60_000);
  it('together', () => { if (process.env.BLATT_BILDER) console.log('#Summe', JSON.stringify(sum)); });
});
