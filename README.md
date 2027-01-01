# Handschrift

Persönlicher Handschrift-Generator als Web-App. Läuft komplett auf dem Gerät, ohne Server und ohne Cloud.
Deine Handschrift-Proben liegen nur im Browser-Speicher deines Geräts und kommen nie ins Repository.

## Benutzen (iPad)

1. App-Adresse in **Safari** öffnen → Teilen → **Zum Home-Bildschirm**. Danach immer über das Home-Bildschirm-Symbol öffnen –
   es hat einen eigenen Speicher, getrennt von Safari.
2. Zum Ausprobieren unter **Schreiben** die Handschrift *Muster* wählen (wird aus einer Systemschrift erzeugt).
3. Eigene Handschrift: oben rechts **Handschriften** → *Hier mit dem Pencil ausfüllen* (direkt in der App) → *Übernehmen*.
   Oder: *Vorlage herunterladen* → in GoodNotes ausfüllen
   (schwarzer oder dunkelblauer Stift, auf der durchgezogenen Linie) → als PDF exportieren → mit Namen importieren.
   Mehrere Handschriften sind möglich; unter **Schreiben** umschalten.
   Pfeile und Symbole (→ ⇒ ≈ ✓ ² …) stehen auf der letzten Seite; *nur Pfeile & Symbole* lädt sie einzeln.
   Mit demselben Namen importiert, kommen sie zu den vorhandenen Zeichen dazu.
   Oder aus fertigen Notizen: **Handschriften** → *Aus GoodNotes-Notizen übernehmen*. Seiten als PDF exportieren, mit dem Prompt aus der App
   von ChatGPT, Gemini oder Claude abschreiben lassen, Antwort einfügen. Die App schneidet die Buchstaben auf dem Gerät aus, zeigt sie zur
   Kontrolle und fragt danach nur noch die Zeichen ab, die auf den Seiten fehlen.
4. Unter **Handschriften** → *Zeichen*: Kontrolle. Schlechte Varianten antippen und löschen.
5. **Schreiben**: Text einfügen. KI-Antworten werden automatisch umgewandelt (Markdown, Formeln, Pfeile, Chemie).
   Strukturformeln: `[[Ethanol]]` (Name) oder `[[CCO]]` (SMILES), z. B. die KI bitten:
   „Gib Strukturformeln als SMILES in doppelten eckigen Klammern an.“ Auch Reaktionen: `[[Methan]] + 2 [[Sauerstoff]] → …`.
   Einen Buchstaben in der Vorschau antippen tauscht ihn aus (andere Variante oder neu schreiben). Dann
   - *In GoodNotes öffnen* → echte, radierbare GoodNotes-Tinte als .goodnotes-Datei (inoffizielles Format, Vorlage von
     [InkLift](https://github.com/yellowHatpro/InkLift), MIT). Mit dem Lasso in die eigenen Notizen kopieren.
   - *Als Bild kopieren* → in GoodNotes einsetzen (nur die Schrift, ohne Papier, als Bild).
     Dort mit dem Lasso verschieben, größer/kleiner ziehen oder zuschneiden.
   - *PDF* → PDF-Seiten mit Linien in GoodNotes importieren und darunter weiterschreiben.
   Einstellungen (Zahnrad oben): *Linien* (Eng/Mittel/Weit) stellt Zeilenabstand und passende Schriftgröße ein.
   *Optimieren* ist immer mindestens leicht an: Buchstaben sitzen auf der Grundlinie, kleine Buchstaben werden gleich hoch,
   Ausreißer und zu weit geschriebene Paare fallen weg, Buchstabenabstände kommen aus deinen Proben.
   Stärker geht's über den Regler oder einzeln unter *Handschriften* → *Optimierung prüfen*.
   (Die Prüfung zeigt die Zeichen mit der größten Änderung zuerst.)
6. Ab und zu **Sichern** (Backup-Datei), z. B. für ein neues Gerät.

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
`sheet/` (Arbeitsblatt ausfüllen, zurzeit aus: `SHEETS` in `main.ts`; Felder suchen, Prompt, Antwort der KI lesen, in die Felder schreiben, PDF),
`renderer/` (Layout mit Variation, Zeichnen), `export/` (PNG, PDF, `.goodnotes`, Teilen, Zwischenablage).

## Lizenzen

© 2026–2027 MrBanany, alle Rechte vorbehalten: Die App darf jeder kostenlos benutzen, der Code darf nicht kopiert oder als eigene App angeboten werden (siehe [`LICENSE`](LICENSE)). Nur diese übernommenen Teile haben eigene Lizenzen:

- GoodNotes-Vorlage in `src/export/goodnotes-template.ts`: aus [InkLift](https://github.com/yellowHatpro/InkLift) (MIT, Ashutosh Aswal), zum Teil abgeleitet aus einer Beispieldatei von [parser-for-goodnotes](https://github.com/Kaih1825/parser-for-goodnotes) (MIT).
- Schriften in `src/glyphstore/fonts/`: SIL Open Font License 1.1.
- Volle Texte: [`public/lizenzen.txt`](public/lizenzen.txt). Die Lizenzen der Programmpakete schreibt der Build nach `lizenzen-pakete.md`.
