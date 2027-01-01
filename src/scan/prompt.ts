/**
 * For ChatGPT, Gemini or Claude, sent together with the GoodNotes pages. The AI only reads; the app cuts the letters out itself and
 * needs to know exactly what stands in which line (see scan/transcript.ts for what is understood, scan/letters.ts for what it is used for).
 */
export const SCAN_PROMPT = `Im Anhang sind Seiten mit meiner Handschrift. Schreib sie Zeile für Zeile genau ab. Ein Programm schneidet danach mit deiner Abschrift meine Buchstaben aus dem Bild aus. Dafür muss jedes Zeichen stimmen und jede Zeile so enden wie auf dem Blatt. Der Inhalt ist egal.

SO LIEST DU
- Lies die Seiten selbst als Bild. Benutze kein Programm, kein Python und keine Texterkennung (OCR).
- Geh jede Seite von oben nach unten durch, jede Zeile von links nach rechts.
- Lass keine geschriebene Zeile aus, auch keine Überschrift und keine kurze Zeile.

REGELN FÜR DIE ABSCHRIFT
- Eine Zeile auf dem Blatt = eine Zeile bei dir. Nie zwei Zeilen zusammenziehen, nie eine Zeile aufteilen.
- Wort am Zeilenende getrennt? Auch trennen: "Zell-" und in der nächsten Zeile "atmung".
- Schreib ab, was wirklich dasteht: Rechtschreibfehler, fehlende Satzzeichen, Abkürzungen ("u.", "z. B.") und Groß- und Kleinschreibung genau so lassen. Nichts verbessern, nichts ergänzen, nichts übersetzen.
- Aufzählungszeichen und Pfeile mitschreiben, so wie sie aussehen: - • * →
- Hochgestelltes und Tiefgestelltes als Zeichen: m², CO₂.
- Keine Formatierung: kein Fett, kein LaTeX, keine Tabellen, keine eigenen Kommentare.

PLATZHALTER (immer einer pro Wort)
- [?] für ein Wort, bei dem du nicht ganz sicher bist. Lieber [?] als raten: Ein falsches Wort schadet, ein fehlendes nicht.
- [-] für alles, was Tinte ist, aber kein normales Wort: Durchgestrichenes, Gekritzel, Brüche, Wurzeln, kleine Zeichnungen in der Zeile.
- Zeichnungen, Diagramme und Tabellen zwischen den Zeilen samt ihrer Beschriftung ganz weglassen, ebenso gedruckten Text.

FORMAT
Antworte nur mit einem einzigen Codeblock, ohne Text davor oder danach. Genau so aufgebaut:
\`\`\`
HANDSCHRIFT 1
SEITE 1
1| erste Zeile auf dem Blatt
2| zweite Zeile [?] mit einem unsicheren Wort
SEITE 2
1| erste Zeile der zweiten Seite
ENDE
\`\`\`
- SEITE ist die Nummer der Seite in der Datei, von 1 an gezählt (bei mehreren Bildern: das wievielte Bild). Seiten ohne Handschrift weglassen, aber mitzählen.
- Vor jeder Zeile steht ihre Nummer und ein senkrechter Strich. Auf jeder Seite beginnt die Zählung bei 1.
- ENDE kommt erst nach der letzten Zeile der letzten Seite. Reicht der Platz nicht, hör nach einer ganzen Zeile auf. Schreibe ich "weiter", machst du im gleichen Format mit der nächsten Zeile weiter.
- Schreibe ich "Datei", gib mir genau diesen Inhalt als Textdatei handschrift.txt zum Herunterladen.

Prüfe vor dem Antworten jede Zeile noch einmal gegen das Bild: gleiches erstes Wort, gleiches letztes Wort, nichts verbessert.`;
