import { describe, expect, it } from 'vitest';
import { parseAnswers } from '../src/sheet/answers';
import { labelSpot, numberFields } from '../src/sheet/picture';
import { BLIND, PROMPT_END, SAY, SAY_MORE, SAY_PDF, sheetPrompt } from '../src/sheet/prompt';

const t = (raw: string) => Object.fromEntries(parseAnswers(raw).texts);
const three = { 1: 'Madrid', 2: 'Rom', 3: 'Wien' };

describe('the answer as chat apps give it back', () => {
  it.each([
    ['code block with its name', '```text\nARBEITSBLATT 1\n1| Madrid\n2| Rom\n3| Wien\nENDE\n```'],
    ['copied with the button: no fence', 'ARBEITSBLATT 1\n1| Madrid\n2| Rom\n3| Wien\nENDE'],
    ['the whole ChatGPT page', `Du hast gesagt:\n${SAY}\nErdkunde für die KI.pdf\nPDF\nChatGPT hat gesagt:\nPlain text\nARBEITSBLATT 1\n1| Madrid\n2| Rom\n3| Wien\nENDE\nChatGPT kann Fehler machen. Überprüfe wichtige Informationen.`],
    ['the whole Gemini page', 'Gemini\nUnterhaltung mit Gemini\nGemini hat gesagt\nARBEITSBLATT 1\n1| Madrid\n2| Rom\n3| Wien\nENDE\nGemini ist eine KI und kann Fehler machen.'],
    ['explained before and after', 'Gerne! Hier sind die 3 Lösungen für dein Blatt:\n\n1| Madrid\n2| Rom\n3| Wien\n\nWenn du möchtest, erkläre ich dir:\n1. die Hauptstädte\n2. die Sprachen'],
    ['rendered, all in one line', 'ARBEITSBLATT 1 1| Madrid 2| Rom 3| Wien ENDE'],
    ['rendered, partly in one line', '1| Madrid 2| Rom\n\n3| Wien ENDE'],
    ['bar escaped', '1\\| Madrid\n2\\| Rom\n3\\| Wien'],
    ['full width and box bars', '1｜ Madrid\n2│ Rom\n3¦ Wien'],
    ['markdown list with bars', '- 1| Madrid\n- **2**| Rom\n* 3 | **Wien**'],
    ['table', '| Feld | Antwort |\n|------|---------|\n| 1 | Madrid |\n| 2 | **Rom** |\n| Feld 3 | Wien |'],
    ['table with the task in it', '| Feld | Aufgabe | Antwort |\n|:--|:--|:--|\n| 1 | Hauptstadt von Spanien | Madrid |\n| 2 | Hauptstadt von Italien | Rom |\n| 3 | Österreich | Wien |'],
    ['table with a reason after it', '| Nr. | Lösung | Begründung |\n|---|---|---|\n| 1 | Madrid | Hauptstadt |\n| 2 | Rom | Hauptstadt |\n| 3 | Wien | Hauptstadt |'],
    ['table copied from the page', 'Feld\tAntwort\n1\tMadrid\n2\tRom\n3\tWien'],
    ['wide table copied from the page', 'Feld\tAufgabe\tAntwort\n1\tSpanien\tMadrid\n2\tItalien\tRom\n3\tÖsterreich\tWien'],
    ['"Feld 3:"', 'Hier die Antworten:\n\nFeld 1: Madrid\nFeld 2: Rom\nFeld 3: Wien'],
    ['"Feld 3:" bold in a list', '* **Feld 1:** Madrid\n* **Feld 2**: Rom\n* **Feld 3 (Aufgabe 2b):** Wien'],
    ['as in the text of the file', '[Feld 1] Madrid\n[Feld 2]: Rom\n[Feld 3] Wien'],
    ['headings', '### Feld 1\n\nMadrid\n\n### Feld 2\n\nRom\n\n**Feld 3**\nWien\n\nSag Bescheid, wenn du mehr brauchst.'],
    ['with dashes', 'Feld 1 – Madrid\nFeld 2 - Rom\nFeld 3 → Wien'],
    ['grouped by task', '**Aufgabe 1**\n1| Madrid\n2| Rom\n\n**Aufgabe 2: Österreich**\n3| Wien'],
    ['Gemini with sources', '[cite_start]1| Madrid [cite: 3]\n[cite_start]2| Rom [cite: 3, 4]\n3| Wien'],
    ['plain list', '1. Madrid\n2. Rom\n3. Wien'],
    ['the bar forgotten once', '1| Madrid\n2: Rom\n3| Wien'],
    ['two tries, the later one counts', '1| Paris\n2| Rom\n3| Bern\nENDE\n\nDu hast recht, hier noch einmal:\n\n1| Madrid\n2| Rom\n3| Wien\nENDE'],
    ['JSON', '```json\n{ "1": "Madrid", "Feld 2": "Rom", "3": "Wien" }\n```'],
  ])('%s', (_, raw) => { expect(t(raw)).toEqual(three); expect(parseAnswers(raw).lost).toEqual([]); });

  it('formulas: bars, LaTeX brackets, lines without a number', () => {
    expect(t('1| $3x = 18 \\quad | :3$\n1| $x = 6$\n2| \\(|x| = 5\\)\n3| \\(\\frac{1}{2}\\)')).toEqual({ 1: '$3x = 18 \\quad | :3$\n$x = 6$', 2: '\\(|x| = 5\\)', 3: '\\(\\frac{1}{2}\\)' });
    expect(t('1| $3x - 6 = 2x + 5$\n$3x = 2x + 11$\nx = 11 | Probe\n2| Rom\nENDE')).toEqual({ 1: '$3x - 6 = 2x + 5$\n$3x = 2x + 11$\nx = 11 | Probe', 2: 'Rom' });
    expect(t('```\n1| $2x = 10| :2$\n1| 2x = 10| :2\n2| Rom\n```')).toEqual({ 1: '$2x = 10| :2$\n2x = 10| :2', 2: 'Rom' });
    expect(t('| Feld | Antwort |\n|---|---|\n| 1 | x = 3<br>y = 4 |\n| 2 | \\|x\\| = 5 |')).toEqual({ 1: 'x = 3\ny = 4', 2: '|x| = 5' });
  });

  it('crosses and empty fields', () => {
    expect(t('1| [x]\n2| ☒\n3| [ ]\n4| *[leer]*\n5| X\n6| ☑️')).toEqual({ 1: 'x', 2: 'x', 3: '', 4: '', 5: 'X', 6: 'x' });
  });

  it('a missing number stays missing', () => expect(t('1| Madrid\n3| Wien\nENDE')).toEqual({ 1: 'Madrid', 3: 'Wien' }));

  it('what belongs to no field is named, never put into one', () => {
    for (const [raw, lost] of [
      ['1| Madrid\n2-3| Rom\n4| Wien', ['2-3| Rom']], ['1| Madrid\n3a| Rom\n4| Wien', ['3a| Rom']], ['Felder 2 und 3: Rom\n\n1| Madrid\n\nDie Antwort ist Rom.\n\n4| Wien', ['Die Antwort ist Rom.']],
      ['0| Rom\n1| Madrid\n4| Wien', ['0| Rom']], ['Feld 1: Madrid\n\nFeld 2 – 3: Rom\n\nFeld 4: Wien', ['Feld 2 – 3: Rom']],
    ] as const) { expect(t(raw)).toEqual({ 1: 'Madrid', 4: 'Wien' }); expect(parseAnswers(raw).lost).toEqual(lost); }
    expect([...parseAnswers('3| Wien\n4 Rom\n5| Bern').unsure]).toEqual([3]);
  });

  it('says when the numbers may mean something else', () => {
    expect(parseAnswers('1. Madrid\n2. Rom').loose).toBe(true);
    expect(parseAnswers('| Feld | Land | Stadt |\n|---|---|---|\n| 1 | Spanien | Madrid |')).toMatchObject({ loose: true, texts: new Map([[1, 'Madrid']]) });
    for (const raw of ['1| Madrid', 'Feld 1: Madrid', '| Feld | Antwort |\n|---|---|\n| 1 | Madrid |', BLIND, 'Ich habe das Arbeitsblatt als PDF ausgefüllt.']) expect(parseAnswers(raw).loose).toBe(false);
    expect(t('1. Madrid\n2. Rom\n\nErklärung:\n\n1. Madrid liegt in der Mitte.\n2. Rom liegt am Tiber.')).toEqual({ 1: 'Madrid', 2: 'Rom' });
  });
});

it('the prompt: for pictures and for text, in letters a PDF font has', () => {
  const of = (pdf: boolean) => sheetPrompt([{ nr: 1, page: 1, room: 'höchstens 9 Zeichen' }], pdf), ask = of(true);
  for (const s of ['als Bild', '[Feld 3]', BLIND]) expect(ask).toContain(s);
  expect(of(false)).not.toContain('[Feld 3]'); expect(of(false)).toContain(BLIND);
  for (const a of [ask, of(false)]) expect(a.endsWith(PROMPT_END)).toBe(true);
  expect(new Set([SAY, SAY_MORE, SAY_PDF]).size).toBe(3);
  expect(ask + SAY).toMatch(/^[\n\x20-\x7e\xa0-\xff]*$/);
});

describe('the number of a field', () => {
  const free = () => false, row = (w: number, h = w, rows = 0) => [...Array(12)].map((_, i) => ({ x: 20 + i * w, y: 50, w, h, rows }));
  const inside = (l: { x: number; y: number; w: number; h: number }, f: { x: number; y: number; w: number; h: number }) => l.x >= f.x && l.y >= f.y && l.x + l.w <= f.x + f.w && l.y + l.h <= f.y + f.h;
  it.each([4, 5, 6, 7, 8, 9, 12])('boxes of %i mm side by side: each number in its own, also bigger on a phone', (w) => {
    const all = row(w);
    for (const size of [1, 1.7]) all.forEach((f, i) => { const l = labelSpot(f, i + 15, free, size, all); expect(inside(l, f)).toBe(true); expect(l.h).toBeGreaterThan(2); });
  });
  it('short lines for single letters, too', () => { const all = row(6, 9, 1); all.forEach((f, i) => expect(inside(labelSpot(f, i + 95, free, 1, all), f)).toBe(true)); });
  it('a box to tick stays free, and the number near no other box', () => {
    const all = [{ x: 50, y: 50, w: 4, h: 4, rows: 0 }, { x: 58, y: 50, w: 4, h: 4, rows: 0 }], l = labelSpot(all[1], 12, free, 1, all);
    expect(inside(l, all[1])).toBe(false); expect(l.x > 62 || l.y > 54 || l.y + l.h < 50).toBe(true);
  });
  it('leaves a printed number in the corner alone', () => {
    const f = { x: 50, y: 50, w: 8, h: 8, rows: 0 }, l = labelSpot(f, 7, (x, y) => x < 52 && y < 52, 1, [f]);
    expect(inside(l, f)).toBe(true); expect(l.x >= 52 || l.y >= 52).toBe(true);
  });
});

it('a number given to the AI is never given again', () => {
  const f = [{ nr: 0 }, { nr: 0 }, { nr: 0 }];
  numberFields(f, 0); expect(f.map((q) => q.nr)).toEqual([1, 2, 3]);
  const later = [{ nr: 0 }, f[0], f[1], { nr: 0 }]; // the third deleted, two new ones
  numberFields(later, 3); expect(later.map((q) => q.nr)).toEqual([4, 1, 2, 5]);
});

describe('answers found in the review and in a real chat', () => {
  it('a number that comes back alone: the new text counts, the old one is named', () => {
    expect(parseAnswers('1| a\n2| b\n1| c')).toMatchObject({ texts: new Map([[1, 'c'], [2, 'b']]), unsure: new Set([1]), lost: ['1| a'] });
    expect(parseAnswers('1| a\n2| b\n3| d\n2| c\n4| e')).toMatchObject({ unsure: new Set([2]), lost: ['2| b'] });
    expect(parseAnswers('1| a\n2| b\n3| c\n1| d\n2| e\n3| f')).toMatchObject({ texts: new Map([[1, 'd'], [2, 'e'], [3, 'f']]), unsure: new Set(), lost: [] });
  });
  it('a big number before a bar is no field', () => {
    expect(t('2| x = 12 500| :5\n3| Rom')).toEqual({ 2: 'x = 12 500| :5', 3: 'Rom' });
    expect(t('9| 10 11| 12')).toEqual({ 9: '10 11| 12' });
    expect(t('1| Es sind 480| Ende')).toEqual({ 1: 'Es sind 480| Ende' });
  });
  it('no space behind the bar, also all in one line', () => {
    expect(t('1|[leer]\n2|CO₂\n3|11/12')).toEqual({ 1: '', 2: 'CO₂', 3: '11/12' });
    expect(t('ARBEITSBLATT 1 1|Madrid 2|Rom 3|Wien ENDE')).toEqual(three);
    expect(t('1| Der Betrag 3|x| ist 2|y|')).toEqual({ 1: 'Der Betrag 3|x| ist 2|y|' });
  });
  it('the format broken: numbers with a bracket, read but with a warning', () => {
    const a = parseAnswers('text\nARBEITSBLATT\n\n1) \n2) 02.01.2027\n3) 11/12\n\n6) 3(x−2) = 2x+5\n   3x−6 = 2x+5\n   x = 11\n\n9) x²−6x+5 = 0\n   x₁ = 1, x₂ = 5\n\nENDE\n\nChatGPT ist KI und kann Fehler machen.');
    expect(Object.fromEntries(a.texts)).toEqual({ 1: '', 2: '02.01.2027', 3: '11/12', 6: '3(x−2) = 2x+5\n3x−6 = 2x+5\nx = 11', 9: 'x²−6x+5 = 0\nx₁ = 1, x₂ = 5' });
    expect(a).toMatchObject({ loose: true, complete: true, lost: [] });
  });
});

describe('the AI teaches instead of answering', () => {
  it.each([
    'Lass uns das gemeinsam angehen! Fangen wir mit Aufgabe 1 an.\n\nWas ist der gemeinsame Nenner von $\\frac{3}{4}$ und $\\frac{1}{6}$?',
    'Klar, Schritt für Schritt.\n\n**Aufgabe 1a)**\n3/4 + 1/6\n\n1. Was ist der kleinste gemeinsame Nenner von 4 und 6?\n2. Wie erweiterst du die beiden Brüche?\n\nSchreib mir deine Idee!',
    'Lass uns starten!\n\n1) Welche Klasse besuchst du?\n2) Was weißt du schon über Brüche? 🙂\n3) Womit sollen wir anfangen?',
  ])('its questions are no answers: %#', (s) => expect(parseAnswers(s).texts.size).toBe(0));
  it('questions in the format asked for stay answers', () => {
    expect(t('1| Where do you live?\n2| What is your name?\nENDE')).toEqual({ 1: 'Where do you live?', 2: 'What is your name?' });
    expect(t('1. Madrid\n2. Rom\n3. Wien?')).toEqual({ 1: 'Madrid', 2: 'Rom', 3: 'Wien?' });
  });
});
