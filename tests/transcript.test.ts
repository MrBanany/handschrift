import { describe, expect, it } from 'vitest';
import { SCAN_PROMPT } from '../src/scan/prompt';
import { parseTranscript, SCAN_MAX, words } from '../src/scan/transcript';
import { cpu } from './cpu';

type Pages = [number, string[]][];
const flat = (l: (string | null)[]) => l.map((w) => w ?? '#').join(' ');
const read = (raw: string) => { const t = parseTranscript(raw); return { pages: [...t.pages].map(([n, ls]) => [n, ls.map(flat)]), complete: t.complete }; };
const reads = (raw: string, pages: Pages, complete = true) => expect(read(raw)).toEqual({ pages, complete });

const plain: Pages = [[1, ['Die Zelle', 'ist # klein']], [2, ['Ende gut']]];
const T = 'HANDSCHRIFT 1\nSEITE 1\n1| Die Zelle\n2| ist [?] klein\nSEITE 2\n1| Ende gut\nENDE';
const number = (style: string) => T.replace(/^(\d)\| /gm, style);

describe('dieselbe Antwort in vielen Formen', () => {
  it.each<[string, string, boolean?]>([
    ['Knopf „Code kopieren“', `text\nCode kopieren\n${T}`],
    ['viel Gerede ohne Codeblock', `Hinweise:\n1. Ich habe alles abgeschrieben.\n2. Unsicheres ist markiert.\n\n${T}\n\nSag Bescheid!\n- Der Rest war gut lesbar.\n- Viel Erfolg!`],
    ['ganzer Chat samt Prompt kopiert', `${SCAN_PROMPT}\n\n${T}`],
    ['fett', T.replace(/^(SEITE \d|\d\||ENDE)/gm, '\n**$1**')],
    ['Codeblock je Seite', '### Seite 1 von 2\n```text\n1| Die Zelle\n2| ist [?] klein\n```\n### Seite 2 von 2\n```text\n1| Ende gut\n```\nENDE'],
    ['Codeblock je Seite, keine Nummern', '**Seite 1**\n```\nDie Zelle\nist [?] klein\n```\n**Seite 2**\n```\nEnde gut\n```\nMehr war nicht drauf.', false],
    ['keine Nummern, Gerede', 'Gerne! Hier ist die Abschrift:\n\nSEITE 1\nDie Zelle\nist [?] klein\n\nSEITE 2\nEnde gut\nENDE\n\nMöchtest du noch etwas?'],
    ['keine Nummern, kein ENDE, Rückfrage', 'SEITE 1\nDie Zelle\nist [?] klein\n\nSEITE 2\nEnde gut\n\nSoll ich noch eine Seite abschreiben?', false],
    ...['$1 | ', '$1|\t', '$1. ', '$1) ', '($1) ', '$1: ', '$1 – ', '$1 ', '$1\t', 'Zeile $1: ', 'Zeile $1 | ', '- $1| ', '> $1| ', '$1\\| ', '$1│ '].map((s): [string, string] => [`Nummern als ${JSON.stringify(s)}`, number(s)]),
    ['Strich einmal vergessen', T.replace('2|', '2')],
    ['Titel neben der Seite', T.replace('SEITE 1', '=== SEITE 1: Biologie ===').replace('SEITE 2', '[Seite 2/2]')],
    ['englisch', 'Here is the transcription:\n\nPAGE 1\nLine 1: Die Zelle\nLine 2: ist [illegible] klein\nPAGE 2\nLine 1: Ende gut\nEND'],
    ['Tabelle', '**SEITE 1**\n\n| Nr. | Text |\n|---|---|\n| 1 | Die Zelle |\n| 2 | ist [?] klein |\n\n**SEITE 2**\n\n| Nr. | Text |\n|---|---|\n| 1 | Ende gut |', false],
    ['Zitat', T.replace(/^(\d\| )?/gm, '> ')],
    ['Windows-Zeilen', T.replace(/\n/g, '\r\n')],
    ['unsichtbare Zeichen', T.replace(/\| /g, '|\u00a0').replace(/^(\d)/gm, '\u200b$1').replace('Zelle', 'Zel\u00adle\u2060')],
    ['breite Zeichen', T.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0))],
    ['HTML', T.replace(/\n/g, '<br>').replace(/ /g, '&nbsp;')],
    ['alles in einer Zeile', T.replace(/\n/g, ' ')],
    ['Seiten vertauscht', 'SEITE 2\n1| Ende gut\nSEITE 1\n1| Die Zelle\n2| ist [?] klein\nENDE'],
    ['Nummern laufen über die Seiten', T.replace('1| Ende', '3| Ende')],
    ['ENDE mit Nummer, leere Seite', T.replace('ENDE', 'SEITE 3\n1| [keine Handschrift]\nENDE SEITE 3\n2| ENDE')],
  ])('%s', (_, raw, complete) => reads(raw, plain, complete));

  it.each<[string, string, boolean?]>([
    ['Seiten als Schlüssel', '{"SEITE 1": ["1| Die Zelle", "2| ist [?] klein"], "SEITE 2": ["1| Ende gut"]}'],
    ['Nummern als Schlüssel', '{"seite_1": {"1": "Die Zelle", "2": "ist [?] klein"}, "seite_2": {"1": "Ende gut"}}'],
    ['Zeilen als Objekte', '{"handschrift": 1, "sprache": "Deutsch", "seiten": [{"nummer": 1, "zeilen": [{"nr": 1, "text": "Die Zelle"}, {"nr": 2, "text": "ist [?] klein"}]}, {"nummer": 2, "zeilen": [{"nr": 1, "text": "Ende gut"}]}]}'],
    ['eine flache Liste', '[{"seite":1,"zeile":1,"text":"Die Zelle"},{"seite":1,"zeile":2,"text":"ist [?] klein"},{"seite":2,"zeile":1,"text":"Ende gut"}]'],
    ['Wörter einzeln', '{"seiten":[{"zeilen":[["Die","Zelle"],["ist","[?]","klein"]]},{"zeilen":[["Ende","gut"]]}]}'],
    ['alles in einem Text', JSON.stringify({ transkription: T })],
    ['in zwei Teilen, Komma zu viel', '```json\n{"seiten":[{"seite":1,"zeilen":["Die Zelle",]}]}\n```\nRest:\n```json\n{"seiten":[{"seite":1,"zeilen":["ist [?] klein"]},{"seite":2,"zeilen":["Ende gut"]}]}\n```'],
    ['abgeschnitten', '```json\n{"seiten":[{"seite":1,"zeilen":[{"nr":1,"text":"Die Zelle"},{"nr":2,"text":"ist [?] klein"}]},{"seite":2,"zeilen":[{"nr":1,"text":"Ende gut"},{"nr":2,"te', false],
  ])('JSON: %s', (_, raw, complete) => reads(raw, plain, complete));
});

describe('geteilte und doppelte Antworten', () => {
  const four: Pages = [[1, ['Die Zelle', 'ist klein', 'und rund', 'sie lebt']]];
  it.each<[string, string]>([
    ['mitten in der Zeile abgebrochen, Codeblock nie geschlossen', '```\nSEITE 1\n1| Die Zelle\n2| ist kl\nHier der Rest:\n```\nSEITE 1\n2| ist klein\n3| und rund\n4| sie lebt\nENDE\n```'],
    ['ohne Nummern, letzte Zeile noch einmal', '```\nSEITE 1\nDie Zelle\nist klein\n```\nweiter\n```\nSEITE 1\nist klein\nund rund\nsie lebt\nENDE\n```'],
    ['zählt nach „weiter“ wieder ab 1', 'SEITE 1\n1| Die Zelle\n2| ist klein\n\nSEITE 1 (Fortsetzung)\n1| ist klein\n2| und rund\n3| sie lebt\nENDE'],
    ['fängt ohne Überschrift von vorn an', '1| Die Zelle\n2| ist\n```\n1| Die Zelle\n2| ist klein\n3| und rund\n4| sie lebt\nENDE\n```'],
    ['gibt eine Nummer doppelt', 'SEITE 1\n1| Die Zelle\n2| ist klein\n2| und rund\n3| sie lebt\nENDE'],
    ['bricht eine Zeile ohne Nummer um', 'SEITE 1\n1| Die Zelle\n2| ist klein\nund rund\n3| sie lebt\nENDE\nFertig!'],
    ['schickt eine bessere Fassung nach', '```\nSEITE 1\n1| Die Kelle\n2| ist klein\n3| und rund\n4| sie lebt\nENDE\n```\nGeprüft:\n```\nSEITE 1\n1| Die Zelle\n2| ist klein\n3| und rund\n4| sie lebt\nENDE\n```'],
  ])('%s', (_, raw) => reads(raw, four));
  it('merkt, dass nach dem ersten ENDE noch etwas fehlt', () => reads('SEITE 1\n1| Die Zelle\nENDE\nSEITE 2\n1| Ende', [[1, ['Die Zelle']], [2, ['Ende']]], false));
});

it.each([
  'Ich kann das nicht lesen.',
  'Es tut mir leid, aber ich kann die Handschrift auf den Bildern nicht lesen.\n\nMögliche Gründe:\n- Das Bild ist unscharf\n- Die Datei enthält keine Bilder\n\nBitte lade die Seiten als Foto hoch.',
  "I'm sorry, but I can't read the handwriting in this file.",
  `\`\`\`\n${/antworte nur: "(.*?)"/.exec(SCAN_PROMPT)![1]}\n\`\`\``,
  'Die Notizen behandeln den Aufbau der Zelle und erklären, wie Mitochondrien, Zellkern und Membran zusammenarbeiten, um Energie zu gewinnen und zu speichern.\n\nDanach geht es um die Zellatmung.\n\nZum Schluss folgt eine Übersicht.',
  SCAN_PROMPT,
])('keine Abschrift: %.40s', (raw) => reads(raw, [], false));

describe('Notizen, die wie das Format aussehen', () => {
  const own = ['1. Aufgabe', '3 und 4', '2. Aufgabe', '12 | 3 = 4', '- Punkt', '* Stern *', 'A → B', 'Seite 57', 'siehe Blatt 3', 'Ende', '|x| = 2', '12:30 Uhr', '„nähmlich" u. daß', 'a*b*c', 'wer_bin_ich', 'Was???'];
  it('mit Zeilennummern', () => reads(`SEITE 1\n${own.map((l, i) => `${i + 1}| ${l}`).join('\n')}\nENDE`, [[1, own]]));
  it('mit Doppelpunkt-Nummern', () => reads(`SEITE 1\n${own.map((l, i) => `${i + 1}: ${l}`).join('\n')}\nENDE`, [[1, own]]));
  it('ohne Zeilennummern', () => reads(`SEITE 1\n${own.join('\n')}\nSEITE 2\n1. Weltkrieg\nvon 1914 an\nENDE`, [[1, own], [2, ['1. Weltkrieg', 'von 1914 an']]]));
});

it.each([
  ['# Zelle ist **wichtig** und *klein*, ==sehr==', 'Zelle ist wichtig und klein, sehr'],
  ['ein ~~falsches Wort~~ und <s>noch</s> <u>eins</u>', 'ein # # und # eins'],
  ['$H_2O$, H_2O, CO<sub>2</sub>, m^2, 10^{-3}, Na^+', 'H₂O, H₂O, CO₂, m², 10⁻³, Na⁺'],
  ['Licht $\\rightarrow$ A \\to B -> C => D bei $90^\\circ$', 'Licht → A → B → C ⇒ D bei 90°'],
  ['also $\\frac{1 + x}{2} \\cdot m = 5\\,\\text{kg}$ und \\(x = 3\\)', 'also # · m = 5 kg und x = 3'],
  ['Zell\\- \\*Stern\\* \\[-\\] gut \\[?\\] 1\\. Teil', 'Zell- *Stern* # gut # 1. Teil'],
  ['(unleserlich) Zel[?] ?? [Skizze einer Zelle] (siehe Buch) ____', '# # # # (siehe Buch) #'],
  ['u\u0308ber Zell\u00adatmung ist Zell\u00ad', 'über Zellatmung ist Zell-'],
  ['a &amp; b &lt; c &auml; &#39;x&#39;', "a & b < c ä 'x'"],
  ['Die Zelle【4:1†source】 lebt [cite: 3] gut', 'Die Zelle lebt gut'],
])('Zeile: %s', (raw, want) => expect(flat(words(raw))).toBe(want));

describe('Blöcke: Tabelle und verstreuter Text', () => {
  const B = 'SEITE 1\nBLOCK links 5, oben 10, rechts 45, unten 60\n1| Organ\n2| Herz\nBLOCK links 50, oben 12, rechts 95, unten 40\n3| pumpt Blut\nSEITE 2\n1| ganz normal\nENDE';
  const want = new Map([[1, [{ from: 0, box: [0.05, 0.1, 0.45, 0.6] }, { from: 2, box: [0.5, 0.12, 0.95, 0.4] }]]]), pages: Pages = [[1, ['Organ', 'Herz', 'pumpt Blut']], [2, ['ganz normal']]];
  it.each([
    ['wie verlangt', B],
    ['Nummern beginnen je Block neu', B.replace('3|', '1|')],
    ['mit Prozentzeichen und Nummer', B.replace(/BLOCK links (\d+), oben (\d+), rechts (\d+), unten (\d+)/g, '**BLOCK 1: $1 %, $2 %, $3 %, $4 %**')],
    ['bis 1000 gezählt', B.replace(/BLOCK .*/g, (l) => l.replace(/\d+/g, '$&0'))],
    ['nach „weiter“ wiederholt', B.replace('3| pumpt', '```\n\n```\nBLOCK links 50, oben 12, rechts 95, unten 40\n3| pumpt')],
  ])('%s', (_, raw) => { reads(raw, pages); expect(parseTranscript(raw).blocks).toEqual(want); });
  it('ohne brauchbare Zahlen bleibt es eine normale Seite, und „Block“ im Text ist Text', () => {
    expect(parseTranscript('SEITE 1\nBLOCK links oben\n1| Block 3 4 5 6\n2| gut\nENDE')).toEqual({ pages: new Map([[1, [['Block', '3', '4', '5', '6'], ['gut']]]]), complete: true });
  });
});

it('bleibt auch bei langem Unsinn schnell', () => {
  const t0 = cpu();
  for (const u of ['**a ', '`', '```\n', '["a",\n', '<s>', '1| a\n', '__a ', '\\(']) parseTranscript(u.repeat(SCAN_MAX / u.length));
  expect(cpu() - t0).toBeLessThan(15_000);
}, 120_000);
