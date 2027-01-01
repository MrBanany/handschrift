/**
 * For ChatGPT, Gemini or Claude, sent together with the GoodNotes pages, often as the only message of the chat (share sheet). The AI only reads; the
 * app cuts the letters out itself and needs to know exactly what stands in which line (scan/transcript.ts reads the answer, scan/page.ts uses it).
 * Two columns are read straight across because page.ts looks for the words line by line over the whole width: transcribed one column after the
 * other, it found 10 of 42 words of a test page, straight across all 42. OCR is ruled out but not Python: some chatbots need it to see a PDF as pictures.
 * The last line also marks the end of the prompt for transcript.ts.
 */
export const SCAN_PROMPT = `Schreib meine eigene Handschrift auf den angehängten Seiten genau ab, Zeile für Zeile. Ein Programm schneidet damit meine Buchstaben aus dem Bild aus. Es zählen jeder Buchstabe, die Reihenfolge der Wörter und jede Zeile, nicht der Inhalt. Fang sofort an, ohne Rückfrage.

LESEN
- Sieh dir jede Seite selbst als Bild an. Nimm keine Texterkennung (OCR) und keinen versteckten Text aus der Datei.
- Von oben nach unten, jede Zeile vom linken bis zum rechten Rand. Zwei Spalten nebeneinander: Was auf gleicher Höhe steht, kommt in eine Zeile, links zuerst.
- Keine Zeile auslassen, auch keine Überschrift, keine kurze Zeile und nichts in der Mitte. Keine Zeile dazuerfinden.
- Nur Handschrift. Gedrucktes, Getipptes, Zeichnungen, Diagramme und Tabellen samt Beschriftung weglassen.

ABSCHREIBEN
- Buchstabe für Buchstabe, auch mit Fehlern: Steht da "nähmlich", schreib "nähmlich". Nichts verbessern, ergänzen oder ausschreiben. Abkürzungen, Satzzeichen, Groß- und Kleinschreibung, ss und ß bleiben wie auf dem Blatt.
- Eine Zeile auf dem Blatt = eine Zeile bei dir. Getrennte Wörter bleiben getrennt: "Zell-", nächste Zeile "atmung".
- Zeichen so, wie sie aussehen: - • * → + =, hoch und tief wie in m² und CO₂. Kein Fett, kein LaTeX, keine Kommentare.
- Kein Wort auslassen. Statt eines unlesbaren Wortes: [?]. Statt Durchgestrichenem, Gekritzel, einem Bruch oder einer kleinen Zeichnung in der Zeile: [-]. Immer ein Platzhalter pro Wort.

ANTWORT
Nur ein einziger Codeblock direkt im Chat, ohne Text davor oder danach, nicht als Datei oder Canvas. Genau so aufgebaut:
\`\`\`
HANDSCHRIFT 1
SEITE 1
1| erste Zeile auf dem Blatt
2| zweite Zeile [?] mit einem unsicheren Wort
SEITE 2
1| erste Zeile der zweiten Seite
ENDE
\`\`\`
- SEITE: die wievielte Seite der Datei oder das wievielte Bild, nicht die Seitenzahl auf dem Blatt. Seiten ohne Handschrift weglassen, aber mitzählen.
- Auf jeder Seite beginnen die Zeilennummern wieder bei 1.
- ENDE kommt nur nach der letzten Zeile der letzten Seite. Reicht der Platz nicht, kürz nichts, sondern hör nach einer ganzen Zeile auf. Schreibe ich "weiter", geht es im gleichen Format mit SEITE und der nächsten Zeilennummer weiter.
- Siehst du die Seiten nicht als Bild, antworte nur: "Ich sehe die Seiten nicht."

Vergleiche vor dem Antworten jede Zeile noch einmal mit dem Bild: jeder Buchstabe, jedes Wort, keine Zeile zu viel oder zu wenig.`;
