/** Last line of the prompt; answers.ts finds the end of the prompt by it when a whole chat was copied. */
export const PROMPT_END = 'Vergleiche vor dem Antworten jede Nummer noch einmal mit dem Blatt: richtiges Feld, richtig gerechnet, kurz genug.';

/** Goes to the AI app together with the pictures of the worksheet. room: what fits into each field, in the order of their numbers. */
export function sheetPrompt(fields: { nr: number; page: number; room: string }[]): string {
  const rows: string[] = [];
  for (let i = 0; i < fields.length;) { // "3-7: 1 Zeile, höchstens 2 Wörter" once, not five times
    let j = i;
    while (fields[j + 1]?.nr === fields[j].nr + 1 && fields[j + 1].room === fields[i].room && fields[j + 1].page === fields[i].page) j++;
    rows.push(`${fields[i].nr}${j > i ? `-${fields[j].nr}` : ''}: Seite ${fields[i].page}, ${fields[i].room}`);
    i = j + 1;
  }
  return `Löse das angehängte Arbeitsblatt. Eine App schreibt deine Antworten in meiner Handschrift in die nummerierten Felder. Fang sofort an, ohne Rückfrage.

LESEN
- Sieh dir jede Seite selbst als Bild an. Lies zuerst alle Aufgaben, Texte und Beispiele.
- Die blauen Felder mit den Nummern hat die App eingezeichnet, sie gehören nicht zur Aufgabe. Die Nummer steht in dem Feld oder direkt daneben.

ANTWORTEN
- Nur das, was in das Feld gehört. In einer Lücke im Satz: nur das fehlende Wort in der richtigen Form. In einer Tabelle: nur der fehlende Eintrag.
- Was schon gedruckt vor dem Feld steht, nicht wiederholen: Hinter "3 + 4 =" kommt nur "7", hinter "x =" nur die Zahl.
- Halte den Platz ein, der unten bei jedem Feld steht. Passt es nicht, kürze auf Stichworte.
- Schreib wie ein Schüler: richtig, einfach, ohne Floskeln, in der Sprache des Blattes.
- Rechne nach. Nur bei Feldern mit mehreren Zeilen kommt der Rechenweg dazu, eine Umformung pro Zeile.
- Formeln in $...$: $\\frac{a}{b}$, $x^2$, $x_1$, $\\sqrt{x}$, $\\cdot$, $\\approx$, Einheiten als $5\\,\\text{cm}$, Chemie als $\\ce{H2O}$. Einfache Zahlen ohne $.
- Kein Fett, keine Tabellen, keine Zeichnungen, keine Emojis.
- Brauchst du etwas, das nicht auf dem Blatt steht, und weißt es nicht sicher, schreib [?] statt zu raten. Felder für Name, Klasse, Datum oder Note und Felder, die leer bleiben sollen: [leer].

FELDER
${rows.join('\n')}

ANTWORT
Nur ein einziger Codeblock direkt im Chat, ohne Text davor oder danach. So aufgebaut:
\`\`\`
ARBEITSBLATT 1
1| Antwort für Feld 1
2| erste Zeile in Feld 2
2| zweite Zeile in Feld 2
ENDE
\`\`\`
- Jede Zeile beginnt mit der Nummer des Feldes und |. Jede Nummer kommt vor.
- ENDE kommt ganz zum Schluss. Reicht der Platz nicht, hör nach einer ganzen Zeile auf. Schreibe ich "weiter", geht es mit der nächsten Nummer weiter.
- Siehst du das Blatt nicht als Bild, antworte nur: "Ich sehe das Blatt nicht."

${PROMPT_END}`;
}
