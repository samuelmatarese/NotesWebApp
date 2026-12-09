/* Export: Seite als PNG, Heft als PDF (Vektorgrafik), Sicherung als JSON */
import { $, fname } from '../util.js';
import { state } from '../store.js';
import { toast } from '../ui.js';
import { saveFile, loadJsPdf } from '../files.js';
import { toBackup } from '../model.js';
import { view } from './view.js';
import { renderTo, loadImgs } from './render.js';
import { closeMenu } from './toolbar.js';
import { pdfPage, pdfImages } from './pdf.js';

async function exportPng() {
  closeMenu();
  const { book } = state;
  const n = view.cur;
  await loadImgs([book.pages[n]]);
  renderTo(book.pages[n], 2000).toBlob((b) => b && saveFile(`${fname(book.title)} Seite ${n + 1}.png`, b), 'image/png');
}

function exportJson() {
  closeMenu();
  const { book } = state;
  saveFile(`${fname(book.title)}.json`, new Blob([toBackup(book)], { type: 'application/json' }));
}

async function exportPdf() {
  closeMenu();
  const { book } = state;
  toast('PDF wird erstellt …');
  try {
    const { jsPDF } = await loadJsPdf();
    const imgs = await pdfImages(book.pages);
    // 2 Nachkommastellen (in Punkt, 1/72 Zoll) reichen bei weitem; ohne schreibt jsPDF 16 und das PDF wird gross
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true, floatPrecision: 2 });
    // Vektorgrafik: Striche und Papier bleiben bei jedem Zoom und beim Drucken scharf
    book.pages.forEach((p, i) => {
      if (i) doc.addPage();
      pdfPage(doc, p, imgs);
    });
    await saveFile(`${fname(book.title)}.pdf`, doc.output('blob'));
    if (imgs.missing) toast(imgs.missing === 1 ? '1 Bild liess sich nicht lesen und fehlt im PDF' : `${imgs.missing} Bilder liessen sich nicht lesen und fehlen im PDF`);
  } catch {
    toast('PDF konnte nicht erstellt werden');
  }
}

export function initExport() {
  $('#mPng').onclick = exportPng;
  $('#mPdf').onclick = exportPdf;
  $('#mJson').onclick = exportJson;
}
