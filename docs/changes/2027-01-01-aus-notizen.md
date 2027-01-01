# Handschrift aus GoodNotes-Notizen übernehmen

Alternative zur Vorlage (die Vorlage bleibt unverändert): Die Buchstaben kommen aus Seiten, die schon geschrieben sind.

**Aufteilung:** Die KI liest nur und schreibt die Seite Zeile für Zeile ab. Ausgeschnitten wird in der App auf dem Gerät. Chatbots können Text
gut abschreiben, aber keine Bilder pixelgenau zerlegen.

**Ablauf** (`src/scan/ui.ts`, Reiter „Handschriften“): PDF wählen → Prompt kopieren und mit derselben PDF an die KI → Antwort einfügen oder als
Datei laden → Proben ansehen, Unpassendes wegtippen → „Übernehmen“ → die App fragt nur noch die fehlenden Grundzeichen ab (vorhandener Schnellmodus).

**Dateiformat** (`prompt.ts`, `transcript.ts`): Text im Codeblock, `HANDSCHRIFT 1`, `SEITE n`, `12| Text der Zeile`, am Schluss `ENDE`.
`[?]` = Wort unsicher, `[-]` = Tinte, aber kein Wort. Gelesen wird auch: Text drumherum, mehrere Blöcke nach „weiter“, fette Überschriften,
andere oder fehlende Zeilennummern, JSON. Ohne `ENDE` kommt ein Hinweis.

**Ausschneiden:**
- `page.ts`: Linien finden, Wörter der Abschrift auf die Tinte verteilen. Zeilenumbrüche sind ein Hinweis, keine Pflicht.
- `letters.ts`: Buchstabengrenzen. Die Wörter bringen sich gegenseitig die Formen dieser Hand bei; Startwissen sind die drei Muster-Schriften.
  Getrennt wird nur am Verbindungsstrich, Schlaufen und Querstriche bleiben ganz. `fitOf` erkennt eine Antwort, die zu einer anderen Seite gehört.
- `collect.ts`: beste 6 Proben je Zeichen, 3 je Wortteil, auf Größe und Strichstärke der Vorlage gebracht. Reste vom Nachbarbuchstaben fallen raus.

**Verbindungen** (`Variant.cut`, `renderer/layout.ts`): Ausgeschnittene Buchstaben kennen die genaue Stelle, an der der Stift weiterlief. Beim
Schreiben werden diese Stellen verbunden statt geschätzt, es werden Varianten gewählt, deren Höhe zusammenpasst, und am Wortanfang und -ende stehen
möglichst Proben ohne offenes Strichende. Proben aus der Vorlage haben kein `cut`, für sie ändert sich nichts (Layout-Snapshots unverändert).
Die Optimierung (Grundlinie, Größe, Strichstärke) gilt für diese Proben wie für alle anderen.

**Messung** (nicht im Repo): je eine künstliche GoodNotes-Seite in 20 Handschrift-Schriftarten, mit Linien, Textmarker, Gekritzel und Skizze,
fehlerfreie Abschrift. Anteil der 5 besten Proben je Zeichen, die zu mindestens 70 % mit dem echten Buchstaben übereinstimmen:
15 Schriften 97–100 %, sonst 96, 96, 96, 93 und 91 % (die drei schwächsten Werte bei eng verbundener Schreibschrift). Zusammengezogene Zeilen,
zwei fehlende Zeilen oder 3 % falsch gelesene Buchstaben ändern das um höchstens 2 Punkte (an 4 Schriften gemessen).
Passt die Antwort zur Seite, liegt `fitOf` bei mindestens 0,118, bei fremdem Text bei höchstens 0,087. Grenze: 0,1.

**Nicht geprüft:** echte GoodNotes-Seiten, echte Antworten von ChatGPT/Gemini/Claude, echtes iPad (Speicher, Apple Pencil, Zwischenablage).
Die Testschriften sind gleichmäßiger als eine echte Hand. Satzzeichen, die am letzten Buchstaben hängen, werden ausgelassen.
