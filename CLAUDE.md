# CLAUDE.md – Hefte (NotesWebApp)

## Worum es geht
«Hefte» ist eine private, handschriftliche Notiz-App fürs **iPad mit Apple Pencil**, gebaut als **Web-App** statt nativer iOS-App (um die Gebühr für das Apple Developer Program zu sparen). Das Vorbild sind Notiz-Apps wie GoodNotes, ohne deren Namen oder Branding zu übernehmen.

- Gehostet auf **GitHub Pages**: https://samuelmatarese.github.io/NotesWebApp/, deployt über die GitHub-Action `.github/workflows/deploy.yml` (Pages-Quelle: «GitHub Actions»)
- Auf dem iPad über Safari → *Teilen → Zum Home-Bildschirm* installiert
- Der Nutzer schreibt **Deutsch (Schweiz)**. Antworten und UI-Texte auf Deutsch, mit «ss» statt «ß» und «…» als Anführungszeichen.

## Aufbau
- **Kein Build-Schritt, kein Framework.** `index.html` enthält nur das Markup und bindet `css/*.css` und `js/main.js` (als `type="module"`) ein. Die Browser laden die ES-Module direkt (`scripts/build.mjs` kopiert beim Deployment nur die Dateien und trägt Version und Dateiliste in `sw.js` ein, der Code bleibt unverändert). Diesen Ansatz beibehalten, ausser der Nutzer will etwas anderes.
- Dateien (Details im README):
  - `css/`: `fonts.css`, `base.css`, `library.css`, `editor.css`, `dialog.css`
  - `sw.js`, `manifest.webmanifest`, `icons/`, `fonts/`, `vendor/` (siehe «Offline / PWA»)
  - `js/`: `main.js` (Einstieg), `config.js` (Konstanten), `util.js`, `prefs.js`, `store.js` (IndexedDB + Zustand `state.books`/`state.book`, `dirty()`/`flush()`), `model.js` (Heft anlegen, Sicherung lesen/schreiben), `ui.js` (`toast()`, `dialog()`), `files.js` (Downloads, jsPDF), `library.js`
  - `js/editor/`: `view.js` (gemeinsamer Editor-Zustand `view`: `pageEls`, `W`, `H`, `cur`, `drawing`), `editor.js`, `render.js`, `input.js`, `swipe.js` (Blättern per Wischen), `history.js`, `pages.js`, `toolbar.js`, `picker.js` (Farbrad für eigene Farben, Schieberegler für die Stärke), `shapes.js` (Formen erzeugen und erkennen), `images.js` (Bilder), `export.js`, `pdf.js` (Vektor-Export)
- Jedes Modul mit Event-Listenern exportiert eine `initX()`-Funktion, die `main.js` aufruft. Zwischen den Editor-Modulen gibt es zirkuläre Importe; das ist in Ordnung, solange auf oberster Ebene eines Moduls keine Funktionen anderer Module aufgerufen werden.
- ES-Module laden nicht über `file://`. Lokal mit `python3 -m http.server` testen.
- `.nojekyll` verhindert, dass GitHub Pages Jekyll anwendet.
- **Keine externen Abhängigkeiten zur Laufzeit** (wegen Offline-Nutzung):
  - Schrift «Figtree» liegt in `fonts/` (woff2, latin, 400–700, SIL OFL, eingebunden über `css/fonts.css`)
  - jsPDF 2.5.1 liegt in `vendor/jspdf/` (MIT) und wird **nur beim PDF-Export** nachgeladen
- **Offline / PWA:** `manifest.webmanifest` (Name, Farben, Icons in `icons/`, Quelle `icons/icon.svg`), `sw.js` als Service Worker. Im Repo hat `sw.js` die Platzhalter `VERSION = 'dev'` und `FILES = []`: dann lädt er zuerst aus dem Netz (lokales Entwickeln). `scripts/build.mjs` setzt beim Deployment die Commit-Version und die Liste aller Dateien ein: dann werden beim Installieren alle Dateien in den Cache `hefte-<Version>` geladen und danach aus dem Cache geliefert (Cache-first). Eine neue Version löscht beim Aktivieren die alten Caches; die Seite zeigt dann «Update geladen – aktiv beim nächsten Öffnen». **Neue Dateien oder Ordner der App** müssen in `ENTRIES` in `scripts/build.mjs` stehen, sonst fehlen sie online und offline.
- `window.claude.use('downloads')` (in `files.js`) stammt aus der ursprünglichen Claude-Artifact-Vorschau. Auf GitHub Pages existiert das nicht, dann greift der Fallback `<a download>`. Der Code ist harmlos und kann bleiben oder entfernt werden.

## Pipeline
- `.github/workflows/deploy.yml`: Bei jedem Push und Pull Request laufen `node scripts/check.mjs` (Syntax aller Module und von `sw.js`, relative Importe/Exporte, Verweise in `index.html`, Manifest-Icons, `url(…)` im CSS, Platzhalter in `sw.js`) und ein Probe-Build. Bei einem Push auf `main` baut `node scripts/build.mjs _site <commit>` die Seite und veröffentlicht sie auf GitHub Pages.

## Datenmodell & Speicherung
- Speicherung in **IndexedDB**, Datenbank `hefte` (Version 3, vom Nutzer so gewünscht: eine Zeile pro Seite):
  - Store `books` (keyPath `id`): nur die Angaben `{ id, title, color, tpl, updated, pageIds, has }`. `pageIds` = Reihenfolge der Seiten, `has` = Heft hat Striche oder Bilder (für die Bibliothek und die Sicherungs-Erinnerung).
  - Store `pages` (keyPath `id`, Index `book`): eine Zeile pro Seite `{ id, book, tpl, strokes, imgs }`, Bilder darin ohne `src`.
  - Store `imgs` (keyPath `id`, Index `book`): `{ id, book, src }`, jedes Bild wird nur einmal geschrieben (`savedImgs`).
  - `dbAll()` lädt beim Start nur `books`. Die Seiten lädt `loadPages(b)` erst beim Öffnen (alle Seiten des Hefts auf einmal, mit Bilddaten; räumt dabei Bilder des Hefts auf, die auf keiner Seite mehr stehen). Beim Schliessen gibt `release(b)` sie wieder frei. Wer Seiten eines nicht geöffneten Hefts braucht (z. B. «Alle sichern»), lädt sie mit `loadPages()` und gibt sie danach frei. Für die Seitenzahl `pageCount(b)`, für «hat Inhalt» `hasPages(b)`.
  - **Gespeichert werden nur geänderte Seiten:** `dirty(p)` merkt sich die Seite `p`; `dirty(null)` nur die Angaben (Titel, Papier, Reihenfolge); `dirty()` ohne Angabe alle Seiten (sicher, aber langsam). `dbPut()` schreibt die Angaben, neue und geänderte Seiten und neue Bilder und löscht Seiten, die nicht mehr im Heft sind (`savedPages`). Wer Seiteninhalt ändert, muss `dirty(p)` mit der Seite aufrufen.
  - `dbDel(id)` löscht Heft, Seiten und Bilder. Ältere Datenbanken (Version 1: ganze Hefte; Version 2: ganze Hefte ohne Bilddaten) baut `upgrade()` beim ersten Öffnen um.
  - Im Speicher haben Bilder immer `src`. Gespeichert wird debounced (400 ms nach einer Änderung) sowie bei `pagehide` und `visibilitychange`.
- Einstellungen liegen in `localStorage` unter `hefte-pref`: `tool` (`pen`, `hl`, `er`, `shape`, `img`), `colors` (gewählte Farbe pro Werkzeug), `width` (Stärke pro Werkzeug in Seiteneinheiten, Bereich `WIDTH_RANGE`; beim Radierer der Radius), `custom` (eigene Farben für `pen`/`hl`, max. `CUSTOM_MAX`), `shape` (Form im Formen-Werkzeug), `snap` (Formen erkennen an/aus), `zoom`, `finger`. `prefs.js` prüft beim Laden alle Werte; ältere Einstellungen mit `size` (Index der drei Stufen) werden in `width` übernommen.
- Eigene Farben und Stärken gehören zum Gerät, nicht zum Heft. Im Heft steht pro Strich ohnehin `c` und `w`, daher keine Änderung am Datenmodell.
- Ein Heft sieht so aus:
  ```js
  { id, title, color /*#rrggbb*/, tpl /*Standard-Papier*/, updated /*ms*/,
    pages: [ { id, tpl: 'blank'|'lined'|'grid'|'dots',
               strokes: [ { t: 'pen'|'hl', c: '#rrggbb', w: Zahl, pts: [x,y,druck, x,y,druck, …] } ],
               imgs: [ { id, src: 'data:image/jpeg;base64,…', x, y, w, h } ] /* optional, fehlt bei älteren Seiten */ } ] }
  ```
- Bilder stehen als data-URL direkt im Heft (und damit in jeder Sicherung). Beim Import gelten nur `data:image/jpeg` und `data:image/png` (keine externen Adressen). Code liest immer `p.imgs || []`.
- **`pts` ist im Speicher und in IndexedDB ein `Float32Array`** (rund ein Drittel des Speichers gegenüber normalen Arrays; gemessen: normale Seite 263 statt etwa 800 KB). Während des Zeichnens ist `pts` ein normales Array, `onUp()` wandelt es mit `toPts()` (model.js) um. `loadPages()` und `cleanBook()` wandeln ältere Seiten bzw. Sicherungen ebenfalls um. In Sicherungen (.json) steht `pts` als gewöhnliche Zahlenliste, gerundet auf 2 Nachkommastellen (Druck: 3) über `ptsJson()`. Code liest `pts` nur über Index und `length`: Gespeicherte `pts` haben kein `push`, und `map`/`slice` liefern wieder ein Float32Array (für ein normales Array `Array.from()`). Beim Import müssen alle Werte endlich sein und höchstens 1e5 betragen (`ptNum()`).
- Seitenkoordinaten sind **normalisiert auf 1000 × 1414** (A4-Verhältnis, `PW`/`PH`) und hängen damit nicht von der Bildschirmgrösse ab.
- Sicherungsformate (.json), beide werden von `readBackup()` in `model.js` gelesen, alles wird validiert und bereinigt:
  - Einzelnes Heft (⋯ → «Sicherung speichern»): `{ app: 'hefte', v: 1, book }`. Beim Import bekommt das Heft eine neue ID (also eine Kopie).
  - Alle Hefte («Alle sichern» in der Bibliothek): `{ app: 'hefte', v: 1, at, books: [ … ] }`. Die Hefte behalten ID und `updated`. Beim Import wird ein vorhandenes Heft nicht doppelt angelegt; ist die Version in der Sicherung neuer, fragt die App einmal «Ersetzen» oder «Behalten».
- «Alle sichern» öffnet das Teilen-Menü (`shareFile()` in `files.js`, auf dem iPad «In Dateien sichern» → iCloud Drive), ohne Teilen-Menü wird heruntergeladen. Schreiben ohne Zutun des Nutzers ist einer Web-App auf dem iPad nicht möglich. `localStorage` `hefte-backup` = `{ at, snooze }`: Zeitpunkt der letzten Gesamtsicherung und bis wann «Später» die Erinnerung vertagt. Die Bibliothek zeigt einen Hinweis, wenn seit der letzten Sicherung Hefte geändert wurden und sie länger als `BACKUP_EVERY_DAYS` (7) her ist.
- **Wichtig:** Ändert sich das Datenmodell, müssen bestehende Hefte und Sicherungen weiter laden. Also Felder migrieren und keine Keys umbenennen.

## Wichtige Umsetzungsdetails
- **Pencil-Eingabe** läuft über Pointer Events: `pointerType === 'pen'` zeichnet, `mouse` auch. `touch` zeichnet nur, wenn «Mit Finger zeichnen» an ist, sonst scrollt der Finger (das ist die Handballen-Erkennung).
- `touchstart` mit `passive:false` ruft `preventDefault()` auf, wenn `touchType === 'stylus'`, damit Safari beim Schreiben nicht scrollt. `touchmove` wird blockiert, solange gezeichnet wird.
- `getCoalescedEvents()` liefert zusätzliche Punkte, wenn verfügbar.
- Der Stift hat eine variable Breite (`wid()`, abhängig vom Druck). Er wird als **eine gefüllte Form** gezeichnet (`penPath()` in `render.js`): Mittellinie mit Quadratkurven über Mittelpunkte glätten und dicht abtasten, Druck glätten, dann Umriss (rechte Kante hin, linke zurück) plus Kreise an den Enden und an Kehren mit Krümmungsradius < 1.5 × halbe Strichbreite (Füllregel «nonzero»). Die Formen werden pro Strich in einer `WeakMap` zwischengespeichert (Schlüssel: Punktanzahl + letzter Druckwert) und beim Schliessen eines Hefts verworfen. Ein fertiger Stiftstrich wird nur obendrauf gezeichnet (`drawOnPage`), die Seite wird nicht neu aufgebaut.
- Der Marker zeichnet mit `multiply` und Alpha 0.38, immer **unter** der Tinte.
- **Speicher-Schutz für iPad:** Canvas-Inhalte werden nur für sichtbare Seiten angelegt (IntersectionObserver, rootMargin `0px 100%`, also aktuelle Seite plus direkte Nachbarn). Unsichtbare Seiten werden auf 0×0 gesetzt. Die Canvas-Auflösung (`canvasScale()`) ist Pixeldichte × Pinch-Zoom, begrenzt auf 3× und 16 Mio. Pixel pro Canvas. Nach einem Pinch-Zoom werden die sichtbaren Seiten neu gerendert. Für den aktiven Strich gibt es **eine** gemeinsame Live-Canvas.
- **Seitengrösse:** Bei 100 % so breit wie möglich (max. 880 px). Passt die Seite dann in der Höhe nicht, aber mit mindestens `FIT_MIN` (75 %) der Breite schon, wird sie ganz eingepasst (Hochformat). Im Querformat bleibt sie breit und scrollt vertikal. Ein `ResizeObserver` auf `#sc` ordnet neu an, auch wenn sich die Höhe der Werkzeugleiste ändert.
- **Blättern horizontal:** Jede Seite liegt in einem `.slot` (`view.slotW`), die Slots stehen nebeneinander. Das Wischen wertet `swipe.js` selbst aus (der native Scroll-Snap war zu empfindlich): Die Seite folgt dem Finger, gewechselt wird ab `SWIPE_DIST` (35 %) der Breite oder bei einem schnellen Wisch (`SWIPE_FLICK_V`, `SWIPE_FLICK_MIN` in `config.js`). Klassen auf `#sc`: `paged` (Seite nicht breiter als Bildschirm: `overflow-x:hidden`, swipe.js blättert), `fit` (Seite passt ganz: auch `overflow-y:hidden`, nichts lässt sich verschieben), `free` (Zoom breiter als Bildschirm: natives Scrollen in beide Richtungen). Pencil, Finger-Zeichenmodus, Zwei-Finger-Gesten und Pinch-Zoom von Safari (`visualViewport.scale` > 1, dann verschiebt der Finger den Ausschnitt) lösen kein Blättern aus. Hat Safari schon zu scrollen begonnen (`touchmove` nicht abbrechbar), bleibt die Geste beim Browser. ‹ ›, Pfeiltasten und Mausrad gehen von `slotAt()` aus (der tatsächlichen Position, auch auf «Seite hinzufügen»). Waagrechtes Trackpad-Scrollen blättert seitenweise. Die aktuelle Seite ergibt sich aus `scrollLeft` (`updCur()`), `goTo(i)` blättert, `pageLeft(i)` liefert die Position. Kommt das Blättern auf einer anderen Seite zur Ruhe, springt die Ansicht sofort (nicht weich, sonst verschiebt sich die Seite beim Schreiben) an deren Anfang (`view.shown`). Nach Einfügen, Löschen und deren Rückgängig zeigt `showPage(i)` die betroffene Seite. Nach der letzten Seite folgt ein Slot «Seite hinzufügen». Blättern auch mit ‹ › an der Seitenanzeige (nötig im Finger-Modus) und mit den Pfeiltasten. Die Seitenanzeige hat `pointer-events:none`, nur ihre Buttons nehmen Eingaben an.
- **Formen** (`shapes.js`) sind gewöhnliche Stiftstriche (`t: 'pen'`, gleichmässiger Druck 0.5), das Datenmodell bleibt gleich. Damit Ecken trotz Glättung spitz bleiben, steht jeder Eckpunkt doppelt in `pts`; Kanten und Bögen haben alle 6 Einheiten einen Stützpunkt.
  - Formen-Werkzeug (`pref.tool === 'shape'`, Farbe und Stärke des Stifts über `inkTool()`): Gerade von Start bis Ende (rastet auf 45°-Schritte ein, wenn < 4° daneben), Dreieck, Viereck und Ellipse im aufgezogenen Rechteck (fast quadratisch → Kreis). Nur Antippen zeichnet nichts.
  - Erkennen (`recognize()`): Steht Stift oder Marker am Ende eines Strichs `SHAPE_HOLD_MS` (600 ms) still (Toleranz `SHAPE_HOLD_TOL` px), wird der Strich zur Geraden, zum Dreieck, Viereck (fast achsparallel → exaktes Rechteck) oder zur Ellipse, sonst bleibt er. Abschaltbar im Menü («Formen erkennen»).
- **PDF-Export als Vektorgrafik** (`pdf.js`): `paint()` aus render.js zeichnet in `PdfCtx`, das den benutzten Teil der Canvas-API (Pfade, Quadratkurven → kubisch, ganze Kreise, Farben `#rrggbb`, `globalAlpha`) in jsPDF-Befehle übersetzt. Stiftstriche liefern ihren Umriss über `penOutline()` (dieselbe Form wie auf dem Bildschirm) an `fillOutline()`. jsPDF kennt keinen Mischmodus «multiply»: Marker kommen mit Deckkraft 0.38, was unter der Tinte auf weissem Papier gleich aussieht. Zeichnet render.js künftig mit weiteren Canvas-Funktionen, muss `PdfCtx` sie auch können. **Dateigrösse:** `floatPrecision: 2` für jsPDF (sonst 16 Nachkommastellen pro Koordinate) und Umrisse der Stiftstriche mit Ramer-Douglas-Peucker vereinfacht (`simplify()`, Abweichung höchstens `PDF_SIMPLIFY` = 0.1 Seiteneinheiten). Beispiel 20 gerade Striche: 147 KB → 6 KB; echte Schrift spart weniger (Kurven brauchen mehr Punkte).
- **Bilder** (`images.js`, Werkzeug `pref.tool === 'img'`): Zeile 2 «Bild einfügen» (`#imgIn`, `accept="image/*"`, auf dem iPad Fotos, Kamera oder Dateien) und «Löschen». Ausserdem Einsetzen (Cmd+V) und Hineinziehen (z. B. aus Fotos in Split View); beides wechselt ins Bild-Werkzeug. Beim Einfügen wird jedes Bild (vom Nutzer so gewünscht) immer zu JPEG (`IMG_QUALITY`, auf Weiss gelegt) und höchstens so gross wie die Seite, A4 hoch bei `IMG_DPI` (200 dpi = 1654 × 2339 px), Startgrösse höchstens `IMG_FIT` der Seite, mitten im sichtbaren Teil der aktuellen Seite.
  - Bilder liegen über dem Papier und unter Marker und Tinte (`paint()`). Dekodiert wird erst, wenn eine Seite sichtbar ist (`WeakMap` in render.js); unsichtbare Seiten geben ihre Bilder frei (`dropImgs()`).
  - Im Bild-Werkzeug wählt Antippen ein Bild aus (Rahmen `.isel` als DOM-Element in der Seite, in Prozent positioniert). Ziehen verschiebt, die Ecken ändern die Grösse mit festem Seitenverhältnis (mind. `IMG_MIN`). Das geht auch mit dem Finger: `grabs()` verhindert dann Scrollen und Blättern. Während des Ziehens fehlt das Bild in der Canvas (`hideImg()`) und der Rahmen zeigt es als `<img>`. Entf/Rücktaste löscht, Escape hebt die Auswahl auf.
  - Undo-Operationen `addimg`, `delimg`, `imgmv`. PDF: `pdfImages()` rechnet jedes Bild vorher neu als JPEG (`PDF_IMG_QUALITY`) in der Grösse, in der es auf der Seite steht, bei `PDF_IMG_DPI` (200 dpi); `PdfCtx.addImg()` bettet es ein (ID als Alias). PNG-Export lädt die Bilder vorher (`loadImgs()`).
  - Der Radierer löscht keine Bilder.
- Der Radierer löscht ganze Striche (Treffertest über den Abstand Punkt–Segment, mit der maximalen gezeichneten Strichbreite).
- Undo/Redo arbeitet mit einem Operations-Stack (`add`, `er`, `tpl`, `addpg`, `delpg`, max. 300 Einträge) und gilt pro geöffnetem Heft.
- Wegen `prompt`/`confirm` war die Artifact-Vorschau eingeschränkt, deshalb gibt es eigene Dialoge (`dialog()`) und Toasts (`toast()`).
- Safari auf dem iPad gibt `<button>` eigenes Padding. `base.css` setzt das zurück, sonst sitzen Icons und Auswahlringe schief. Prüfen lässt sich das nur auf echtem Safari, Chromium zeigt den Fehler nicht.
- **Werkzeugleiste** (vom Nutzer so gewünscht) mit zwei festen Zeilen: Zeile 1 (`.row1`) Zurück und Titel, mittig die Hauptwerkzeuge Stift, Marker, Radierer, Formen, Bild, rechts Rückgängig, Wiederholen, Menü. Zeile 2 (`.row2`, `#ctx`) zeigt nur die Einstellungen des gewählten Werkzeugs: Stift/Marker Farben und Stärke, Radierer Grösse, Formen die Formen plus Farben und Stärke des Stifts, Bild «Bild einfügen» und «Löschen». Beide Zeilen haben eine feste Höhe, damit beim Werkzeugwechsel nichts springt; passt Zeile 2 nicht, lässt sie sich waagrecht schieben. Klicks beider Zeilen (`.tools`) laufen über denselben Handler in `toolbar.js`.
- Design: Tischgrau als Hintergrund, weisses Papier, Kobalt (`#2f5bea`) als Akzent. Hell/Dunkel über `light-dark()`. Touch-Ziele mindestens 44 px, Safe-Area-Insets werden berücksichtigt.

## Stand
Fertig und online: offline nutzbar (Service Worker), Bibliothek (Hefte anlegen, umbenennen, löschen), Stift, Marker, Radierer, Farben (Vorgaben plus eigene über ein Farbrad), Stärken (3 Stufen plus Schieberegler), Formen (Werkzeug und Erkennung beim Stillhalten), Bilder (einfügen, verschieben, Grösse ändern), zweizeilige Werkzeugleiste, 4 Papierarten, Seiten einfügen und löschen, Zoom, Undo/Redo, Seitenanzeige, Export als PNG, PDF (Vektorgrafik) und JSON, Sicherung aller Hefte mit Erinnerung, JSON-Import (einzeln oder alle).

Noch nicht auf einem echten iPad getestet. Erstes Feedback des Nutzers dazu abwarten.

## Mögliche nächste Schritte (vom Nutzer noch nicht entschieden)
- PDFs importieren und beschriften (pdf.js)
- Lasso-Werkzeug zum Auswählen und Verschieben von Strichen
- Hover-Vorschau mit dem Pencil (iPads ab M2)
- Text-Boxen
- Suche und Ordner in der Bibliothek

## Arbeitsweise
- Änderungen im passenden Modul unter `js/` bzw. `css/`. Vor dem Commit `node scripts/check.mjs` ausführen.
- Nicht direkt auf `main` pushen: Branch anlegen und Pull Request öffnen. Ein Merge auf `main` deployt über die Pipeline automatisch auf GitHub Pages.
- **Nach jedem Pull Request, den Claude erstellt, immer ohne Nachfrage** (vom Nutzer so gewünscht):
  1. Review der PR durchführen (Skill `code-review` mit der PR-URL, Stufe `high`).
  2. Gefundene Probleme beheben, testen (`node scripts/check.mjs` und im Browser), auf den PR-Branch pushen. Was sich nur auf einem echten iPad prüfen lässt, nicht raten, sondern im PR und in der Antwort erwähnen.
  3. Warten, bis die Prüfung der Pipeline («Prüfen & Deployen» → «Prüfen») grün ist. Schlägt sie fehl: beheben, nicht übergehen.
  4. Die PR auf `main` mergen (Merge-Commit). Danach deployt die Pipeline automatisch.
  5. Dem Nutzer kurz berichten: Funde, was behoben wurde, was offen bleibt.
