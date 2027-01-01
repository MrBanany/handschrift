# Handschrift aus GoodNotes-Notizen übernehmen

Alternative zur Vorlage (die Vorlage bleibt unverändert): Die Buchstaben kommen aus Seiten, die schon geschrieben sind.

**Aufteilung:** Die KI liest nur und schreibt die Seite Zeile für Zeile ab. Ausgeschnitten wird in der App auf dem Gerät. Chatbots können Text
gut abschreiben, aber keine Bilder pixelgenau zerlegen.

**Ablauf** (`src/scan/ui.ts`, Reiter „Handschriften“): PDF wählen → „An KI-App senden“ (PDF und Prompt über das Teilen-Menü, der Prompt ist auch
kopiert) → „Antwort einfügen“, das Ausschneiden startet von selbst → „Übernehmen“ → die App fragt nur noch die fehlenden Grundzeichen ab
(vorhandener Schnellmodus). Unsichere Buchstaben sind abgewählt. iPads beenden Web-Apps im Hintergrund gern: PDF, Name und Schritt bleiben deshalb
bis zum Übernehmen im Browser liegen, höchstens einen Tag.

**Dateiformat** (`prompt.ts`, `transcript.ts`): Text im Codeblock, `HANDSCHRIFT 1`, `SEITE n`, `12| Text der Zeile`, am Schluss `ENDE`.
`[?]` = Wort unsicher, `[-]` = Tinte, aber kein Wort. Gelesen wird auch: Text drumherum, mehrere Blöcke nach „weiter“, fette Überschriften,
andere oder fehlende Zeilennummern, JSON. Ohne `ENDE` kommt ein Hinweis.

**Die Striche stehen in der PDF** (`import/ink.ts`): GoodNotes legt jeden Stiftstrich einzeln als Linie ab, in der Reihenfolge des Schreibens. Beim
Export „Bearbeitbar“ als Ink-Anmerkung, sonst als Zeichenbefehl. Die App liest diese Linien, statt Pixel zu deuten. Textmarker, Klebeband und
Papierlinien fallen dabei weg. Genommen wird die gezeichnete Linie (`/AP`), nicht `/InkList`, die liegt bis zu 0,9 mm daneben. Ohne Striche
(Foto, Scan, Bleistift) oder wenn weniger als 60 % der Wörter in den Strichen stecken, wird wie bisher das Bild gelesen.

**Ausschneiden:**
- `page.ts`: Linien finden, Wörter der Abschrift auf die Striche (sonst: die Tinte) verteilen. Zeilenumbrüche sind ein Hinweis, keine Pflicht.
  Punkte und Querstriche gehören zu dem Wort, das direkt davor oder danach geschrieben wurde.
- `strokes.ts`: Jedes Wort ist ein Weg des Stifts. Gesucht ist die Aufteilung, bei der jedes Stück nach seinem Buchstaben aussieht
  (Richtungen und Ort der Linien). Die Wörter bringen sich gegenseitig die Formen dieser Hand bei, Startwissen sind die drei Muster-Schriften.
  Getrennt wird, wo der Stift abgesetzt wurde, oder auf halber Höhe des Verbindungsstrichs, damit alle Buchstaben gleich enden.
- `letters.ts`: dasselbe für Bilder ohne Striche. `fitOf` erkennt eine Antwort, die zu einer anderen Seite gehört.
- `collect.ts`: beste 6 Proben je Zeichen, 3 je Wortteil. Aus Strichen werden sie in Vorlagengröße neu gezeichnet: scharf, gleiche Strichstärke.
- `derive.ts`: was auf den Seiten fehlt, aber aus eigener Tinte gebaut werden kann (ä aus a und Punkten, = aus zwei Strichen). Buchstaben werden
  nie erfunden. Sobald es eine geschriebene Probe gibt, tritt die gebaute zurück.

**Verbindungen** (`Variant.cut`, `renderer/layout.ts`): Ausgeschnittene Buchstaben kennen die genaue Stelle, an der der Stift weiterlief. Beim
Schreiben werden diese Stellen verbunden statt geschätzt, es werden Varianten gewählt, deren Höhe zusammenpasst, und am Wortanfang und -ende stehen
möglichst Proben ohne offenes Strichende. Proben aus der Vorlage haben kein `cut`, für sie ändert sich nichts (Layout-Snapshots unverändert).
Die Optimierung (Grundlinie, Größe, Strichstärke) gilt für diese Proben wie für alle anderen.

**Strichstärke** (`glyphstore/pen.ts`): Die Messung zählte bei schrägen Linien die Treppenstufen der Mittellinie mit und hielt 4,5 px für 1,9 px. Dadurch
machte die Optimierung manche Buchstaben zu dünn oder zu fett, auch bei Proben aus der Vorlage. Behoben.

**Messung** (nicht im Repo): künstliche GoodNotes-Seiten in 22 Ein-Linien-Schriften, je einmal wie die Schrift und einmal durchgehend verbunden,
je 136 Wörter, fehlerfreie Abschrift. Alle Buchstaben der Seite, nicht nur die besten:

| | nur Pixel (vorher) | Striche |
|---|---|---|
| falsch geschnitten (Überdeckung < 70 %), wie Schrift | 13,5 % | 2,0 % |
| falsch geschnitten, verbunden | 13,3 % | 2,3 % |
| Fläche am falschen Buchstaben | 13,0 / 14,8 % | 2,7 / 5,3 % |
| nicht gefundene Wörter (von 2992) | 112 / 94 | 2 / 4 |

Ein Drittel bis die Hälfte der Fehler, die bleiben, stammt aus einer einzigen, sehr schrägen Schrift (EMS Society, 19 %). Passt die Antwort zur Seite, liegt `fitOf` sonst bei
mindestens 0,113, bei fremdem Text bei höchstens 0,083.

**Nicht geprüft:** eigene GoodNotes-Seiten, echte Antworten von ChatGPT/Gemini/Claude, echtes iPad (Speicher, Apple Pencil, Teilen, Zwischenablage).
Die Testschriften sind gleichmäßiger als eine echte Hand.
