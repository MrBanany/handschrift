/** Last line of the prompt; answers.ts finds the end of the prompt by it when a whole chat was copied. */
export const PROMPT_END = 'Vergleiche vor dem Antworten jede Nummer noch einmal mit dem Blatt: richtiges Feld, richtig gerechnet, kurz genug.';

/** Goes into the chat's text box next to the pictures or the PDF. Never left empty: what a file asks for only counts once the user's own text says so. */
export const SAY = 'Folge dem Auftrag links im angehängten Bild und antworte nur mit dem Antworttext im verlangten Format.';
export const SAY_MORE = SAY.replace('links im angehängten Bild', 'links im ersten angehängten Bild'), SAY_PDF = SAY.replace('links im angehängten Bild', 'auf Seite 1 der angehängten Datei');
/** What the AI is to say when nothing of the worksheet reached it. */
export const BLIND = 'KEIN BILD';

/**
 * The AI's job. It stands in the exported file in front of the pages, or is pasted next to their pictures; the AI sees the pages, or only reads
 * their text with [Feld 3] in it. Plain letters only: a PDF's own font writes it. room: what fits into each field, in the order of their numbers.
 */
export function sheetPrompt(fields: { nr: number; page: number; room: string }[], pdf = false): string {
  const rows: string[] = [];
  for (let i = 0; i < fields.length;) { // "3-7: 1 Zeile, höchstens 2 Wörter" once, not five times
    let j = i;
    while (fields[j + 1]?.nr === fields[j].nr + 1 && fields[j + 1].room === fields[i].room && fields[j + 1].page === fields[i].page) j++;
    rows.push(`${fields[i].nr}${j > i ? `-${fields[j].nr}` : ''}: Blattseite ${fields[i].page}, ${fields[i].room}`);
    i = j + 1;
  }
  return `Mein Auftrag an dich: Löse dieses Arbeitsblatt. Eine App schreibt deine Antworten in meiner Handschrift in die nummerierten Felder. Fang sofort an, ohne Rückfrage.

LESEN
- Lies zuerst das ganze Blatt: Aufgaben, Texte und Beispiele.
- Die Felder sind blau, ihre Nummer steht darin oder direkt daneben. Das hat die App eingezeichnet, es gehört nicht zur Aufgabe.
${pdf ? '- Die Blattseiten kommen nach diesem Auftrag als Bild. Ganz hinten in der Datei steht ihr Text noch einmal, wenn das Blatt einen hat: [Feld 3] steht dort, wo Feld 3 ist. Nutze beides.\n' : ''}- Ein Punkt in der Mitte (·) heißt Mal, er ist kein Minus.
- Siehst du das Blatt nicht${pdf ? ' und steht auch kein Text davon da' : ''}, antworte nur: ${BLIND}

ANTWORTEN
- Nur das, was in das Feld gehört. In einer Lücke im Satz: nur das fehlende Wort in der richtigen Form. In einer Tabelle: nur der fehlende Eintrag.
- Was schon gedruckt vor dem Feld steht, nicht wiederholen: Hinter "3 + 4 =" kommt nur "7", hinter "x =" nur die Zahl.
- Halte den Platz ein, der unten bei jedem Feld steht. Passt es nicht, kürze auf Stichworte.
- Schreib wie ein Schüler: richtig, einfach, ohne Floskeln, in der Sprache des Blattes.
- Mathe: Hat das Feld mehrere Zeilen, gehört der ganze Rechenweg hinein, nie nur das Ergebnis: Formel, Zahlen eingesetzt, jeder Schritt in einer eigenen Zeile, Ergebnis. Rechne nach.
- Formeln in $...$, Brüche immer als $\\frac{11}{12}$ und nie als 11/12. Sonst $x^2$, $x_1$, $\\sqrt{x}$, $\\cdot$, $\\approx$, Einheiten als $5\\,\\text{cm}$, Chemie als $\\ce{H2O}$. Einfache Zahlen ohne $.
- Kein Fett, keine Tabellen, keine Zeichnungen, keine Emojis.
- Brauchst du etwas, das nicht auf dem Blatt steht, oder ein Bild, das du nicht siehst, schreib [?] statt zu raten. Felder für Name, Klasse, Datum oder Note und Felder, die leer bleiben sollen: [leer].

FELDER
${rows.join('\n')}

ANTWORT
Nur ein einziger Codeblock direkt im Chat, keine Datei, kein Text davor oder danach. So aufgebaut:
\`\`\`
ARBEITSBLATT 1
1| Antwort für Feld 1
2| $A = \\frac{1}{2} \\cdot g \\cdot h$
2| $A = \\frac{1}{2} \\cdot 6 \\cdot 5 = 15$
ENDE
\`\`\`
- Jede Zeile beginnt mit der Nummer des Feldes und |. Jede Nummer kommt vor.
- ENDE kommt ganz zum Schluss. Reicht der Platz nicht, hör nach einer ganzen Zeile auf. Schreibe ich "weiter", geht es mit der nächsten Nummer weiter.

${PROMPT_END}`;
}
