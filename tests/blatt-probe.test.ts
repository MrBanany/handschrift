import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import type { Raster } from '../src/segmentation/register';
import { parseAnswers } from '../src/sheet/answers';
import { detect } from '../src/sheet/detect';
import { sheetPdf } from '../src/sheet/pdf';

/** A page of 210 x 120 mm, drawn in mm. */
function sheet(draw: (x: SKRSContext2D, line: (x0: number, y0: number, x1: number, y1: number) => void) => void) {
  const c = createCanvas(2100, 1200), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 2100, 1200); x.scale(10, 10); x.fillStyle = x.strokeStyle = '#000'; x.lineWidth = 0.3; x.font = '4px Arial';
  draw(x, (x0, y0, x1, y1) => { x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); });
  return detect(x.getImageData(0, 0, 2100, 1200) as unknown as Raster, 10).spots;
}
const columns = (right: boolean) => sheet((_, line) => { for (let i = 0; i < 4; i++) { line(18, 40 + i * 8, 103, 40 + i * 8); if (right) line(107, 45.6 + i * 8, 192, 45.6 + i * 8); } }).filter((s) => s.x < 100).map((s) => s.rows);
const crossword = (nr: boolean) => sheet((x) => { for (let i = 0; i < 4; i++) x.strokeRect(40 + i * 9, 40, 9, 9); x.font = '2.1px Arial'; if (nr) x.fillText('1', 40.6, 42.2); }).filter((s) => s.y > 35 && s.y < 50).length;

/** Words in three columns, a dotted line below every row, nothing between the columns. */
const vocabulary = () => sheet((x, line) => { ['English', 'German', 'Example'].forEach((t, i) => x.fillText(t, 20 + i * 60, 28)); line(18, 30, 192, 30); [[1, 0, 1], [0, 1, 0], [1, 0, 0], [1, 0, 1], [0, 1, 1]].forEach((r, i) => { r.forEach((on, j) => { if (on) x.fillText('word', 20 + j * 60, 38 + i * 10); }); for (let d = 18; d < 192; d += 0.8) x.fillRect(d, 40 + i * 10, 0.4, 0.3); }); });
const oval = (text: string) => sheet((x) => { x.beginPath(); x.ellipse(60, 50, 36, 14, 0, 0, 7); x.stroke(); x.fillText(text, 48, 51); });
const chart = () => sheet((x, line) => { for (let i = 1; i < 6; i++) line(20, 80 - i * 9, 150, 80 - i * 9); [18, 27, 45, 9].forEach((h, i) => { x.fillStyle = '#999'; x.fillRect(30 + i * 24, 80 - h, 12, h); x.strokeRect(30 + i * 24, 80 - h, 12, h); }); line(20, 30, 20, 80); line(20, 80, 155, 80); });

describe('fields on real sheets', () => {
  it('four lines are one field', () => expect(columns(false)).toEqual([4]));
  it('also when the lines of the next column lie between them', () => expect(columns(true)).toEqual([4]));
  it('a list of words without lines between its columns: the empty places', () => expect(vocabulary().map((s) => Math.round((s.x - 20) / 60)).join('')).toBe('1021210'));
  it('an empty oval, all of it, and none where a word stands', () => { expect(oval('')).toHaveLength(1); expect(oval('')[0].w).toBeGreaterThan(40); expect(oval('Klima')).toEqual([]); });
  it('a bar chart has no fields', () => expect(chart().filter((s) => s.y < 80)).toEqual([]));
  it('every square of a word puzzle is a field', () => expect(crossword(false)).toBe(4));
  it('also the square with the small number in it', () => expect(crossword(true)).toBe(4));
});

describe('answers the way chats write them', () => {
  const read = (t: string) => Object.fromEntries(parseAnswers(t).texts);
  it.each([
    ['chatter and a block', 'Klar, hier:\n\n```\nARBEITSBLATT 1\n1| Magen\n2| 5 cm\nENDE\n```\n\nSoll ich etwas erklären?'], ['Feld 1:', '**Feld 1:** Magen\n\n**Feld 2:** 5 cm'],
    ['bold numbers', '**1|** Magen\n**2|** 5 cm\nENDE'], ['a table', '| Feld | Antwort |\n|---|---|\n| 1 | Magen |\n| 2 | 5 cm |'], ['1)', 'text\nARBEITSBLATT\n\n1) Magen\n2) 5 cm\n\nENDE\n\nChatGPT ist KI und kann Fehler machen.'],
  ])('%s', (_, t) => expect(read(t)).toEqual({ 1: 'Magen', 2: '5 cm' }));
  it('<br> is a new line', () => expect(read('1| 2x = 8<br>x = 4\nENDE')).toEqual({ 1: '2x = 8\nx = 4' }));
  it('"leer" without brackets is no answer', () => expect(read('1| leer\n2| x\nENDE')).toEqual({ 1: '', 2: 'x' }));
});

it('a scan that lay askew becomes its straightened picture in the PDF, the other pages stay', async () => {
  const { PDFDocument } = await import('pdf-lib'), doc = await PDFDocument.create();
  for (let i = 0; i < 2; i++) doc.addPage([595, 842]).drawText(`Seite ${i + 1}`);
  const c = createCanvas(210, 297), picture = new Blob([new Uint8Array(c.toBuffer('image/jpeg'))]), leaf = { w: 210, h: 297, picture, strokes: [] }, pdf = new Blob([(await doc.save()) as BlobPart]);
  const out = await PDFDocument.load(await (await sheetPdf(null, [leaf, { ...leaf, pdf, page: 1 }], '#000')).arrayBuffer());
  const images = out.getPages().map((p) => p.node.normalizedEntries().XObject.keys().length);
  expect(images).toEqual([1, 0]);
  expect(Math.round(out.getPage(0).getWidth())).toBe(595);
});
