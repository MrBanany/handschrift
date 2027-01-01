# Arbeitsblatt ausfüllen

Neuer Knopf „Arbeitsblatt ausfüllen“ unter dem Textfeld. PDF (bis 10 Seiten) oder Foto wählen, die App sucht die freien Stellen und nummeriert sie,
die eigene KI-App löst die Aufgaben, die Antworten stehen danach in der gewählten Handschrift auf dem Blatt. Kein Server, kein Schlüssel.

- `src/sheet/detect.ts` sucht Schreiblinien, `____`, `....`, leere Kästen, Tabellenzellen, Karofelder und Ankreuzkästchen. Felder lassen sich
  antippen, verschieben, ziehen, löschen und ergänzen.
- An die KI gehen Bilder mit Nummern (JPEG), nicht die PDF: Manche Chatbots lesen von PDFs nur den Text.
- `answers.ts` liest `3| Antwort`, auch als Tabelle, mit Doppelpunkt, als JSON oder mit dem ganzen Chat drumherum.
- `place.ts` setzt die Schrift auf die Linie und macht sie kleiner, aber nie unter 1,3 mm Mittelhöhe (in niedrigen Feldern 1 mm). Passt es nicht, bleibt das Feld leer und wird gemeldet.
- `pdf.ts` zeichnet die Striche in die Original-PDF. Fotos und verschlüsselte PDFs werden zu Bildseiten.
- Blatt, Felder und Antworten bleiben 7 Tage auf dem Gerät (Cache `blatt-wartet`), weil das iPad die App beendet, während man in der KI-App ist.

Kein `.goodnotes`: GoodNotes zeigt das Papier zum Namen der Vorlage, nicht die beigelegte PDF (siehe `docs/gn-papier.md`), und eine echte Datei mit
importierter PDF als Vorbild fehlt. Die fertige PDF lässt sich in GoodNotes importieren.

Nicht geprüft: echtes iPad, echte Antworten von Gemini, ChatGPT oder Claude, echte Schulblätter und echte Fotos.
