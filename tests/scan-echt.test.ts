import { describe, expect, it } from 'vitest';
import { oddWidth, wholeSign } from '../src/scan/collect';
import { parseTranscript, words } from '../src/scan/transcript';

// Echte Antwort von ChatGPT (ohne Anmeldung, 2.1.2027) auf SCAN_PROMPT und vier Seitenbilder in den Muster-Handschriften, samt dem, was beim Kopieren
// der ganzen Seite mitkommt. Texte: eigene Notizen, eigene Matheseite, Wikipedia "Photosynthese" (gekürzt), Brüder Grimm 1857 (gekürzt).
const ANSWER = `text
HANDSCHRIFT 1
SEITE 1
1| Bio, Mi: 14.10.
2| Die Zelle ist nämlich der kleinste
3| Baustein vom Körper
4| • Zellkern: enthält die DNA
5| • Mitochondrien = Kraftwerke
6| • Zellwand nur bei Pflanzen!!
7| Tiere haben keine Zellwand, weil sie
8| ein Skelet haben (S. 23)
9| ca. 200 versch. Zelltypen im Menschen
10| Wasser → durch die Membran
11| Wahrscheinlich kommt das im Test dran
12| HA bis Fr: Buch S. 24 Nr. 1 + 2
13| Was ist der Unterschied zwischen Pflanzen-
14| und Tierzellen?

SEITE 2
1| Hausaufgabe S. 47 Nr. 3
2| a) 3x + 5 = 20    b) 2(x - 4) = 6
3| 3x = 15           2x - 8 = 6
4| x = 5             2x = 14
5|                   x = 7
6| c) x² - 9 = 0
7| x = 3 oder x = -3
8| Probe: 3² - 9 = 9 - 9 = 0
9| Umfang: u = 2 · (7 + 4) = 22 cm
10| Fläche: A = 7 · 4 = 28 cm²
11| 45 % von 80 € sind 36 €
12| Antwort: Der Garten ist 28 m² groß.

SEITE 3
1| Photosynthese
2| Sie wird von Pflanzen, Algen und manchen
3| Bakterien betrieben. Dabei wird Lichtenergie
4| mit Hilfe von Farbstoffen wie Chlorophyll
5| in chemische Energie umgewandelt.
6| Diese wird dann genutzt, um aus energie-
7| armen Stoffen (vor allem CO₂ und H₂O)
8| energiereiche Verbindungen aufzubauen.
9| Man unterscheidet zwischen oxygen(er) und
10| anoxygenen Photosynthese. Bei der oxygenen
11| wird Sauerstoff (O₂) freigesetzt.
12| Aus dem Sauerstoff entsteht außerdem die
13| schützende Ozonschicht der Erdatmosphäre.

SEITE 4
1| Die Sterntaler
2| Es war einmal ein kleines Mädchen, dem war
3| Vater und Mutter gestorben, und es war so
4| arm, daß es kein Kämmerchen mehr hatte
5| darin zu wohnen und kein Bettchen mehr
6| darin zu schlafen. Es war aber gut und
7| fromm. Und weil es so von aller Welt
8| verlassen war, ging es im Vertrauen auf
9| den lieben Gott hinaus ins Feld. Da
10| begegnete ihm ein armer Mann, der sprach
11| "ach, gib mir etwas zu essen, ich bin so
12| hungerig." Es reichte ihm das ganze
13| Stückchen Brot und ging weiter.
14| Da kam ein Kind das jammerte und sprach
15| "es friert mich so an meinem Kopfe,
16| schenk mir etwas, womit ich ihn bedecken
17| kann." Da that es seine Mütze ab und
18| gab sie ihm.
ENDE

ChatGPT ist KI und kann Fehler machen.`;
const PAGES = [
  `Bio, Mi 14.10.
Die Zelle ist nähmlich der kleinste
Baustein vom Körper
• Zellkern: enthält die DNA
• Mitochondrien = Kraftwerke
• Zellwand nur bei Pflanzen!!
Tiere haben keine Zellwand, weil sie
ein Skelet haben (S. 23)
ca. 200 versch. Zelltypen im Menschen
Wasser → durch die Membran
Warscheinlich kommt das im Test drann
HA bis Fr: Buch S. 24 Nr. 1 + 2
Was ist der unterschied zwischen Pflanzen-
und Tierzellen?`,
  `Hausaufgabe S. 47 Nr. 3
a) 3x + 5 = 20 b) 2(x - 4) = 6
3x = 15 2x - 8 = 6
x = 5 2x = 14
x = 7
c) x² - 9 = 0
x = 3 oder x = -3
Probe: 3² - 9 = 9 - 9 = 0
Umfang: u = 2 · (7 + 4) = 22 cm
Fläche: A = 7 · 4 = 28 cm²
45 % von 80 € sind 36 €
Antwort: Der Garten ist 28 m² groß.`,
  `Photosynthese
Sie wird von Pflanzen, Algen und manchen
Bakterien betrieben. Dabei wird Lichtenergie
mit Hilfe von Farbstoffen wie Chlorophyll
in chemische Energie umgewandelt.
Diese wird dann genutzt, um aus energie-
armen Stoffen (vor allem CO₂ und H₂O)
energiereiche Verbindungen aufzubauen.
Man unterscheidet zwischen oxygener und
anoxygener Photosynthese. Bei der oxygenen
wird Sauerstoff (O₂) freigesetzt.
Aus dem Sauerstoff entsteht außerdem die
schützende Ozonschicht der Erdatmosphäre.`,
  `Die Sternthaler
Es war einmal ein kleines Mädchen, dem war
Vater und Mutter gestorben, und es war so
arm, daß es kein Kämmerchen mehr hatte
darin zu wohnen und kein Bettchen mehr
darin zu schlafen. Es war aber gut und
fromm. Und weil es so von aller Welt
verlassen war, gieng es im Vertrauen auf
den lieben Gott hinaus ins Feld. Da
begegnete ihm ein armer Mann, der sprach
„ach, gib mir etwas zu essen, ich bin so
hungerig.“ Es reichte ihm das ganze
Stückchen Brot und gieng weiter.
Da kam ein Kind das jammerte und sprach
„es friert mich so an meinem Kopfe,
schenk mir etwas, womit ich ihn bedecken
kann.“ Da that es seine Mütze ab und
gab sie ihm.`,
];

describe('echte Antwort von ChatGPT', () => {
  const t = parseTranscript(ANSWER);
  it('hat alle Seiten und Zeilen und ist fertig', () => {
    expect(t.complete).toBe(true);
    expect([...t.pages.values()].map((l) => l.length)).toEqual(PAGES.map((p) => p.split('\n').length));
  });
  it('weicht nur da ab, wo die KI die Rechtschreibung verbessert oder sich verlesen hat', () => {
    const wrong = PAGES.map((p, n) => p.split('\n').flatMap((l, i) => {
      const want = words(l), got = t.pages.get(n + 1)![i];
      expect(got.length).toBe(want.length); // kein Wort zu viel oder zu wenig
      return want.flatMap((w, k) => (w === got[k] ? [] : [`${w}>${got[k]}`]));
    }));
    expect(wrong).toEqual([
      ['Mi>Mi:', 'nähmlich>nämlich', 'Warscheinlich>Wahrscheinlich', 'drann>dran', 'unterschied>Unterschied'],
      [],
      ['oxygener>oxygen(er)', 'anoxygener>anoxygenen'],
      ['Sternthaler>Sterntaler', 'gieng>ging', '„ach,>"ach,', 'gieng>ging', '„es>"es'], // tiefe Anführungszeichen: collect.ts nimmt sie nicht als hohe
    ]);
  });
});

describe('von der KI verbesserte Wörter geben keine falschen Buchstaben', () => {
  it('zwei Buchstaben in einem Schnitt fallen durch ihre Breite auf ("nb" statt b in „Hirsenbrei“)', () => {
    expect(oddWidth(1.7, 0.8)).toBe(true);
    expect(oddWidth(0.4, 0.8)).toBe(true);
    expect(oddWidth(1.0, 0.8)).toBe(false);
    expect(oddWidth(0.6, 0.8)).toBe(false);
  });
  it('ein i ist kein Doppelpunkt ("Mi:" statt „Mi“)', () => {
    const sign = (tall: number) => {
      const w = { w: 12, h: 40, xh: 20 }, mask = new Uint8Array(w.w * w.h), box = (y: number, h: number) => { for (let v = y; v < y + h; v++) mask.fill(255, v * w.w + 4, v * w.w + 8); };
      box(2, 4); box(38 - tall, tall);
      return wholeSign(':', w, mask);
    };
    expect(sign(4)).toBe(true);
    expect(sign(18)).toBe(false);
  });
});
