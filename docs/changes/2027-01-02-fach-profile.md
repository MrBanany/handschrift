# Fächer, Korrekturrand, Punktpapier

**Fächer** (`src/fach.ts`, `setFach` in `main.ts`): Mathe, Deutsch, Englisch, Andere über dem Papier. Das gewählte Fach merkt sich alles in `LOOK`
(Papier, Rand, Tinte, Größe, Format …). „Andere“ ist der Stand von vorher. Gespeichert im Eintrag `settings` (`fach`, `looks`).
Nicht in der Sicherung: dort stehen gar keine Blatt-Einstellungen, nur was zur Handschrift gehört.

**Korrekturrand** (`src/renderer/rand.ts`): `layout()` weiß nichts davon. Es schreibt auf eine schmalere Seite, bei „Links“ wird alles danach um ganze
Kästchen nach rechts geschoben. Darum bleiben Umbruch, Seitenzahl und Achsen auf dem Karo richtig.

**GoodNotes**: Der Platz für den Rand bleibt frei, die Linie fehlt. Punktpapier wird kariert. Beides sagt die App beim Export.
