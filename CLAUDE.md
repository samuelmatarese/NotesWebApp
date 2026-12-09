# CLAUDE.md – Hefte (NotesWebApp)

## Worum es geht
«Hefte» ist eine private, handschriftliche Notiz-App fürs **iPad mit Apple Pencil**, gebaut als **Web-App** statt nativer iOS-App (um die Gebühr für das Apple Developer Program zu sparen). Das Vorbild sind Notiz-Apps wie GoodNotes, ohne deren Namen oder Branding zu übernehmen.

- Gehostet auf **GitHub Pages**: https://samuelmatarese.github.io/NotesWebApp/ (Branch `main`, Ordner `/`)
- Auf dem iPad über Safari → *Teilen → Zum Home-Bildschirm* installiert
- Der Nutzer schreibt **Deutsch (Schweiz)**. Antworten und UI-Texte auf Deutsch, mit «ss» statt «ß» und «…» als Anführungszeichen.

## Aufbau
- **Alles steckt in einer Datei: `index.html`**, also HTML, CSS und JS zusammen, ohne Build-Schritt und ohne Framework. Diesen Ansatz beibehalten, ausser der Nutzer will etwas anderes.
- `.nojekyll` verhindert, dass GitHub Pages Jekyll anwendet.
- Externe Abhängigkeiten (bewusst behalten, der Nutzer findet sie in Ordnung):
  - Google Fonts «Figtree» (`fonts.googleapis.com`), bei Ausfall greift die Systemschrift
  - jsPDF 2.5.1 von cdnjs, wird **nur beim PDF-Export** nachgeladen
- Das JS ist in einen Block `{ … }` am Ende von `<body>` gepackt, gegliedert durch Abschnitts-Kommentare (`/* ---------- … ---------- */`).
- `window.claude.use('downloads')` stammt aus der ursprünglichen Claude-Artifact-Vorschau. Auf GitHub Pages existiert das nicht, dann greift der Fallback `<a download>`. Der Code ist harmlos und kann bleiben oder entfernt werden.

## Datenmodell & Speicherung
- Speicherung in **IndexedDB**: Datenbank `hefte`, Store `books`, keyPath `id`. Gespeichert wird debounced (400 ms nach einer Änderung) sowie bei `pagehide` und `visibilitychange`.
- Einstellungen (Werkzeug, Farben, Stärken, Zoom, Finger-Modus) liegen in `localStorage` unter `hefte-pref`.
- Ein Heft sieht so aus:
  ```js
  { id, title, color /*#rrggbb*/, tpl /*Standard-Papier*/, updated /*ms*/,
    pages: [ { id, tpl: 'blank'|'lined'|'grid'|'dots',
               strokes: [ { t: 'pen'|'hl', c: '#rrggbb', w: Zahl, pts: [x,y,druck, x,y,druck, …] } ] } ] }
  ```
- Seitenkoordinaten sind **normalisiert auf 1000 × 1414** (A4-Verhältnis, `PW`/`PH`) und hängen damit nicht von der Bildschirmgrösse ab.
- Sicherungsformat (.json): `{ app: 'hefte', v: 1, book }`. Beim Import wird alles validiert und bereinigt, und das Heft bekommt eine neue ID.
- **Wichtig:** Ändert sich das Datenmodell, müssen bestehende Hefte und Sicherungen weiter laden. Also Felder migrieren und keine Keys umbenennen.

## Wichtige Umsetzungsdetails
- **Pencil-Eingabe** läuft über Pointer Events: `pointerType === 'pen'` zeichnet, `mouse` auch. `touch` zeichnet nur, wenn «Mit Finger zeichnen» an ist, sonst scrollt der Finger (das ist die Handballen-Erkennung).
- `touchstart` mit `passive:false` ruft `preventDefault()` auf, wenn `touchType === 'stylus'`, damit Safari beim Schreiben nicht scrollt. `touchmove` wird blockiert, solange gezeichnet wird.
- `getCoalescedEvents()` liefert zusätzliche Punkte, wenn verfügbar.
- Der Stift hat eine variable Breite (`wid()`, abhängig vom Druck) und wird mit Quadratkurven über Mittelpunkte geglättet. Der Marker zeichnet mit `multiply` und Alpha 0.38, immer **unter** der Tinte.
- **Speicher-Schutz für iPad:** Canvas-Inhalte werden nur für sichtbare Seiten angelegt (IntersectionObserver, rootMargin 800px). Unsichtbare Seiten werden auf 0×0 gesetzt, und devicePixelRatio ist auf 2 begrenzt. Für den aktiven Strich gibt es **eine** gemeinsame Live-Canvas.
- Der Radierer löscht ganze Striche (Treffertest über den Abstand Punkt–Segment).
- Undo/Redo arbeitet mit einem Operations-Stack (`add`, `er`, `tpl`, `addpg`, `delpg`, max. 300 Einträge) und gilt pro geöffnetem Heft.
- Wegen `prompt`/`confirm` war die Artifact-Vorschau eingeschränkt, deshalb gibt es eigene Dialoge (`dialog()`) und Toasts (`toast()`).
- Design: Tischgrau als Hintergrund, weisses Papier, Kobalt (`#2f5bea`) als Akzent. Hell/Dunkel über `light-dark()`. Touch-Ziele mindestens 44 px, Safe-Area-Insets werden berücksichtigt.

## Stand
Fertig und online: Bibliothek (Hefte anlegen, umbenennen, löschen), Stift, Marker, Radierer, Farben, 3 Stärken, 4 Papierarten, Seiten einfügen und löschen, Zoom, Undo/Redo, Seitenanzeige, Export als PNG, PDF und JSON, JSON-Import.

Noch nicht auf einem echten iPad getestet. Erstes Feedback des Nutzers dazu abwarten.

## Mögliche nächste Schritte (vom Nutzer noch nicht entschieden)
- PDFs importieren und beschriften (pdf.js)
- Lasso-Werkzeug zum Auswählen und Verschieben von Strichen
- Hover-Vorschau mit dem Pencil (iPads ab M2)
- Formen erkennen (gerade Linien, Kreise)
- Text-Boxen, Bilder einfügen
- Suche und Ordner in der Bibliothek
- Web App Manifest und Service Worker für eine echte Offline-Nutzung bzw. PWA

## Arbeitsweise
- Kleine Änderungen direkt in `index.html`. Vor dem Commit die JS-Syntax prüfen, z. B. das `<script>` extrahieren und mit `node --check` testen.
- Nicht direkt auf `main` pushen: Branch anlegen und Pull Request öffnen. Ein Merge auf `main` deployt automatisch auf GitHub Pages.
