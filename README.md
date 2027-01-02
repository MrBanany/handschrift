# Handschrift

Web-App, die getippten Text und hineinkopierte KI-Antworten in deiner eigenen Handschrift schreibt: <https://mrbanany.github.io/handschrift/>

![Links eine getippte Mathe-Aufgabe, rechts dieselbe Aufgabe von der App geschrieben, mit dem eingebauten Muster „locker und schnell“](public/vorschau.png)

Die App rechnet auf deinem Gerät und hat kein Benutzerkonto. Deine Handschriften liegen nur im Speicher des Browsers.
Deine Seiten verlassen das Gerät nur, wenn du sie selbst an eine KI oder eine andere App schickst.
Gezählt wird mit GoatCounter: Aufrufe und Ereignisse wie „Export: PDF“ mit der Seitenzahl, nie Texte, Dateinamen oder Handschriften.

## Was sie kann

- Text schreiben, auch Überschriften, Listen und Tabellen aus KI-Antworten, Brüche, Wurzeln, Rechenwege, Pfeile und Strukturformeln
- Ausgeben als GoodNotes-Datei mit radierbarer Tinte, als Bild zum Einsetzen oder als PDF
- Im Reiter **Arbeitsblatt** eine PDF oder Fotos ausfüllen, auch mehrere Seiten: Die App nummeriert die Felder und packt Blatt und Auftrag in ein Bild für die KI, zum Beispiel ChatGPT. Deren Antworten schreibt sie in die Felder
- Papier und Tinte je Schulfach merken, auch ein Foto von deinem eigenen Papier
- Mehrere Handschriften speichern, dazu vier eingebaute Muster zum Ausprobieren

## Benutzen

1. Adresse öffnen. Auf iPad und iPhone in Safari (ab Version 16.4): Teilen → *Zum Home-Bildschirm*, dann immer über das Symbol starten.
   Die App dort hat einen eigenen Speicher, getrennt von Safari.
2. Handschrift anlegen, im Reiter **Meine Schrift**: *Hier in der App ausfüllen*. Du schreibst jedes Zeichen einmal, das dauert etwa 7 Minuten, in 6 kleinen Etappen.
   Es geht auch aus 5 bis 6 fertigen Seiten (dabei hilft eine KI, der du sie schickst; die App lernt Buchstaben, Abstände und Strichdicke) oder mit einer PDF-Vorlage.
   Zum Ausprobieren reicht ein Muster aus dem Auswahlfeld oben.
3. Im Reiter **Text** den Text eintippen oder einfügen. *KI-Vorgabe kopieren* gibt dir einen Text für die KI, damit sie Formeln so schreibt,
   dass die App sie lesen kann. Gefällt dir ein Buchstabe nicht, tippe ihn in der Vorschau an.
4. *In GoodNotes öffnen*, *Als Bild kopieren* oder *PDF*.
5. Ab und zu im Reiter **Meine Schrift** ein Backup speichern. Löschst du die Browserdaten, sind die Handschriften sonst weg.

Strukturformeln stehen in doppelten eckigen Klammern, als Name `[[Ethanol]]` oder als SMILES `[[CCO]]`.
Das GoodNotes-Format ist nicht offiziell dokumentiert. Nach einem Update von GoodNotes kann es sein, dass die App angepasst werden muss.

## Entwickeln

```bash
npm install
npm run dev      # lokaler Server, auch im WLAN erreichbar (iPad: http://<PC-IP>:5173)
npm test         # Unit-Tests mit synthetischer Vorlage
npm run build
```

Jeder Push auf `main` baut und veröffentlicht die App automatisch auf GitHub Pages (`.github/workflows/deploy.yml`).

Module: `template/` (Vorlage), `import/` (PDF/Bild laden), `segmentation/` (Passermarken, Ausschneiden, Skelett, Ein-/Austritt),
`glyphstore/` (IndexedDB mit mehreren Handschriften, Backup, Optimieren, Muster), `connectors/` (Verbindungswahrscheinlichkeit, Bézier-Verbindungen),
`scan/` (Buchstaben aus fertigen Notizen: Prompt, Antwort der KI lesen, Wörter und Buchstaben finden),
`sheet/` (Arbeitsblatt ausfüllen: Felder suchen, Prompt, Antwort der KI lesen, in die Felder schreiben, PDF),
`renderer/` (Layout mit Variation, Zeichnen), `export/` (PNG, PDF, `.goodnotes`, Teilen, Zwischenablage).

## Lizenzen

© 2026–2027 MrBanany, alle Rechte vorbehalten: Die App darf jeder kostenlos benutzen, der Code darf nicht kopiert oder als eigene App angeboten werden (siehe [`LICENSE`](LICENSE)). Nur diese übernommenen Teile haben eigene Lizenzen:

- GoodNotes-Vorlage in `src/export/goodnotes-template.ts`: aus [InkLift](https://github.com/yellowHatpro/InkLift) (MIT, Ashutosh Aswal), zum Teil abgeleitet aus einer Beispieldatei von [parser-for-goodnotes](https://github.com/Kaih1825/parser-for-goodnotes) (MIT).
- Schriften in `src/glyphstore/fonts/`: SIL Open Font License 1.1.
- Volle Texte: [`public/lizenzen.txt`](public/lizenzen.txt). Die Lizenzen der Programmpakete schreibt der Build nach `lizenzen-pakete.md`.
