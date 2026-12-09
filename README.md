# Hefte

Private, handschriftliche Notiz-App fürs **iPad mit Apple Pencil**, als Web-App ohne Build-Schritt und ohne Framework.

**Online:** https://samuelmatarese.github.io/NotesWebApp/

## Aufbau

```
index.html            Markup (Bibliothek, Editor, Dialog) und Einbindung von CSS/JS
css/
  base.css            Farben, Grundlayout, Icons
  library.css         Bibliothek mit Heftumschlägen
  editor.css          Werkzeugleiste, Seiten, Menü
  dialog.css          Dialoge und Toasts
js/                   ES-Module, direkt vom Browser geladen
  main.js             Einstiegspunkt: verdrahtet alles und lädt die Hefte
  config.js           Konstanten (Seitengrösse, Paletten, Papierarten, Stärken)
  util.js             Hilfsfunktionen
  prefs.js            Einstellungen (localStorage «hefte-pref»)
  store.js            IndexedDB, App-Zustand, automatisches Speichern
  model.js            Datenmodell, Sicherung lesen/schreiben (inkl. Validierung)
  ui.js               toast() und dialog()
  files.js            Downloads, jsPDF nachladen
  library.js          Bibliothek
  editor/
    view.js           Gemeinsamer Zustand des Editors
    editor.js         Heft öffnen/schliessen, Seiten aufbauen, Layout & Zoom
    render.js         Papier und Striche zeichnen, Radierer-Treffertest
    input.js          Pencil-/Maus-/Finger-Eingabe
    swipe.js          Blättern per Wischen
    history.js        Rückgängig / Wiederholen
    pages.js          Seiten einfügen, löschen, aktuelle Seite
    toolbar.js        Werkzeugleiste und Menü
    export.js         PNG, PDF, JSON
scripts/check.mjs     Prüfskript (Syntax, Importe, Verweise) für die Pipeline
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

## Deployment

Die GitHub-Action `.github/workflows/deploy.yml` prüft jeden Push und Pull Request.
Bei einem Push auf `main` wird die App automatisch auf GitHub Pages veröffentlicht.

Einmalig in den Repository-Einstellungen: **Settings → Pages → Build and deployment → Source: «GitHub Actions»**.
