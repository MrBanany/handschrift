import { describe, expect, it } from 'vitest';
import { fileName, sheetName } from '../src/export/name';
import { title } from '../src/verlauf';

const day = new Date(2027, 0, 2);
/** [text, chosen subject, name] */
const TEXTS: [string, string, string][] = [
  ['Klar, hier ist die Lösung:\n\n## Lösung zu Aufgabe 3: Nullstellen\n$f(x) = x^2 - 4$\n$x_1 = 2$', 'andere', 'Mathe Nullstellen Nr. 3'],
  ['## Der Blutkreislauf des Menschen\nDas Herz pumpt das Blut durch den Körper.', 'andere', 'Bio Blutkreislauf'],
  ['# Zusammenfassung: Die Fotosynthese 🌱\nPflanzen stellen Zucker her.', 'andere', 'Bio Fotosynthese'],
  ['## Ursachen der Französischen Revolution\n- Hunger\n- Schulden', 'andere', 'Geschichte Franz. Revolution'],
  ['**S. 42 Nr. 3**\n$2x + 3 = 11$\n$x = 4$', 'mathe', 'Mathe S. 42 Nr. 3'],
  ['3x + 5 = 20\n3x = 15\nx = 5', 'andere', 'Mathe 2.1'],
  ['$a^2 + b^2 = c^2$\n$c = 5$', 'mathe', 'Mathe 2.1'],
  ['Um die Nullstellen zu finden, setzen wir f(x) = 0.\nx^2 = 9\nDie Nullstellen sind 3 und -3.', 'andere', 'Mathe Nullstellen'],
  ['## Schritt-für-Schritt-Lösung\nWir leiten ab: die Ableitung von x^2 ist 2x.\nDie Ableitung von 5 ist 0.', 'andere', 'Mathe Ableitungen'],
  ['Das Gedicht „Mondnacht“ von Eichendorff beschreibt eine Nacht.\nDas Gedicht hat drei Strophen.', 'andere', 'Gedichtanalyse'],
  ['## Gedichtanalyse: Willkommen und Abschied\nDas Gedicht stammt von Goethe.', 'deutsch', 'Deutsch Gedichtanalyse'],
  ['My last holiday was great. We went to the sea and the weather was nice. I have a lot of photos of it.', 'andere', 'Englisch 2.1'],
  ['## My Summer Holiday\nWe went to the sea and it was great.', 'englisch', 'Englisch My Summer Holiday'],
  ['## Sollten Handys in der Schule erlaubt sein?\nHeutzutage hat fast jeder ein Handy. Ein Handy kann beim Lernen helfen. Doch das Handy lenkt auch ab.', 'andere', 'Hausaufgabe 2.1'],
  ['Die Gewaltenteilung\n- Legislative\n- Exekutive\n- Judikative', 'andere', 'Gewaltenteilung'],
  ['- Der Vulkan hat einen Schlot\n- Der Vulkan hat eine Magmakammer', 'andere', 'Erdkunde Vulkane'],
  ['Biologie – Die Zelle\nJede Zelle hat einen Kern.', 'andere', 'Bio Zelle'],
  ['Chemie: Redoxreaktionen\nElektronen werden übertragen.', 'andere', 'Chemie Redoxreaktionen'],
  ['Ja.', 'andere', 'Hausaufgabe 2.1'],
  ['', 'andere', 'Hausaufgabe 2.1'],
  ['', 'mathe', 'Mathe 2.1'],
  ['## Vor- und Nachteile von Atomkraft\n- billig\n- Müll', 'andere', 'Atomkraft'],
  ['## Berechnung des Flächeninhalts eines Dreiecks\nA = 12', 'andere', 'Mathe Flächeninhalt'],
  ['Name: Max Mustermann\nKlasse: 8b\nAufgabe 2\nDie Hauptstadt ist Canberra.', 'andere', 'Aufgabe 2'],
  ['Max Mustermann\nDie Hauptstadt von Australien ist Canberra.', 'andere', 'Hausaufgabe 2.1'],
  ['## Aufgabe 1\na) Der Stromkreis ist geschlossen.\nb) Im Stromkreis fließt Strom.', 'andere', 'Aufgabe 1'],
  ['Die Industrialisierung begann in England. Während der Industrialisierung wuchsen die Städte.', 'andere', 'Geschichte Industrialisierung'],
  ['Der Regenwald ist wichtig. Im Regenwald leben viele Tiere. Wir müssen den Regenwald schützen.', 'andere', 'Regenwald'],
];

describe('names like a pupil would give them', () => {
  it.each(TEXTS)('%j (%s)', (text, fach, name) => expect(fileName(text, fach, day)).toBe(name));

  it('a worksheet: the own file name stays, a camera or scanner name gives way to the printed text', () => {
    const print = 'Arbeitsblatt: Der Blutkreislauf\nName: ______\nAufgabe 1: Beschrifte das Herz.';
    expect(sheetName('IMG_1234.HEIC', print, undefined, day)).toBe('Bio Blutkreislauf');
    expect(sheetName('IMG_1234.HEIC', '', undefined, day)).toBe('Hausaufgabe 2.1');
    expect(sheetName('image.jpg', '', 'mathe', day)).toBe('Mathe 2.1');
    expect(sheetName('Scan 2027-01-02.pdf', 'Aufgabe 1\nRechne aus.', 'andere', day)).toBe('Hausaufgabe 2.1');
    expect(sheetName('WhatsApp Image 2027-01-02 at 14.03.11.jpeg', '', 'andere', day)).toBe('Hausaufgabe 2.1');
    expect(sheetName('Arbeitsblatt für die KI.pdf', 'Buch S. 12 Nr. 4', 'mathe', day)).toBe('Mathe S. 12 Nr. 4');
    expect(sheetName('AB Zellen 3.pdf', print, 'andere', day)).toBe('AB Zellen 3');
    expect(sheetName('Vulkane fertig.pdf', '', 'andere', day)).toBe('Vulkane');
    expect(sheetName('Bildung.pdf', '', 'andere', day)).toBe('Bildung');
  });

  it('is safe as a file name and the same for the list', () => {
    const t = '# Das ist eine sehr lange Überschrift: mit / und ? und * in ihr drin, die nicht endet';
    expect(fileName(t, 'andere', day)).not.toMatch(/[/\\:?*"<>|]/);
    expect(fileName(`## ${'x'.repeat(200)}`, 'andere', day).length).toBeLessThanOrEqual(40);
    expect(title(TEXTS[1][0], day.getTime())).toBe('Bio Blutkreislauf');
  });
});
