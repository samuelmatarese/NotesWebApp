# Hefte

Private, handschriftliche Notiz-App fürs **iPad mit Apple Pencil**, als Web-App ohne Build-Schritt und ohne Framework.

**Online:** https://samuelmatarese.github.io/NotesWebApp/

## Aufbau

```
index.html            Markup (Bibliothek, Editor, Dialog) und Einbindung von CSS/JS
sw.js                 Service Worker (offline nutzbar)
manifest.webmanifest  Name, Farben, Icons für den Home-Bildschirm
icons/                App-Icon (Quelle icon.svg, daraus die PNGs)
fonts/                Schrift Figtree (SIL OFL)
vendor/jspdf/         jsPDF 2.5.1 für den PDF-Export (MIT)
vendor/pdfjs/         pdf.js 4.10.38 für den PDF-Import (Apache 2.0)
css/
  fonts.css           Schrift lokal einbinden
  base.css            Farben, Grundlayout, Icons
  library.css         Bibliothek mit Heftumschlägen
  editor.css          Werkzeugleiste, Seiten, Menü
  dialog.css          Dialoge und Toasts
js/                   ES-Module, direkt vom Browser geladen
  main.js             Einstiegspunkt: verdrahtet alles und lädt die Hefte
  config.js           Konstanten (Seitengrösse, Paletten, Papierarten, Stärken)
  util.js             Hilfsfunktionen
  prefs.js            Einstellungen (localStorage «hefte-pref»)
  store.js            IndexedDB (Hefte, Seiten, Bilder), App-Zustand, Speichern geänderter Seiten
  model.js            Datenmodell, Sicherung lesen/schreiben (inkl. Validierung)
  ui.js               toast() und dialog()
  files.js            Downloads, jsPDF nachladen
  library.js          Bibliothek
  pdfimport.js        PDF importieren (Seiten als Hintergrund)
  editor/
    view.js           Gemeinsamer Zustand des Editors
    editor.js         Heft öffnen/schliessen, Seiten aufbauen, Layout & Zoom
    render.js         Papier und Striche zeichnen, Radierer-Treffertest
    input.js          Pencil-/Maus-/Finger-Eingabe
    swipe.js          Blättern per Wischen
    history.js        Rückgängig / Wiederholen
    pages.js          Seiten einfügen, löschen, aktuelle Seite
    toolbar.js        Werkzeugleiste und Menü
    picker.js         Farbrad (eigene Farben) und Schieberegler (Stärke)
    shapes.js         Formen (Gerade, Dreieck, Viereck, Kreis) erzeugen und erkennen
    smooth.js         Glättung der Stifteingabe gegen Zittern (One Euro Filter)
    images.js         Bilder einfügen, auswählen, verschieben, Grösse ändern, löschen
    select.js         Auswählen per Viereck: verschieben, kopieren, einfügen, löschen
    export.js         PNG, PDF, JSON
    pdf.js            PDF als Vektorgrafik (Canvas-Befehle → jsPDF)
scripts/check.mjs     Prüfskript (Syntax, Importe, Verweise) für die Pipeline
scripts/build.mjs     Baut _site/ fürs Deployment und setzt Version und Dateiliste in sw.js ein
```

## Lokal starten

ES-Module laden nicht über `file://`, deshalb einen kleinen Webserver starten:

```bash
python3 -m http.server 8000
```

Dann http://localhost:8000 öffnen. Prüfen wie in der Pipeline:

```bash
node scripts/check.mjs
```

## PDF importieren

«PDF importieren» in der Bibliothek legt ein neues Heft an: Jede Seite des PDFs wird zum festen
Hintergrund einer Heftseite, auf dem man schreiben und markieren kann. Der Hintergrund lässt sich
nicht verschieben oder radieren und kommt beim PDF-Export mit.

## Sicherung

Die Hefte liegen nur im Browser auf dem Gerät. «Alle sichern» in der Bibliothek erstellt eine Datei mit
allen Heften und öffnet das Teilen-Menü (auf dem iPad z. B. «In Dateien sichern» → iCloud Drive). Wurde
länger als 7 Tage nicht gesichert und seither etwas geändert, erinnert die Bibliothek daran.
«Sicherung laden» stellt einzelne Hefte oder alle wieder her, ohne Hefte doppelt anzulegen.

Unter den Heften zeigt die Bibliothek, wie viel Speicher belegt und wie viel noch frei ist, und ob das
System die Daten dauerhaft aufbewahrt (sonst darf es sie bei Speichermangel löschen). Ab 80 % belegt warnt sie.

## Offline

Beim ersten Öffnen mit Internet lädt der Service Worker alle Dateien der App aufs Gerät.
Danach startet die App auch ohne Internet. Updates werden im Hintergrund geladen, sobald man
online ist, und sind beim nächsten Öffnen aktiv. Die Hefte selbst liegen ohnehin lokal (IndexedDB).

## Deployment

Die GitHub-Action `.github/workflows/deploy.yml` prüft jeden Push und Pull Request.
Bei einem Push auf `main` baut `scripts/build.mjs` die Seite und sie wird automatisch auf GitHub Pages veröffentlicht.

Einmalig in den Repository-Einstellungen: **Settings → Pages → Build and deployment → Source: «GitHub Actions»**.
