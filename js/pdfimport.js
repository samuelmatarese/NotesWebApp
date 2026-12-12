/*
 * PDF importieren: Jede Seite des PDFs wird mit pdf.js (vendor/pdfjs, nur hier nachgeladen) zu einem
 * JPEG gerendert und als Hintergrund einer Heftseite eingesetzt. Der Hintergrund ist ein gewöhnliches
 * Bild in `page.imgs` mit `bg: true`: Er liegt unter allem, lässt sich weder auswählen noch verschieben
 * oder löschen und wird wie jedes Bild gespeichert, gesichert und ins PDF exportiert.
 */
import { PW, PH, IMG_DPI, IMG_QUALITY, PDF_IMPORT_ASK } from './config.js';
import { uid } from './util.js';
import { makePage } from './model.js';
import { toast, dialog } from './ui.js';

const LIB = new URL('../vendor/pdfjs/', import.meta.url).href;

let lib = null;
function loadPdfJs() {
  if (!lib)
    lib = import(LIB + 'pdf.min.mjs').then(
      (m) => {
        m.GlobalWorkerOptions.workerSrc = LIB + 'pdf.worker.min.mjs';
        return m;
      },
      (e) => {
        lib = null;
        throw e;
      },
    );
  return lib;
}

/** Grösste Pixelmasse: eine A4-Seite bei IMG_DPI (wie eingefügte Bilder) */
const MAX_W = Math.round((210 / 25.4) * IMG_DPI);
const MAX_H = Math.round((297 / 25.4) * IMG_DPI);

/** Rendert eine PDF-Seite als JPEG (data-URL) und liefert sie mit ihrem Seitenverhältnis */
async function renderPage(page) {
  const vp1 = page.getViewport({ scale: 1 }); // berücksichtigt auch /Rotate
  const scale = Math.min(MAX_W / vp1.width, MAX_H / vp1.height);
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(vp.width));
  c.height = Math.max(1, Math.round(vp.height));
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; // JPEG kennt keine Transparenz
  x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: x, viewport: vp }).promise;
  const src = c.toDataURL('image/jpeg', IMG_QUALITY);
  c.width = c.height = 0; // Speicher sofort freigeben (iPad)
  page.cleanup();
  return { src, ratio: vp1.width / vp1.height };
}

/**
 * Hintergrund für eine Heftseite: so gross wie möglich, waagrecht mittig, oben bündig
 * (bei Folien im Querformat bleibt darunter Platz für Notizen).
 */
function bgImg(src, ratio) {
  let w = PW;
  let h = PW / ratio;
  if (h > PH) {
    h = PH;
    w = PH * ratio;
  }
  return { id: uid(), src, x: (PW - w) / 2, y: 0, w, h, bg: true };
}

/**
 * Liest ein PDF und liefert die Heftseiten (Papier «Leer», PDF-Seite als Hintergrund).
 * Liefert null bei Abbruch; wirft bei einem Fehler (mit `e.name === 'PasswordException'` bei Passwortschutz).
 */
export async function pdfToPages(file) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({
    data,
    standardFontDataUrl: LIB + 'standard_fonts/',
    isEvalSupported: false,
  }).promise;
  try {
    const n = doc.numPages;
    if (n > PDF_IMPORT_ASK) {
      const v = await dialog({
        title: 'Grosses PDF',
        html: `<p>Das PDF hat ${n} Seiten. Das Importieren dauert eine Weile und braucht etwa ${Math.round(n * 0.4)} MB Speicher.</p>`,
        buttons: [
          { v: 'cancel', t: 'Abbrechen' },
          { v: 'ok', t: 'Importieren', pri: true },
        ],
      });
      if (v !== 'ok') return null;
    }
    const pages = [];
    for (let i = 1; i <= n; i++) {
      toast(`PDF wird importiert … ${i} / ${n}`);
      const { src, ratio } = await renderPage(await doc.getPage(i));
      const p = makePage('blank');
      p.imgs = [bgImg(src, ratio)];
      pages.push(p);
    }
    return pages;
  } finally {
    doc.destroy();
  }
}
