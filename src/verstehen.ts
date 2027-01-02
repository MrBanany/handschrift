/** Two more texts to copy into an AI chat: only type off the user's own notes, and ask the user about what they handed in. */
import { TEXT_MAX } from './handover';
import { AI_PROMPT } from './prompt';

/** One rule line of the homework prompt, so both ask for the same thing (tests/verstehen.test.ts fails when it is gone there). */
const rule = (start: string) => AI_PROMPT.split('\n').find((l) => l.startsWith(start)) ?? '';

export const NOTES_PROMPT = `Auf dem Foto, das ich anhänge, ist meine eigene Mitschrift. Tipp sie nur ab, eine App schreibt sie danach sauber in meiner Handschrift.
${rule('Die ganze Antwort')}

- Nichts dazuschreiben, nichts weglassen, nichts kürzen, nichts erklären oder umformulieren.
- Nur klare Rechtschreibfehler verbessern. Inhalt, Zahlen und Rechnungen bleiben wie auf dem Foto, auch wenn sie falsch sind.
- Aufbau behalten: gleiche Reihenfolge, Zeilen und Absätze. Überschriften mit "## ", Stichpunkte mit "- ", Nummern wie im Heft, Pfeile als ->, Tabellen als Markdown-Tabelle.
- Formeln und Rechnungen in $...$, jede Zeile für sich. Brüche als $\\frac{1}{2}$, doppelt Unterstrichenes als $\\underline{\\underline{x = 5}}$.
${rule('- Formeln mit \\ce')}
- Was du nicht sicher lesen kannst, nicht raten: [?] an die Stelle. Für eine Zeichnung: [Zeichnung].
- Kein Fett, keine Emojis, keine Trennlinien.`;

const EXPLAIN = `Ich will das Folgende selbst verstehen. Stell mir dazu nacheinander 3 kurze Fragen, immer nur eine, und warte jedes Mal auf meine Antwort. Erklär mir danach einfach und kurz, was mir noch fehlt. Dafür gelten frühere Vorgaben wie "nur die Lösung" oder "Codeblock" nicht.`;

/** The whole text to copy, never longer than a chat box or this app takes. */
export function explainPrompt(content: string) {
  const text = `${EXPLAIN}\n\n${content.trim()}`, cut = '\n[gekürzt]';
  return text.length > TEXT_MAX ? text.slice(0, TEXT_MAX - cut.length) + cut : text;
}

/** A filled worksheet for explainPrompt. pages: the sheet's own text per page with [Feld 3] in it, '' where there is none (photo, scan). */
export function sheetContent(pages: string[], answers: { nr: number; text: string }[]) {
  const sheet = pages.filter(Boolean).join('\n\n');
  const missing = pages.every(Boolean) ? '' : 'Nicht der ganze Aufgabentext steht hier. Siehst du das Arbeitsblatt in diesem Chat nicht, bitte mich zuerst um ein Foto davon.\n\n';
  return `${missing}${sheet ? `ARBEITSBLATT\n${sheet}\n\n` : ''}MEINE ANTWORTEN\n${[...answers].sort((a, b) => a.nr - b.nr).map((a) => `Feld ${a.nr}: ${a.text}`).join('\n')}`;
}
