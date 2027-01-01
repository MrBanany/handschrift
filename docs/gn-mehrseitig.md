# GoodNotes: mehrere Seiten in einer Datei

Stand: eingebaut, aber **ausgeschaltet** (`GN_ONE_FILE = false` in `src/main.ts`). Ob GoodNotes unsere mehrseitige Datei öffnet, ist noch nicht am iPad geprüft.

## Belegt

Vorbild ist `record.goodnotes` aus [parser-for-goodnotes](https://github.com/Kaih1825/parser-for-goodnotes) (`assets/`): eine von GoodNotes geschriebene Datei mit zwei Seiten. (Die ältere Notiz „alle Beispieldateien haben genau eine Seite“ stimmt nicht.)

- `index.notes.pb` hat einen Eintrag pro Seite, dazu je eine Datei `notes/<UUID>`.
- Jede Seite hat ein eigenes Ereignis 54 („Seite angelegt“). Notiz-UUID = Seiten-UUID + 1, bei beiden Seiten.
- Beide Seiten verweisen (54: f3) auf **dasselbe** Papier-Ereignis (2) und damit auf denselben Anhang.
- Die Reihenfolge steht im Ordnungsschlüssel 54: f4.f1, fünf Zeichen, als Text verglichen (Seite 1 `4gn8n`, Seite 2 `Af~Am`). Beim Verschieben einer Seite schreibt GoodNotes einen neuen Schlüssel (Ereignis 55, laut dem Parser; in den Beispielen kommt es nicht vor).
- Jede Seite hat ein Ereignis 102 mit der Notiz-UUID.
- Ein Vorschaubild für die ganze Datei. Seite 2 hat keinen Eintrag in `index.search.pb`.
- Die laufende Nummer der Ereignisse (meist f14) steigt durch das ganze Protokoll.

## Abgeleitet

- Ereignisse 54 und 102 der weiteren Seiten sind Kopien der Vorlage mit eigenen UUIDs, Zeiten und Nummern, hinten angehängt.
- Die Schlüssel der weiteren Seiten: `5001V`, `5002V` … (Seite 1 behält `4ES6R`). Wie GoodNotes seine Schlüssel bildet, ist nicht bekannt, nur dass sie sortiert werden.
- Die Ereignisse 104 und 105 (Schriftsuche) fehlen bei den weiteren Seiten. In leeren Seiten, die GoodNotes selbst exportiert hat, fehlen sie auch.

## Am iPad prüfen

1. Öffnet GoodNotes die Datei, mit allen Seiten in der richtigen Reihenfolge?
2. Ist auf jeder Seite Schrift, und liegt sie auf den Linien?
3. Auf Seite 2 radieren, eine Seite zwischen 1 und 2 einfügen, Seiten verschieben.

Klappt alles: `GN_ONE_FILE` auf `true` stellen. Einseitige Texte sind davon nicht betroffen, ihre Datei ist Byte für Byte wie vorher aufgebaut (Test in `tests/goodnotes-pages.test.ts`).
