/* Export: Seite als PNG, Heft als PDF (Vektorgrafik), Sicherung als JSON */
import { $, fname } from '../util.js';
import { state } from '../store.js';
import { toast, dialog } from '../ui.js';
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

/**
 * Liest eine Seitenangabe wie «4-8» oder «1, 3, 5–7» (Seitennummern ab 1, «8-4» wie «4-8»).
 * Liefert die Indizes (ab 0) aufsteigend und ohne Doppelte, oder null, wenn die Angabe ungültig ist.
 */
export function parsePages(str, n) {
  const out = new Set();
  const parts = String(str).split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  for (const part of parts) {
    const m = /^(\d+)\s*(?:[-–—]\s*(\d+))?$/.exec(part);
    if (!m) return null;
    let a = +m[1];
    let b = m[2] === undefined ? a : +m[2];
    if (b < a) [a, b] = [b, a]; // «8-4» = 4 bis 8
    if (a < 1 || b > n) return null;
    for (let i = a; i <= b; i++) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

/** Fragt, welche Seiten ins PDF sollen. Liefert die Indizes oder null bei Abbruch. */
async function askPages(book) {
  const n = book.pages.length;
  if (n === 1) return [0];
  const cur = view.cur + 1;
  let val = `1-${n}`;
  for (;;) {
    const v = await dialog({
      title: 'Heft als PDF',
      html: `<div class="fl">Seiten<div class="seg s3" id="pdfQ">
  <label><input type="radio" name="pq" value="1-${n}" ${val === `1-${n}` ? 'checked' : ''}><span>Alle (${n})</span></label>
  <label><input type="radio" name="pq" value="${cur}" ${val === String(cur) ? 'checked' : ''}><span>Diese (${cur})</span></label>
  <label><input type="radio" name="pq" value="" ${val !== `1-${n}` && val !== String(cur) ? 'checked' : ''}><span>Bereich</span></label></div></div>
<label class="fl">Seiten, z. B. 4-8 oder 1, 3, 5-7<input id="pdfR" type="text" autocomplete="off" value="${val}" data-nofocus></label>`,
      buttons: [
        { v: 'cancel', t: 'Abbrechen' },
        { v: 'ok', t: 'Erstellen', pri: true },
      ],
      init: () => {
        const inp = $('#pdfR');
        $('#pdfQ').onchange = (e) => {
          if (e.target.value) inp.value = e.target.value;
          else {
            inp.focus();
            inp.select();
          }
        };
        inp.oninput = () => {
          const r = document.querySelector(`#pdfQ input[value="${CSS.escape(inp.value.trim())}"]`);
          (r || document.querySelector('#pdfQ input[value=""]')).checked = true;
        };
      },
    });
    if (v !== 'ok') return null;
    val = $('#pdfR').value.trim();
    const idx = parsePages(val, n);
    if (idx) return idx;
    toast(`Ungültige Seitenangabe: Seiten 1 bis ${n}, z. B. 4-8`);
  }
}

/** «4-8», «1, 3, 5-7» für den Dateinamen */
function rangeName(idx) {
  const out = [];
  for (let k = 0; k < idx.length; ) {
    let e = k;
    while (e + 1 < idx.length && idx[e + 1] === idx[e] + 1) e++;
    out.push(e > k ? `${idx[k] + 1}-${idx[e] + 1}` : `${idx[k] + 1}`);
    k = e + 1;
  }
  return out.join(', ');
}

async function exportPdf() {
  closeMenu();
  const { book } = state;
  const idx = await askPages(book);
  if (!idx || state.book !== book) return;
  const pages = idx.map((i) => book.pages[i]);
  const all = pages.length === book.pages.length;
  toast('PDF wird erstellt …');
  try {
    const { jsPDF } = await loadJsPdf();
    const imgs = await pdfImages(pages);
    // 2 Nachkommastellen (in Punkt, 1/72 Zoll) reichen bei weitem; ohne schreibt jsPDF 16 und das PDF wird gross
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true, floatPrecision: 2 });
    // Vektorgrafik: Striche und Papier bleiben bei jedem Zoom und beim Drucken scharf
    pages.forEach((p, i) => {
      if (i) doc.addPage();
      pdfPage(doc, p, imgs);
    });
    const name = all ? fname(book.title) : `${fname(book.title)} Seite${pages.length > 1 ? 'n' : ''} ${rangeName(idx)}`;
    await saveFile(`${name}.pdf`, doc.output('blob'));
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
