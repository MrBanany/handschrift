import { expect, it } from 'vitest';
import { PDFDocument, decodePDFRawStream, type PDFArray, type PDFRawStream } from 'pdf-lib';
import { onA4, sheetFile, type InkStroke } from '../src/export/goodnotes';
import { sheetPdf } from '../src/sheet/pdf';
import { fields, readGoodnotes, records, type Field } from './gn-reader';

type Pt = [number, number];
const U = 132 / 25.4, MM = 25.4 / 72, JPG = Uint8Array.from({ length: 3000 }, (_, i) => (i < 3 ? [0xff, 0xd8, 0xff][i] : (i * 7919) & 255));
const wave = (x: number, y: number): Pt[] => Array.from({ length: 20 }, (_, i) => [x + i * 1.3, y + 2 * Math.sin(i / 2)]);
const INK: InkStroke[] = [{ pts: wave(20, 30), w: 0.35 }, { pts: [[100, 90]], w: 0.6 }, { pts: [[150, 120], [154, 120], [154, 126]], w: 0.25, missing: true }];
const shape = (fs: Field[]) => fs.map(([f, w]) => `${f}:${w}`).join(' ');
const sub = (fs: Field[], f: number) => fields(fs.find((x) => x[0] === f)![2] as Uint8Array);
const near = (p: Pt, line: Pt[]) => Math.min(...line.map((a, i) => { const b = line[i + 1] ?? a, dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }));

/** The pen lines in the finished PDF: width and points in mm from the top left. */
async function pdfLines(w: number, h: number) {
  const doc = await PDFDocument.create();
  doc.addPage([w / MM, h / MM]).drawText('Aufgabe');
  const out = await sheetPdf(new Blob([(await doc.save()) as BlobPart]), [{ w, h, picture: new Blob(), strokes: INK }], '#203040'), page = (await PDFDocument.load(await out.arrayBuffer())).getPage(0);
  const ops = (page.node.Contents() as PDFArray).asArray().map((r) => new TextDecoder().decode(decodePDFRawStream(page.doc.context.lookup(r) as PDFRawStream).decode())).join('\n');
  const lines: { w: number; pts: Pt[] }[] = [];
  let width = 0;
  for (const [, a, b, op] of ops.matchAll(/^(?:([-\d.e]+) )?([-\d.e]+) ([wml])$/gm)) {
    if (op === 'w') width = +b * MM; else { if (op === 'm') lines.push({ w: width, pts: [] }); lines.at(-1)!.pts.push([+a * MM, h - +b * MM]); }
  }
  return lines;
}

it.each([['A4', 210, 297], ['A4 quer', 297, 210], ['Letter', 215.9, 279.4], ['Foto', 210, 301.3], ['A5', 148, 210]])('%s: the sheet lies under the answers, and they stand where the PDF has them', async (_, w, h) => {
  const gn = readGoodnotes(await sheetFile({ w, h, strokes: INK }, JPG, '#203040', new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))), { path } = gn.notes[0], [img, ...rest] = gn.images(path), { k, x, y } = onA4(w, h);
  expect(rest).toEqual([]);
  expect(img.at).toBe(0); // first in the stream: under the writing
  // all of the sheet on the page, in its own proportions, touching two edges
  const [ix, iy, iw, ih] = img.frame, [W, H] = [595.28 * 132 / 72, 841.89 * 132 / 72];
  expect(iw / ih).toBeCloseTo(w / h, 4);
  expect(Math.min(ix, iy)).toBeCloseTo(0, 2); expect(2 * ix + iw).toBeCloseTo(W, 2); expect(2 * iy + ih).toBeCloseTo(H, 2);
  [ix + iw / 2, iy + ih / 2, iw, ih].forEach((v, i) => expect(img.shown[i]).toBeCloseTo(v, 2));

  const pdf = await pdfLines(w, h), ink = gn.strokes(path);
  expect(ink).toHaveLength(INK.length); expect(pdf).toHaveLength(INK.length);
  ink.forEach((s, i) => {
    const back = s.pts.map(([a, b]): Pt => [(a - ix) / (iw / w), (b - iy) / (ih / h)]); // GoodNotes units -> mm on the sheet, by the picture's own frame
    for (const p of back) expect(near(p, pdf[i].pts)).toBeLessThan(0.02);
    for (const p of pdf[i].pts) expect(near(p, back)).toBeLessThan(0.05); // GoodNotes gets fewer points
    expect(s.width / (iw / w)).toBeCloseTo(pdf[i].w, 2);
    (INK[i].missing ? [0xdd / 255, 0x11 / 255, 0x11 / 255, 1] : [0x20 / 255, 0x30 / 255, 0x40 / 255, 1]).forEach((v, j) => expect(s.rgba[j]).toBeCloseTo(v, 4));
  });
  expect(iw / U).toBeCloseTo(w * k, 3); expect([ix / U, iy / U].map((v, i) => Math.abs(v - [x, y][i]) < 1e-3)).toEqual([true, true]);
});

// Field numbers and wire types read from ex1.goodnotes (three pasted pictures, docs/gn-arbeitsblatt.md).
it('a picture has every field GoodNotes writes for one', async () => {
  const gn = readGoodnotes(await sheetFile({ w: 210, h: 297, strokes: INK }, JPG, '#203040')), [img] = gn.images(gn.notes[0].path), doc = gn.events[0].id;
  expect(shape(img.meta)).toBe('1:2 2:2 4:2 8:0 9:0 14:0 16:0');
  expect(shape(img.inner)).toBe('1:2 2:2 3:2 4:2 5:2 15:2 18:0');
  expect(shape(sub(img.meta, 2))).toBe('1:0 2:0');
  expect(sub(img.inner, 15)).toEqual(sub(img.meta, 2));
  expect(img.meta[0][2]).toEqual(img.inner[0][2]);
  const entry = gn.attachments.filter((a) => a.id === img.attachment);
  expect(entry.map((a) => gn.files.get(a.path))).toEqual([JPG]);
  const added = gn.events.filter((e) => e.kind === 6), [paper, mine] = added;
  expect(added).toHaveLength(2);
  expect(shape(mine.body)).toBe('1:2 2:2 5:0 6:2 10:1 11:2 12:2 14:0 15:0 16:0');
  expect(shape(mine.body)).toBe(shape(paper.body));
  expect((mine.body.find((f) => f[0] === 12)![2] as Uint8Array).length).toBe(0);
  expect([mine.id, gn.text(mine, 1), gn.text(mine, 2), gn.text(mine, 6), gn.num(mine, 5)]).toEqual([img.attachment, img.attachment, img.attachment, doc, JPG.length]);
  expect(gn.num(mine, 15)).toBeGreaterThan(gn.num(gn.events.at(-2)!, 14)); // the log's running number goes up
  expect(gn.search.map((s) => s.id)).not.toContain(img.attachment);
  expect(gn.text(gn.events.find((e) => e.kind === 2)!, 9)).toBe('B03314A5-9B9F-556B-B373-4678E13D0DAC_a4_1_2 - White');
  const z = records(gn.files.get(gn.notes[0].path)!).filter((_, i) => i % 2 === 0).map((r) => fields(r).find((f) => f[0] === 9)![2] as number);
  expect(z).toEqual([...new Set(z)].sort((a, b) => a - b)); // the stacking order: the picture, then the answers
});
