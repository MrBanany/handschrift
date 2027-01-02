import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PDFDocument, PDFName, PDFNumber, PDFBool, StandardFonts, degrees, rgb } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import type { Raster } from '../src/segmentation/register';
import { detect, type Spot } from '../src/sheet/detect';
import { formOf, withForm } from '../src/sheet/formular';
import { sheetPdf } from '../src/sheet/pdf';
import { picture } from './blatt-blaetter';

const PT = 72 / 25.4, H = 297, RED = rgb(1, 0.6, 0.6), box = (x: number, y: number, width: number, height: number) => ({ x: x * PT, y: (H - y - height) * PT, width: width * PT, height: height * PT });
const plain = { borderWidth: 0, borderColor: undefined, backgroundColor: undefined }, framed = { borderWidth: 1, borderColor: rgb(0, 0, 0), backgroundColor: rgb(1, 1, 1) };

/** A form as teachers and firms make them: lines and boxes with fields over them, some filled in, some locked, some hidden. */
async function sheet() {
  const doc = await PDFDocument.create(), page = doc.addPage([210 * PT, H * PT]), font = await doc.embedFont(StandardFonts.Helvetica), form = doc.getForm();
  const t = (s: string, x: number, y: number) => page.drawText(s, { x: x * PT, y: (H - y) * PT, size: 11, font });
  const line = (x0: number, x1: number, y: number) => page.drawLine({ start: { x: x0 * PT, y: (H - y) * PT }, end: { x: x1 * PT, y: (H - y) * PT }, thickness: 0.6 });
  const text = (name: string, at: [number, number, number, number], look: object = plain) => { const f = form.createTextField(name); f.addToPage(page, { ...box(...at), ...look }); return f; };
  t('Name:', 20, 30); line(35, 100, 31); text('name', [35, 26, 65, 5]);
  t('Klasse:', 110, 30); line(126, 150, 31); const k = text('klasse', [126, 26, 24, 5]); k.setText('9b');
  t('1. Nenne den Betrieb.', 20, 50); text('betrieb', [20, 54, 120, 9], framed);
  t('2. Beschreibe einen Tag.', 20, 75); for (let i = 1; i < 5; i++) line(20, 190, 76 + 9 * i); text('tag', [20, 76, 170, 36.5]).enableMultiline();
  t('3. Kreuze an.', 20, 128); ['a', 'b', 'c'].forEach((n, i) => { const c = form.createCheckBox(n); c.addToPage(page, { ...box(20, 132 + 8 * i, 4, 4), ...framed }); if (n === 'b') c.check(); t(`Antwort ${n}`, 27, 135.5 + 8 * i); });
  const g = form.createRadioGroup('ja'); g.addOptionToPage('ja', page, { ...box(80, 132, 4, 4), ...framed }); g.addOptionToPage('nein', page, { ...box(100, 132, 4, 4), ...framed }); t('ja', 86, 135.5); t('nein', 106, 135.5);
  t('4. Farbe:', 20, 170); const d = form.createDropdown('farbe'); d.addOptions(['rot', 'blau']); d.addToPage(page, { ...box(45, 164, 50, 8), ...framed });
  t('5. Nummer:', 20, 185); const lock = text('nummer', [45, 179, 50, 8], framed); lock.enableReadOnly();
  text('geheim', [120, 179, 50, 8], { ...framed, hidden: true }).setText('versteckt');
  t('6. Ohne Formularfeld:', 20, 205); line(65, 150, 206);
  return doc;
}
const open = async (pdf: Uint8Array) => (await getDocument({ data: pdf.slice(), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/', verbosity: 0 }).promise).getPage(1);
async function read(doc: PDFDocument) { const pdf = await doc.save(), img = await picture(pdf), page = await open(pdf), k = img.width / (page.getViewport({ scale: 25.4 / 72 }).width); return { pdf, img, k, w: img.width / k, h: img.height / k, form: await formOf(page), found: detect(img, k) }; }
const at = (spots: Spot[], x: number, y: number) => spots.filter((s) => x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h);
/** How much of a stroke in this blue can be seen along a line from a to b (mm). */
function seen(img: Raster, k: number, x0: number, x1: number, y: number) { let n = 0, all = 0; for (let x = Math.ceil(x0 * k); x < x1 * k; x++, all++) { const p = (Math.round(y * k) * img.width + x) * 4; if (img.data[p + 2] - img.data[p] > 100) n++; } return n / all; }
const finish = async (pdf: Uint8Array, w: number, h: number, lines: [number, number, number][]) => new Uint8Array(await (await sheetPdf(new Blob([pdf as BlobPart]), [{ w, h, picture: new Blob(), strokes: lines.map(([x0, x1, y]) => ({ pts: [[x0, y], [x1, y]], w: 0.5 })) }], '#0000ff')).arrayBuffer());
function show(name: string, img: Raster, spots: Spot[] = [], k = 10) {
  const dir = process.env.BLATT_BILDER;
  if (!dir) return;
  const c = createCanvas(img.width, img.height), x = c.getContext('2d'), i = x.createImageData(img.width, img.height);
  i.data.set(img.data); x.putImageData(i, 0, 0); x.lineWidth = 4; x.strokeStyle = '#0a0';
  for (const s of spots) { x.strokeRect(s.x * k, s.y * k, s.w * k, s.h * k); x.fillStyle = '#0a0'; x.font = '30px sans-serif'; x.fillText(String(s.rows), s.x * k + 4, s.y * k + 28); }
  mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/${name}.png`, c.toBuffer('image/png'));
}

describe('PDFs with form fields', () => {
  it('takes the empty fields as they are and looks for the rest itself', async () => {
    const { img, k, form, found } = await read(await sheet()), { spots } = withForm(found, form);
    show('felder', img, spots, k);
    const one = (x: number, y: number) => { const s = at(spots, x, y); expect(s, `${x} ${y}`).toHaveLength(1); return s[0]; };
    const name = one(60, 29); expect(name.rows).toBe(1); expect(name.x).toBeCloseTo(35, 0); expect(name.w).toBeCloseTo(65, 0); expect(name.y + name.h).toBeCloseTo(31, 0); expect(name.h).toBeGreaterThan(6);
    expect(one(60, 58)).toMatchObject({ rows: 0 }); expect(one(60, 58).h).toBeCloseTo(9, 0);
    const day = one(60, 100); expect(day.rows).toBe(4); expect(day.y + day.h).toBeCloseTo(112, 0);
    for (const [x, y] of [[22, 134], [22, 150], [82, 134], [102, 134]]) expect(one(x, y).w).toBeCloseTo(4, 0);
    expect(one(60, 168).choice).toEqual(['rot', 'blau']);
    expect(one(100, 203).rows).toBe(1); // found in the picture
    for (const [x, y] of [[140, 29], [22, 142], [60, 183], [140, 183]]) expect(at(spots, x, y), `${x} ${y}`).toEqual([]); // filled in, locked, hidden
    expect(spots).toHaveLength(9);
  }, 30000);

  it('no field covers the handwriting, what was filled in stays', async () => {
    const doc = await sheet(), { pdf, w, h } = await read(doc), lines: [number, number, number][] = [[40, 90, 29], [25, 130, 58], [25, 180, 90], [50, 90, 168]];
    const out = await finish(pdf, w, h, lines), img = await picture(out), k = img.width / w;
    show('fertig', img);
    for (const l of lines) expect(seen(img, k, ...l), String(l)).toBeGreaterThan(0.95);
    const dark = (i: Raster, x: number, y: number, ww: number, hh: number) => { let n = 0; for (let b = Math.round(y * k); b < (y + hh) * k; b++) for (let a = Math.round(x * k); a < (x + ww) * k; a++) if (i.data[(b * i.width + a) * 4] < 110) n++; return n; };
    const before = await picture(pdf);
    for (const a of [[127, 26.5, 22, 4], [20, 140, 4, 4], [45, 179, 50, 8]] as const) { expect(dark(before, ...a)).toBeGreaterThan(20); expect(dark(img, ...a) / dark(before, ...a)).toBeCloseTo(1, 1); }
    expect(dark(img, 120, 179, 50, 8)).toBe(0); // hidden stays hidden
    const back = await PDFDocument.load(out); expect(back.catalog.get(PDFName.of('AcroForm'))).toBeUndefined(); expect(await (await open(out)).getAnnotations()).toEqual([]);
  }, 30000);

  it('text the file leaves to the viewer to draw is not lost', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([210 * PT, H * PT]), f = doc.getForm().createTextField('a');
    f.addToPage(page, { ...box(20, 20, 80, 10), ...framed }); doc.getForm().updateFieldAppearances();
    f.acroField.dict.set(PDFName.of('V'), (await import('pdf-lib')).PDFString.of('WWWW')); doc.getForm().acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True);
    const out = await picture(await finish(await doc.save({ updateFieldAppearances: false }), 210, H, []));
    let n = 0; for (let y = 215; y < 285; y++) for (let x = 205; x < 900; x++) if (out.data[(y * out.width + x) * 4] < 110) n++;
    expect(n).toBeGreaterThan(300);
  }, 30000);

  // the crop box is smaller than the paper, or bigger (then only the paper is shown)
  for (const turn of [0, 90, 180, 270]) for (const crop of [[0, 0, 0, 0], [40, 60, 30, 20], [-50, -50, -50, -50]]) it(`turned ${turn}, cropped ${crop}`, async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([500, 700]), f = doc.getForm().createTextField('a');
    f.addToPage(page, { x: 120, y: 500, width: 200, height: 30, borderWidth: 0, backgroundColor: RED }); page.setRotation(degrees(turn));
    page.setCropBox(crop[0], crop[1], 500 - crop[0] - crop[2], 700 - crop[1] - crop[3]);
    const { pdf, img, k, w, h, form } = await read(doc);
    let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 1] < 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    expect(form).toHaveLength(1);
    const [s] = form; for (const [a, b] of [[s.x, x0], [s.y, y0], [s.x + s.w, x1], [s.y + s.h, y1]]) expect(Math.abs(a - b / k)).toBeLessThan(0.3);
    // a line right inside the field is seen there, and only there
    const y = s.y + s.h / 2, out = await picture(await finish(pdf, w, h, [[s.x + 1, s.x + s.w - 1, y]]));
    expect(seen(out, k, s.x + 1, s.x + s.w - 1, y)).toBeGreaterThan(0.95); expect(seen(out, k, 0, s.x - 0.5, y)).toBe(0);
  }, 30000);

  it('a field without an appearance or outside the page does no harm', async () => {
    const doc = await PDFDocument.create(), page = doc.addPage([500, 700]), form = doc.getForm(), a = form.createTextField('a'), b = form.createTextField('b');
    a.addToPage(page, { x: 50, y: 500, width: 200, height: 30 }); b.addToPage(page, { x: 900, y: 500, width: 200, height: 30 });
    for (const f of [a, b]) f.acroField.getWidgets()[0].dict.delete(PDFName.of('AP'));
    a.acroField.getWidgets()[0].dict.set(PDFName.of('F'), PDFNumber.of(4));
    const pdf = await doc.save({ updateFieldAppearances: false }), page1 = await open(pdf);
    expect(await formOf(page1)).toHaveLength(1);
    expect(await (await open(await finish(pdf, 500 / PT, 700 / PT, [[30, 60, 65]]))).getAnnotations()).toEqual([]);
  });
});
