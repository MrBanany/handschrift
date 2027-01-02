// Worksheets made up for the tests, as PDF: what German school sheets look like, and where their fields are.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { fitHomography, type Raster } from '../src/segmentation/register';
import type { Spot } from '../src/sheet/detect';

const PT = 72 / 25.4, INK = rgb(0, 0, 0), GREY = rgb(0.87, 0.87, 0.87), PALE = rgb(0.72, 0.78, 0.86);
type Color = ReturnType<typeof rgb>;
/** maybe: a field or not, both are fine (name, date). */
export interface Want extends Spot { maybe?: boolean }

class Page {
  want: Want[] = [];
  constructor(private doc: PDFDocument, private p: ReturnType<PDFDocument['addPage']>, public f: PDFFont, public b: PDFFont) {}
  t(s: string, x: number, y: number, size = 11, font = this.f, color: Color = INK) { this.p.drawText(s, { x: x * PT, y: (297 - y) * PT, size, font, color }); return x + font.widthOfTextAtSize(s, size) / PT; }
  l(x0: number, y0: number, x1: number, y1: number, w = 0.6, color: Color = INK, dashArray?: number[]) { this.p.drawLine({ start: { x: x0 * PT, y: (297 - y0) * PT }, end: { x: x1 * PT, y: (297 - y1) * PT }, thickness: w, color, dashArray }); }
  r(x: number, y: number, w: number, h: number, o: { color?: Color; borderWidth?: number; borderColor?: Color } = {}) { this.p.drawRectangle({ x: x * PT, y: (297 - y - h) * PT, width: w * PT, height: h * PT, borderWidth: 0.7, borderColor: INK, ...o }); }
  round(x: number, y: number, w: number, h: number, q = 4, width = 1) { this.p.drawSvgPath(`M${q * PT} 0H${(w - q) * PT}Q${w * PT} 0 ${w * PT} ${q * PT}V${(h - q) * PT}Q${w * PT} ${h * PT} ${(w - q) * PT} ${h * PT}H${q * PT}Q0 ${h * PT} 0 ${(h - q) * PT}V${q * PT}Q0 0 ${q * PT} 0Z`, { x: x * PT, y: (297 - y) * PT, borderWidth: width, borderColor: INK }); }
  oval(x: number, y: number, a: number, b = a, color?: Color) { this.p.drawEllipse({ x: x * PT, y: (297 - y) * PT, xScale: a * PT, yScale: b * PT, borderWidth: 0.9, borderColor: INK, color }); }
  /** One or more lines to write on, the first at y. */
  lines(x0: number, x1: number, y: number, n = 1, pitch = 9, w = 0.5, color: Color = INK, dash?: number[]) { for (let i = 0; i < n; i++) this.l(x0, y + i * pitch, x1, y + i * pitch, w, color, dash); this.field(x0, y + (n - 1) * pitch - n * (n > 1 ? pitch : 7), x1 - x0, n * (n > 1 ? pitch : 7), n); }
  field(x: number, y: number, w: number, h: number, rows = 0) { this.want.push({ x, y, w, h, rows }); }
  box(x: number, y: number, w: number, h: number) { this.r(x, y, w, h); this.field(x, y, w, h); }
  /** "___" or "..." typed with the keyboard. */
  typed(c: string, n: number, x: number, y: number, size = 11) { const e = this.t(c.repeat(n), x, y, size); this.field(x, y - 7, e - x, 7, 1); return e; }
  /** Running text; numbers are gaps of that many signs. */
  text(y: number, parts: (string | number)[], c = '_', size = 11, x = 20) { for (const q of parts) x = typeof q === 'number' ? this.typed(c, q, x, y, size) : this.t(q, x, y, size); }
  head(title: string, y = 18) {
    for (const [s, x, a, b] of [['Name:', 20, 33, 100], ['Klasse:', 105, 120, 138], ['Datum:', 143, 158, 190]] as const) { this.t(s, x, y); this.l(a, y + 0.8, b, y + 0.8); this.want.push({ x: a, y: y - 6, w: b - a, h: 7, rows: 1, maybe: true }); }
    this.t(title, 20, y + 15, 16, this.b);
  }
  task(s: string, y: number, x = 20) { this.t(s, x, y, 11, this.b); }
  grid(x: number, y: number, cols: number, rows: number, color = PALE) { for (let i = 0; i <= cols; i++) this.l(x + i * 5, y, x + i * 5, y + rows * 5, 0.4, color); for (let i = 0; i <= rows; i++) this.l(x, y + i * 5, x + cols * 5, y + i * 5, 0.4, color); this.field(x, y, cols * 5, rows * 5, -1); }
  table(x: number, y: number, widths: number[], h: number, rows: string[][], side = false) {
    rows.forEach((row, i) => { let at = x; row.forEach((s, j) => { const grey = !i || (side && !j); this.r(at, y + i * h, widths[j], h, grey ? { color: GREY } : {}); if (s) this.t(s, at + 2, y + i * h + h / 2 + 1.5, 10, grey ? this.b : this.f); else if (!grey) this.field(at, y + i * h, widths[j], h); at += widths[j]; }); });
  }
}

const draw: Record<string, [StandardFonts, StandardFonts, (p: Page) => void]> = {
  'Lücken, Unterstriche': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Der Wasserkreislauf'); p.task('1. Setze die Wörter aus dem Kasten in die Lücken ein.', 44);
    p.r(20, 49, 170, 12); p.t('Wolken  -  Sonne  -  Regen  -  Grundwasser  -  Dampf  -  Meer', 30, 56.5);
    p.text(74, ['Die ', 14, ' erwärmt das Wasser im ', 12, ' und in den Seen.']); p.text(83, ['Es steigt als ', 15, ' auf. In der Höhe kühlt er ab und bildet ', 13, '.']);
    p.text(92, ['Wird es den Tropfen zu schwer, fallen sie als ', 16, ' auf die Erde.']); p.text(101, [18, ' entsteht, wenn das Wasser im Boden versickert.']);
    p.task('2. Ergänze die Sätze.', 118); p.text(128, ['a) Schnee ist ', 40]); p.text(138, ['b) Hagel entsteht, wenn ', 46]); p.text(148, ['c) Nebel ist eine Wolke, die ', 42]);
    p.t('Tipp: Lies den Text noch einmal laut vor.', 20, 165, 9);
  }],
  'Lücken, Punkte': [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, (p) => {
    p.t('Die Römer in Germanien', 20, 24, 16, p.b); p.l(20, 27, 190, 27, 1); p.task('1. Ergänze den Lückentext.', 40);
    p.text(50, ['Der Limes war eine ', 34, ' zwischen dem Römischen Reich und den'], '.', 12); p.text(59, ['Gebieten der ', 30, '. Er war rund ', 18, ' Kilometer lang.'], '.', 12);
    p.text(68, ['An der Grenze standen ', 30, ', von denen aus die Soldaten'], '.', 12); p.text(77, ['mit ', 26, ' Signale gaben.'], '.', 12);
    p.task('2. Nenne drei Dinge, die wir von den Römern übernommen haben.', 95); for (let i = 0; i < 3; i++) { p.t(`${i + 1}.`, 20, 105 + i * 9, 12); p.typed('.', 110, 26, 105 + i * 9, 12); }
    p.task('3. Warum bauten die Römer Straßen?', 142); for (let i = 0; i < 4; i++) p.t('.'.repeat(160), 20, 153 + i * 9, 12); p.field(20, 144, 169, 36, 4);
  }],
  Vokabeln: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Unit 3: At the market'); p.task('1. Fill in the missing words.', 44);
    p.table(20, 49, [56, 56, 58], 9, [['Englisch', 'Deutsch', 'Beispielsatz'], ['apple', '', 'I eat an apple.'], ['', 'Brot', ''], ['cheese', '', ''], ['', 'kaufen', ''], ['expensive', '', 'It is expensive.'], ['', 'Marktstand', ''], ['change', '', '']]);
    p.task('2. Translate.', 135); for (let i = 0; i < 4; i++) { p.t(['Wie viel kostet das?', 'Ich hätte gern zwei Äpfel.', 'Das ist zu teuer.', 'Hier ist Ihr Wechselgeld.'][i], 20, 145 + i * 10); p.lines(80, 190, 146 + i * 10); }
  }],
  'Mathe, Aufgaben mit =': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Kopfrechnen und Brüche'); p.task('1. Rechne im Kopf.', 44);
    ['12 · 7 =', '96 : 8 =', '15 · 6 =', '144 : 12 =', '25 · 4 =', '81 : 9 =', '13 · 8 =', '72 : 6 =', '11 · 11 ='].forEach((s, i) => { const x = 20 + (i % 3) * 58, y = 54 + Math.floor(i / 3) * 10; p.t(`${'abcdefghi'[i]}) ${s}`, x, y); p.typed('_', 9, x + 26, y); });
    p.task('2. Berechne und kürze.', 92);
    for (let i = 0; i < 4; i++) { const x = 20 + (i % 2) * 88, y = 106 + Math.floor(i / 2) * 18; [[3, 4, 1, 6], [5, 8, 1, 4], [2, 3, 3, 5], [7, 9, 1, 3]][i].forEach((n, j) => p.t(String(n), x + 2 + (j >> 1) * 12, y - 2 + (j % 2) * 6.5)); p.l(x, y, x + 6, y); p.l(x + 12, y, x + 18, y); p.t('+', x + 8, y + 1.3); p.t('=', x + 21, y + 1.3); p.lines(x + 27, x + 70, y + 2); }
    p.task('3. Setze <, > oder = ein.', 144); for (let i = 0; i < 4; i++) { p.t(['0,5', '3/4', '1,25', '2/3'][i], 20 + i * 44, 155); p.box(30 + i * 44, 149.5, 8, 8); p.t(['0,49', '0,75', '1 1/2', '0,6'][i], 41 + i * 44, 155); }
  }],
  Textaufgaben: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Sachaufgaben'); p.task('1. Lena kauft drei Hefte zu je 1,20 Euro und einen Stift zu 2,50 Euro.', 44); p.t('Wie viel bezahlt sie?', 20, 50);
    p.t('Rechnung:', 20, 62); p.lines(42, 190, 63); p.t('Antwort:', 20, 73); p.lines(42, 190, 74);
    p.task('2. Ein Zug fährt um 8.45 Uhr ab und braucht 2 h 35 min. Wann kommt er an?', 92); p.lines(20, 190, 103, 3, 9);
    p.task('3. Erkläre, wie du die Fläche eines Dreiecks berechnest.', 136); p.lines(20, 190, 146, 6, 8, 0.25, rgb(0.6, 0.6, 0.6));
    p.task('4. Begründe deine Meinung: Sollte es Hausaufgaben geben?', 202); p.lines(20, 190, 213, 5, 10, 0.5, INK, [1, 2]);
  }],
  Karoraster: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Schriftlich rechnen'); p.task('1. Multipliziere schriftlich: 348 · 26 und 517 · 43', 44); p.grid(20, 49, 15, 10); p.grid(105, 49, 17, 10);
    p.task('2. Dividiere schriftlich: 1368 : 12', 112); p.grid(20, 117, 34, 14, rgb(0.8, 0.8, 0.8));
    p.task('3. Zeichne ein Rechteck mit a = 6 cm und b = 3 cm.', 200); p.grid(20, 205, 34, 12);
  }],
  Ankreuzen: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Quiz: Europa'); p.task('1. Kreuze die richtige Antwort an.', 44);
    ['Welche Stadt liegt an der Donau?', 'Wie heißt das höchste Gebirge?', 'Welches Meer liegt im Norden?'].forEach((s, i) => { p.t(s, 20, 54 + i * 19); ['Wien', 'Köln', 'Madrid'].forEach((a, j) => { p.box(24 + j * 45, 58.3 + i * 19, 3.5, 3.5); p.t(a, 30 + j * 45, 61.3 + i * 19); }); });
    p.task('2. Richtig (r) oder falsch (f)?', 116);
    p.r(20, 121, 130, 8, { color: GREY }); p.r(150, 121, 20, 8, { color: GREY }); p.r(170, 121, 20, 8, { color: GREY }); p.t('Aussage', 22, 126.5, 10, p.b); p.t('r', 159, 126.5, 10, p.b); p.t('f', 179, 126.5, 10, p.b);
    ['Die Elbe mündet in die Nordsee.', 'Island liegt in Südeuropa.', 'Rom ist die Hauptstadt Italiens.', 'Polen hat eine Küste.'].forEach((s, i) => { const y = 129 + i * 8; p.r(20, y, 130, 8); p.t(s, 22, y + 5.5, 10); p.box(150, y, 20, 8); p.box(170, y, 20, 8); });
    p.task('3. Was gehört zur EU?', 175); ['Dänemark', 'Norwegen', 'Portugal', 'Schweiz'].forEach((s, i) => { p.oval(26, 184 + i * 8, 2); p.field(24, 182 + i * 8, 4, 4); p.t(s, 32, 185.3 + i * 8); });
  }],
  Zuordnung: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Tiere und ihre Jungen'); p.task('1. Ordne zu. Schreibe den richtigen Buchstaben in das Kästchen.', 44);
    ['Pferd', 'Schwein', 'Hund', 'Huhn', 'Schaf'].forEach((s, i) => { p.box(20, 50 + i * 11, 8, 8); p.t(s, 32, 55.7 + i * 11); p.t(['A  Küken', 'B  Lamm', 'C  Fohlen', 'D  Welpe', 'E  Ferkel'][i], 110, 55.7 + i * 11); });
    p.task('2. Verbinde, was zusammenpasst.', 118); ['bellen', 'wiehern', 'grunzen', 'gackern'].forEach((s, i) => { p.t(s, 20, 129 + i * 10); p.oval(45, 128 + i * 10, 0.8, 0.8, INK); p.oval(105, 128 + i * 10, 0.8, 0.8, INK); p.t(['Schwein', 'Huhn', 'Hund', 'Pferd'][i], 110, 129 + i * 10); });
    p.task('3. Nummeriere in der richtigen Reihenfolge (1 bis 4).', 176); ['Das Küken schlüpft.', 'Die Henne legt ein Ei.', 'Das Huhn ist ausgewachsen.', 'Die Henne brütet 21 Tage.'].forEach((s, i) => { p.r(20, 181 + i * 9, 10, 9); p.field(20, 181 + i * 9, 10, 9); p.r(30, 181 + i * 9, 120, 9); p.t(s, 33, 187 + i * 9); });
  }],
  'Kästchen für Ziffern': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Zahlen und Rätsel'); p.task('1. Trage die Zahl in die Stellenwerttafel ein.', 44); p.table(20, 49, [14, 14, 14, 14, 14], 9, [['ZT', 'T', 'H', 'Z', 'E'], ['', '', '', '', ''], ['', '', '', '', '']]);
    p.task('2. Zahlenmauer: Ergänze die Steine.', 92); [[''], ['', ''], ['12', '', '9'], ['7', '', '4', '']].forEach((row, i) => row.forEach((s, j) => { const x = 64 - i * 11 + j * 22, y = 97 + i * 10; p.r(x, y, 22, 10); if (s) p.t(s, x + 9, y + 6.5); else p.field(x, y, 22, 10); }));
    p.task('3. Wie heißt das Lösungswort?', 154); for (let i = 0; i < 8; i++) p.box(20 + i * 9, 159, 9, 9);
    p.task('4. Kreuzworträtsel', 184); for (const [x, y, n] of [[3, 0, 6], [0, 2, 7], [2, 4, 8]]) for (let i = 0; i < n; i++) p.box(20 + (x + i) * 8, 189 + y * 8, 8, 8); for (const [x, y] of [[4, 1], [4, 3]]) p.box(20 + x * 8, 189 + y * 8, 8, 8);
  }],
  'Bild beschriften': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Die Pflanzenzelle'); p.task('1. Beschrifte die Abbildung.', 44);
    p.round(70, 60, 70, 80, 8, 1.6); p.round(72.5, 62.5, 65, 75, 7, 0.6); p.oval(105, 85, 10, 8); p.oval(107, 84, 3, 3, GREY); p.oval(98, 116, 18, 14); for (const [x, y] of [[82, 74], [126, 78], [128, 102], [84, 98]]) p.oval(x, y, 4, 2, GREY);
    for (const [x0, y0, x1, y1, a, b] of [[72, 72, 60, 66, 20, 60], [84, 99, 60, 96, 20, 60], [90, 120, 60, 128, 20, 60], [139, 70, 150, 64, 150, 190], [113, 86, 150, 90, 150, 190], [130, 102, 150, 112, 150, 190]]) { p.l(x0, y0, x1, y1, 0.5); p.lines(a, b, y1); }
    p.task('2. Nenne die Aufgabe des Zellkerns.', 160); p.lines(20, 190, 171, 2, 9);
    p.task('3. Lies die Werte aus dem Diagramm ab.', 196); p.l(30, 203, 30, 250, 0.9); p.l(30, 250, 110, 250, 0.9); [12, 30, 22, 40].forEach((h, i) => { p.r(37 + i * 18, 250 - h, 10, h, { color: GREY }); p.t(['Mo', 'Di', 'Mi', 'Do'][i], 39 + i * 18, 255, 9); }); for (let i = 1; i < 5; i++) { p.l(29, 250 - i * 10, 31, 250 - i * 10); p.t(String(i * 10), 23, 251 - i * 10, 8); }
    ['Montag:', 'Dienstag:', 'Mittwoch:'].forEach((s, i) => { p.t(s, 122, 214 + i * 11); p.lines(144, 190, 215 + i * 11); });
  }],
  'Tabelle, grauer Kopf': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Funktionen und Zuordnungen'); p.task('1. Fülle die Wertetabelle für y = 2x + 1 aus.', 44); p.table(20, 49, [20, 22, 22, 22, 22, 22, 22], 9, [['x', '-2', '-1', '0', '1', '2', '3'], ['y', '', '', '', '', '', '']], true);
    p.task('2. Vergleiche die Staatsformen.', 84); p.table(20, 89, [40, 65, 65], 22, [['', 'Monarchie', 'Demokratie'], ['Wer regiert?', '', ''], ['Wer macht Gesetze?', '', ''], ['Ein Beispiel', '', '']], true);
    p.task('3. Merksatz', 192); p.r(20, 197, 170, 30, { color: GREY }); p.t('Eine Zuordnung heißt Funktion, wenn zu jedem x genau ein y gehört.', 24, 204); p.t('Der Graph zeigt alle Paare (x | y).', 24, 211);
  }],
  Zweispaltig: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, (p) => {
    p.head('Adjektive und Verben'); p.l(105, 40, 105, 270, 0.5);
    for (const [i, x] of [20, 110].entries()) {
      p.task(['1. Steigere die Adjektive.', '3. Bilde das Präteritum.'][i], 44, x); [['schnell', 'gut', 'hoch', 'viel'], ['laufen', 'essen', 'gehen', 'schreiben']][i].forEach((s, j) => { p.t(s, x, 54 + j * 9); p.lines(x + 20, x + 78, 55 + j * 9); });
      p.task(['2. Schreibe zwei Sätze.', '4. Erkläre den Unterschied.'][i], 102, x); p.lines(x, x + 78, 112, 5, 9);
      p.task(['5. Setze ein.', '6. Setze ein.'][i], 166, x); p.text(176, [['Der Hund ist ', 12, ' als die Katze.'], ['Gestern ', 14, ' wir nach Hause.']][i], '_', 11, x); p.text(185, [['Am ', 10, ' ist der Elefant.'], ['Er ', 10, ' einen langen Brief.']][i], '_', 11, x);
    }
  }],
  'Kopf, Zierlinien, Fuß': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.l(20, 12, 190, 12, 2); p.l(20, 13.4, 190, 13.4, 0.5); let x = 20; for (const [s, w] of [['Name:', 75], ['Klasse:', 40], ['Datum:', 55]] as const) { p.r(x, 17, w, 10); p.t(s, x + 2, 23.5, 10); p.want.push({ x: x + 14, y: 17, w: w - 14, h: 10, rows: 0, maybe: true }); x += w; }
    p.t('Arbeitsblatt Nr. 4: Gedichte', 20, 40, 18, p.b); p.l(20, 42.5, 104, 42.5, 1.2); p.t('Ein Gedicht besteht aus Versen und Strophen. Lies den Merkkasten und löse dann die Aufgaben.', 20, 51, 10);
    p.round(20, 57, 170, 24); p.t('Merke', 25, 64, 11, p.b); p.l(25, 65, 36, 65, 0.8); p.t('Reimen sich zwei Verse hintereinander, heißt das Paarreim (aabb).', 25, 71, 10); p.t('Reimt sich jeder zweite Vers, heißt das Kreuzreim (abab).', 25, 77, 10);
    p.task('1. Was ist ein Paarreim?', 93); p.lines(20, 190, 103, 2, 9); p.l(20, 122, 190, 122, 1.5, GREY); p.task('2. Finde Reimwörter.', 132); ['Haus', 'Hand', 'Tisch'].forEach((s, i) => { p.t(s, 20, 142 + i * 9); p.lines(40, 100, 143 + i * 9); });
    p.l(20, 180, 190, 180, 1.5, GREY); p.task('3. Schreibe selbst ein Gedicht mit vier Versen.', 190); p.round(20, 195, 170, 60); p.field(20, 195, 170, 60);
    p.l(20, 282, 190, 282, 0.5); p.t('Deutsch, Klasse 7', 20, 287, 8); p.t('Seite 1', 180, 287, 8);
  }],
  'Ohne Linien': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.t('Übungen zur Bruchrechnung', 20, 25, 16, p.b); p.t('Schreibe den Rechenweg immer vollständig auf.', 20, 33);
    p.task('1. Berechne den Umfang eines Kreises mit dem Radius 4 cm.', 46); p.field(20, 49, 170, 40); p.task('2. Löse die Gleichung 3x - 7 = 2x + 5 nach x auf.', 94); p.field(20, 97, 170, 48);
    p.task('3. Erkläre in zwei Sätzen, was ein Nenner ist.', 150); p.t('Gib auch ein Beispiel aus dem Alltag an.', 20, 156); p.field(20, 159, 170, 46); p.task('4. Zeichne einen Zahlenstrahl von 0 bis 2 und trage 3/4 und 5/4 ein.', 210); p.field(20, 213, 170, 65);
  }],
  'Linien bis zum Blattrand': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.head('Quadratische Gleichungen'); p.task('1. Was ist die Diskriminante?', 44); p.lines(20, 185, 54, 2, 9);
    p.task('2. Löse mit der pq-Formel.', 80); p.lines(20, 185, 90, 12, 9); p.task('3. Löse mit der pq-Formel:  x² - 6x + 5 = 0', 260); p.lines(20, 185, 269, 3, 8);
  }],
  'Seite mit Rahmen': [StandardFonts.Helvetica, StandardFonts.HelveticaBold, (p) => {
    p.r(10, 10, 190, 277, { borderWidth: 1.5 }); p.t('Mein Steckbrief', 75, 24, 18, p.b); p.r(140, 32, 48, 52); p.field(140, 32, 48, 52); p.t('Foto', 142, 37, 8);
    ['Mein Name:', 'Ich bin geboren am:', 'Ich wohne in:', 'Mein Lieblingsfach:'].forEach((s, i) => { const e = p.t(s, 20, 42 + i * 12); p.lines(e + 2, 132, 43 + i * 12); });
    p.task('Das kann ich besonders gut:', 100); p.lines(20, 188, 110, 3, 9); p.task('Meine Hobbys', 145); for (let i = 0; i < 3; i++) { p.round(20 + i * 58, 150, 52, 30); p.field(20 + i * 58, 150, 52, 30); }
    p.task('Das wünsche ich mir für dieses Schuljahr:', 196); p.r(20, 201, 168, 60); p.field(20, 201, 168, 60);
  }],
};
export const NAMES = Object.keys(draw);

export async function sheetOf(name: string): Promise<{ pdf: Uint8Array; want: Want[] }> {
  const doc = await PDFDocument.create(), [f, b, go] = draw[name], page = new Page(doc, doc.addPage([210 * PT, 297 * PT]), await doc.embedFont(f), await doc.embedFont(b));
  go(page);
  return { pdf: await doc.save(), want: page.want };
}

/** The page as the app sees a PDF: 2100 px wide. */
export async function picture(pdf: Uint8Array): Promise<Raster> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), task = pdfjs.getDocument({ data: pdf.slice(), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/', verbosity: 0 }), page = await (await task.promise).getPage(1);
  const viewport = page.getViewport({ scale: 2100 / page.getViewport({ scale: 1 }).width }), c = createCanvas(2100, Math.round(viewport.height)), ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c as never, canvasContext: ctx as never, viewport }).promise;
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  await task.destroy();
  return { data: data as unknown as Uint8ClampedArray, width, height };
}

/** The same page photographed with a phone: lying askew on a table, seen at an angle, a shadow across it, grain, a little out of focus, JPEG. */
export async function photo(page: Raster): Promise<Raster> {
  const W = 2100, H = 2800, q: [number, number][] = [[150, 130], [1985, 95], [2030, 2690], [95, 2650]], T = fitHomography(q, [[0, 0], [page.width, 0], [page.width, page.height], [0, page.height]]), c = createCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H), px = img.data; // asking the canvas for .data is slow, once is enough
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = T[6] * x + T[7] * y + T[8], u = (T[0] * x + T[1] * y + T[2]) / z, v = (T[3] * x + T[4] * y + T[5]) / z, on = u >= 1 && v >= 1 && u < page.width - 2 && v < page.height - 2, a = (u - 0.5) | 0, b = (v - 0.5) | 0;
    let g = 62;
    if (on) { const i = (Math.max(1, b) * page.width + Math.max(1, a)) * 4, r = page.width * 4; g = (page.data[i] + page.data[i - 4] + page.data[i + 4] + page.data[i - r] + page.data[i + r] + page.data[i + r + 4]) / 6; }
    const light = (on ? 0.9 - 0.1 * (x / W) - 0.08 * (y / H) : 1) * (1 - 0.28 / (1 + Math.exp((1500 - x - 0.35 * y) / -60))), n = (rnd() + rnd() + rnd() - 1.5) * 7, o = (y * W + x) * 4;
    px[o] = g * light + n + 3; px[o + 1] = g * light + n; px[o + 2] = g * light + n - 7; px[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const back = await loadImage(c.toBuffer('image/jpeg', 78)), d = createCanvas(W, H), e = d.getContext('2d');
  e.drawImage(back, 0, 0);
  return { data: e.getImageData(0, 0, W, H).data as unknown as Uint8ClampedArray, width: W, height: H };
}
