import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { wordsOf, type Word } from '../src/import/load';
import { packFile, pageText, type PackPage } from '../src/sheet/pack';
import { sheetPrompt } from '../src/sheet/prompt';

const open = async (b: ArrayBuffer | Uint8Array) => (await pdfjs.getDocument({ data: new Uint8Array(b) }).promise);
const textOf = async (f: File) => { const d = await open(await f.arrayBuffer()), out: string[] = []; for (let i = 1; i <= d.numPages; i++) out.push((await (await d.getPage(i)).getTextContent()).items.map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : '') : '')).join('')); return out; };
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Words as pdfjs hands them over: one piece of text per entry, x and the line it stands on in mm. */
const H = 11 * 25.4 / 72;
const put = (x: number, line: number, s: string, h = H): Word[] => { let at = x; return s.split(' ').filter(Boolean).map((w) => { const q = { x: at, y: line - 0.8 * h, w: w.length * h * 0.5, h, s: w }; at += q.w + h * 0.28; return q; }); };
const gap = (nr: number, x: number, line: number, w = 30) => ({ nr, x, y: line + 0.8 - 8, w, h: 8, rows: 1 });
const cell = (nr: number, x: number, y: number, w: number, h: number) => ({ nr, x, y, w, h, rows: 0 });

describe('text of a page', () => {
  it('gaps in a sentence, in front of a full stop, and a line of two fields', () => {
    const words = [...put(20, 18, 'Name:'), ...put(120, 18, 'Datum:'), ...put(20, 58, 'Pflanzen nehmen'), ...put(85, 58, 'aus der Luft auf. Dabei wird'), ...put(20, 68, 'viel'), ...put(62, 68, '. Den atmen wir.')];
    expect(pageText(words, [gap(1, 33, 18), gap(2, 135, 18), gap(3, 52, 58), gap(4, 29, 68)])).toBe('Name: [Feld 1] | Datum: [Feld 2]\n\nPflanzen nehmen [Feld 3] aus der Luft auf. Dabei wird\nviel [Feld 4]. Den atmen wir.');
  });
  it('"____" and "....." are the field, not text', () => {
    const words = [...put(20, 50, 'Die Hauptstadt von Spanien heißt'), ...put(90, 50, '______________'), ...put(20, 60, 'Die Hauptstadt von Italien heißt'), ...put(90, 60, '............')];
    expect(pageText(words, [gap(1, 90, 50, 25), gap(2, 90, 60, 20)])).toBe('Die Hauptstadt von Spanien heißt [Feld 1]\nDie Hauptstadt von Italien heißt [Feld 2]');
  });
  it('tables row by row, a cell with two lines stays one, boxes to tick stay with their word', () => {
    const words = [...put(22, 57, 'Land'), ...put(67, 57, 'Hauptstadt'), ...put(117, 57, 'Sprache'), ...put(22, 65, 'Vereinigtes'), ...put(22, 69.5, 'Königreich'), ...put(117, 67, 'Englisch'), ...put(67, 78, 'Paris'), ...put(25, 100, 'Polen'), ...put(65, 100, 'Spanien')];
    const fields = [cell(1, 65, 60, 50, 11), cell(2, 20, 71, 45, 11), cell(3, 115, 71, 40, 11), cell(4, 20, 97, 3.5, 3.5), cell(5, 60, 97, 3.5, 3.5)];
    expect(pageText(words, fields)).toBe('Land | Hauptstadt | Sprache\nVereinigtes Königreich | [Feld 1] | Englisch\n[Feld 2] | Paris | [Feld 3]\n\n[Feld 4] Polen | [Feld 5] Spanien');
  });
  it('sums, raised and lowered numbers, fractions set one above the other', () => {
    const words = [...put(20, 30, 'Berechne die folgenden Aufgaben'), ...put(20, 45, 'a)'), ...put(28, 42.6, '3'), ...put(28, 47.6, '4'), ...put(32, 45, '+'), ...put(36, 42.6, '1'), ...put(36, 47.6, '6'), ...put(40, 45, '='), ...put(20, 60, 'x'), ...put(22.1, 58.5, '2', 2.4), ...put(25.5, 60, '+ x'), ...put(30.7, 60.8, '1', 2.4), ...put(33.5, 60, '=')];
    expect(pageText(words, [gap(1, 44, 45), gap(2, 40, 60)])).toBe('Berechne die folgenden Aufgaben\n\na) 3/4 + 1/6 = [Feld 1]\n\nx^2 + x_1 = [Feld 2]');
  });
  it('a field of several lines stands where it starts; a big box under its label', () => {
    const words = [...put(20, 100, 'Warum sind Bäume wichtig? Antworte.'), ...put(20, 160, 'Antwort:'), ...put(22, 194, 'Rechnung:')];
    expect(pageText(words, [{ nr: 1, x: 20, y: 105, w: 170, h: 45, rows: 5 }, { nr: 2, x: 38, y: 152, w: 150, h: 18, rows: 2 }, cell(3, 20, 196, 165, 31)])).toBe('Warum sind Bäume wichtig? Antworte.\n\n[Feld 1]\n\nAntwort: [Feld 2]\n\nRechnung:\n\n[Feld 3]');
  });
  it('two columns of running text are read one after the other', () => {
    const words = [...put(20, 20, 'Ein langer Titel der ganz über beide Spalten des Blattes hinweg geht und so weiter')], fields = [];
    for (let i = 0; i < 6; i++) { words.push(...put(20, 40 + i * 6, `links Zeile ${i} mit viel Text darin ja`), ...put(112, 40 + i * 6, `rechts Zeile ${i} mit viel Text darin`)); }
    fields.push(gap(1, 20, 76, 60), gap(2, 112, 76, 60));
    words.push(...put(20, 100, 'Aufgabe 2: Schreibe zwei'));
    const t = pageText(words, fields);
    expect(t.indexOf('links Zeile 5')).toBeLessThan(t.indexOf('rechts Zeile 0'));
    expect(t.indexOf('[Feld 1]')).toBeLessThan(t.indexOf('rechts Zeile 0'));
    expect(t.startsWith('Ein langer Titel')).toBe(true); expect(t.endsWith('[Feld 2]\n\nAufgabe 2: Schreibe zwei')).toBe(true);
  });
  it('a scan with only the name of the scanner on it has no text', () => { expect(pageText(put(20, 290, 'Scanned by CamScanner'), [gap(1, 20, 50)])).toBe(''); expect(pageText([], [])).toBe(''); });
});

describe('words of a PDF page', () => {
  it.each([0, 90])('where they stand, page turned by %i', async (turn) => {
    const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), page = doc.addPage([600, 800]), s = 'Die Größe: ________. cm²';
    page.drawText(s, turn ? { x: 300, y: 72, size: 12, font, rotate: degrees(90) } : { x: 72, y: 500, size: 12, font });
    page.setRotation(degrees(turn));
    const words = await wordsOf(await (await open(await doc.save())).getPage(1)), mm = 25.4 / 72;
    expect(words.map((w) => w.s)).toEqual(['Die', 'Größe:', '________', '.', 'cm²']);
    expect(words[0].x).toBeCloseTo(25.4, 1); expect(words[0].y + 0.8 * words[0].h).toBeCloseTo(300 * mm, 1); expect(words[0].h).toBeCloseTo(12 * mm, 1);
    expect(Math.abs(words[4].x - (72 + font.widthOfTextAtSize('Die Größe: ________. ', 12)) * mm)).toBeLessThan(1.5);
  });
});

// a white JPEG of one pixel
const JPG = Uint8Array.from(atob('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z'), (c) => c.charCodeAt(0));
const leaf = (text: string): PackPage => ({ w: 210, h: 297, picture: new Blob([JPG], { type: 'image/jpeg' }), text });

describe('the one file for the AI', () => {
  it('page 1 is the whole prompt, then the pages, then their text', async () => {
    const prompt = sheetPrompt([{ nr: 1, page: 1, room: '1 Zeile' }, { nr: 2, page: 2, room: '3 Zeilen' }]), f = await packFile([leaf('3 + 4 = [Feld 1]'), leaf('Größe in m²: [Feld 2]')], prompt, 'Blatt 3');
    expect(f.name).toBe('Blatt 3 für die KI.pdf'); expect(f.type).toBe('application/pdf');
    const pages = await textOf(f);
    expect(pages).toHaveLength(4);
    expect(flat(pages[0])).toBe(`AUFTRAG ${flat(prompt)}`);
    expect(pages[0]).toContain('\n1| Antwort für Feld 1\n');
    expect(pages[1]).toContain('Seite 1 von 2'); expect(pages[2]).toContain('Seite 2 von 2');
    expect(pages[3]).toMatch(/ARBEITSBLATT, SEITE 1\n3 \+ 4 = \[Feld 1\]\nARBEITSBLATT, SEITE 2\nGröße in m²: \[Feld 2\]/);
  });
  it('a photo has no text: only the prompt and the picture', async () => expect(await textOf(await packFile([leaf('')], 'Löse das Blatt.', 'Foto'))).toHaveLength(2));
  it('signs the font does not have', async () => {
    const t = flat((await textOf(await packFile([leaf('√16 ≈ 4 − π, x ≤ 10⁻³, H₂O, 𝑥 → ∞, ⅓, ﬁnden, Dvořák, „ja“ – 5 € \uf0b7 a\u00adb [Feld 1] 😀')], 'Löse es ✓', 'Ω'))).at(-1)!);
    expect(t).toContain('\\sqrt 16 \\approx 4 - \\pi , x \\le 10^{-3}, H_{2}O, x -> \\infty , 1/3, finden, Dvorák, „ja“ – 5 € • ab [Feld 1] ?');
  });
  it('a sheet in letters the font does not have goes as a picture', async () => {
    const pages = await textOf(await packFile([leaf('Напиши слова [Feld 1]'), leaf('Schreibe die Wörter [Feld 2]')], 'Löse es', 'Russisch'));
    expect(pages.at(-1)).toContain('nur als Bild'); expect(pages.at(-1)).not.toContain('[Feld 1]'); expect(pages.at(-1)).toContain('[Feld 2]');
  });
  it('ten pages with forty fields each', async () => {
    const text = (p: number) => Array.from({ length: 40 }, (_, i) => `${i + 1}. Ein Satz mit einer Lücke, hier [Feld ${p * 40 + i + 1}] und danach geht es noch ein ganzes Stück weiter, bis die Zeile voll ist.`).join('\n');
    const pages = await textOf(await packFile(Array.from({ length: 10 }, (_, p) => leaf(text(p))), 'Löse es', 'Lang')), all = pages.slice(11).join('\n');
    for (let n = 1; n <= 400; n++) expect(all.split(`[Feld ${n}]`)).toHaveLength(2);
  });
});
