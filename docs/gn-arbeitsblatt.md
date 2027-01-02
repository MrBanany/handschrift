# Arbeitsblatt als GoodNotes-Datei

Stand 2. Januar 2027. Im Schritt „Fertig“ gibt es neben „PDF teilen“ den Knopf „In GoodNotes öffnen“. Die Datei enthält das Blatt als Bild und darüber die Antworten als Stiftstriche. **Am iPad noch nicht geprüft.**

## Aufbau

- Seite: GoodNotes' leeres A4-Papier (`docs/gn-papier.md`), eine Datei pro Seite (`docs/gn-mehrseitig.md`).
- Das Blatt ist das JPEG, das auch die App zeigt (2100 Punkte breit, 254 dpi bei A4). Es ist der erste Eintrag in `notes/<UUID>` und hat die kleinste laufende Nummer, liegt also unter der Schrift.
- Andere Formate (quer, Letter, Foto) werden so groß wie möglich und mittig auf das A4-Blatt gelegt. Blatt, Striche und Strichdicke bekommen denselben Maßstab (`onA4`).
- Code: `sheetFile` in `src/export/goodnotes.ts`, Dateien und Vorschaubild in `src/sheet/book.ts`. Test: `tests/blatt-goodnotes.test.ts`.

## Belegt

Abgelesen aus `ex1.goodnotes` von [parser-for-goodnotes](https://github.com/Kaih1825/parser-for-goodnotes) (Stand November 2026, 1.110.081 Byte; im Repository heißt diese Datei inzwischen `ex2`; drei eingefügte PNG). JPEG kommt laut `docs/gn-papier.md` (Fassung f439f83) in einer weiteren Beispieldatei vor, hier nicht noch einmal nachgesehen.

| Stelle | Inhalt |
|---|---|
| `attachments/<UUID>` | die Bilddatei |
| `index.attachments.pb` | f1 UUID, f2 Pfad |
| `index.search.pb` | kein Eintrag für das Bild |
| Ereignis 6 | f1 und f2 UUID, f5 Größe in Byte, f6 Dokument, f10 Zeit, f11 Ereignis-UUID, f12 **leer** (beim Papier {1, 1}), f14 Gerät, f15 laufende Nummer, f16 = 24 |
| Notiz, Satz 1 | f1 UUID, f2 Version und Zufallszahl, f4 Anhang, f8 Gerät, f9 laufende Nummer, f14 = 5381, f16 = 24 |
| Notiz, Satz 2, in Feld 1 (Strich: Feld 7) | f1 UUID, f2 Rahmen (Ecke; Größe), f3 sichtbarer Teil (Mitte; Größe), f4 Anhang, f5.f1, f15 wie f2 in Satz 1, f18 = 24 |

Unsere Datei hat an diesen Stellen dieselben Felder in derselben Reihenfolge.

## Nicht belegt

- f5.f1 enthält in zwei der drei Bilder eine Zahl (901 und 1183) und eine Zufallszahl, im dritten nur die Zufallszahl. Bedeutung unbekannt. Wir schreiben die dritte Form.
- In `ex1` steht das Ereignis 6 vor dem Ereignis 102 („Tinte geändert“), bei uns am Ende des Protokolls, mit der nächsten laufenden Nummer.
- Keine Beispieldatei hat ein Bild über die ganze Seite oder ein Bild auf dem leeren A4-Papier.
- Ob die Reihenfolge im Strom oder f9 entscheidet, was oben liegt. Bei uns sagen beide dasselbe.
- Der Radierer nimmt in GoodNotes nur Tinte. Das Bild lässt sich aber vermutlich mit dem Lasso oder dem Bildwerkzeug verschieben. Ein Feld zum Sperren kennen wir nicht.

## Andere Bauart (nur als Testdatei)

Das Papier-Ereignis (2) verweist mit f4 auf den Anhang. f5 liest der Parser als Seitennummer in dieser PDF (`archive.py`, `pdf_page_idx`). Das Blatt könnte also selbst das Papier sein: eigene PDF als Anhang, f5 = Seite, f8 = Seitengröße, kein Papiername (f9) und keine Zeilenangaben (f7, f12.f1, f18). Dann wäre es gar nicht verschiebbar und beim Zoomen scharf. Dass GoodNotes importierte PDFs so speichert, ist **nicht** belegt: f9 steht in jeder Datei, die wir haben.

Sicher klärt das eine echte Datei: irgendeine PDF in GoodNotes importieren und als `.goodnotes` exportieren.

## Am iPad prüfen

1. Öffnet GoodNotes die Datei? (Fehlermeldung wörtlich notieren)
2. Ist das Blatt da, und stehen die Antworten an denselben Stellen wie in der PDF?
3. Radierer über eine Antwort: Verschwindet nur die Schrift?
4. Lasso um eine Antwort: Lässt sie sich verschieben, und bleibt das Blatt liegen?
5. Mit dem Finger auf das Blatt tippen und ziehen: Bewegt es sich?
