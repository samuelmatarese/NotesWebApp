/* Editor: Heft öffnen/schliessen, Seiten aufbauen, Layout & Zoom */
import { PW, PH, ZOOMS, FIT_MIN } from '../config.js';
import { $, esc } from '../util.js';
import { pref } from '../prefs.js';
import { state, dirty, flush, loadPages, release } from '../store.js';
import { dialog, toast } from '../ui.js';
import { renderLib, renderStorage } from '../library.js';
import { sc, inner, view } from './view.js';
import { drawPage, clearCaches, dropImgs } from './render.js';
import { placeSel, clearSel } from './images.js';
import { placeBox, clearBox } from './select.js';
import { resetHistory } from './history.js';
import { addPage, updCur } from './pages.js';
import { renderTools, closeMenu } from './toolbar.js';

// Canvas-Inhalte nur für die sichtbare Seite und ihre direkten Nachbarn anlegen, sonst 0×0 –
// spart Speicher auf dem iPad. (rootMargin 100 % = eine Bildschirmbreite links und rechts)
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      const d = e.target;
      d._vis = e.isIntersecting;
      if (d._vis) drawPage(d);
      else {
        d._c.width = 0;
        d._c.height = 0;
        dropImgs(d._p);
      }
    }
  },
  { root: sc, rootMargin: '0px 100%' },
);

let opening = false;

/** Öffnet ein Heft: lädt erst seine Seiten aus der Datenbank */
export async function openBook(id) {
  const book = state.books.find((b) => b.id === id);
  if (!book || opening || state.book) return;
  opening = true;
  try {
    await loadPages(book);
  } catch {
    toast('Heft konnte nicht geladen werden');
    return;
  } finally {
    opening = false;
  }
  if (!state.books.includes(book) || state.book) return;
  state.book = book;
  view.cur = book.pages.length - 1; // ein Heft öffnet immer auf der letzten Seite
  resetHistory();
  $('#lib').hidden = true;
  $('#ed').hidden = false;
  closeMenu();
  $('#bTitle').textContent = book.title;
  renderTools(); // zuerst: die Werkzeugleiste kann umbrechen und bestimmt die Höhe für die Seiten
  buildPages();
  sc.scrollTop = 0;
  sc.scrollLeft = pageLeft(view.cur);
  view.shown = view.cur;
  updCur();
}

function closeBook() {
  const book = state.book;
  // Seiten erst freigeben, wenn sie sicher gespeichert sind; sonst bleiben sie im Speicher
  // und werden beim nächsten Öffnen erneut gespeichert
  flush().then((ok) => {
    if (ok) release(book);
    renderStorage(); // erst jetzt ist das Gespeicherte in der Belegung enthalten
  });
  state.book = null;
  io.disconnect();
  inner.innerHTML = '';
  view.pageEls = [];
  clearSel();
  clearBox();
  clearCaches();
  $('#ed').hidden = true;
  $('#lib').hidden = false;
  renderLib();
}

const slot = (cls) => {
  const s = document.createElement('div');
  s.className = cls;
  inner.appendChild(s);
  return s;
};

/**
 * Baut alle Seiten-Elemente neu auf (nach Öffnen, Einfügen, Löschen).
 * Jede Seite liegt in einem eigenen «Slot» in Bildschirmbreite; die Slots stehen nebeneinander
 * und rasten beim Wischen ein (CSS Scroll Snap). Rechts nach der letzten Seite folgt ein Slot
 * zum Hinzufügen einer Seite.
 */
export function buildPages() {
  io.disconnect();
  inner.innerHTML = '';
  view.pageEls = state.book.pages.map((p, i) => {
    const s = slot('slot');
    const d = document.createElement('div');
    d.className = 'pg';
    d.dataset.i = i;
    const c = document.createElement('canvas');
    d.appendChild(c);
    d._c = c;
    d._p = p;
    d._s = s;
    s.appendChild(d);
    return d;
  });
  view.addSlot = slot('slot add');
  const add = document.createElement('button');
  add.className = 'addpg';
  add.innerHTML = '<svg class="i"><use href="#i-plus"/></svg>Seite hinzufügen';
  add.onclick = () => addPage(state.book.pages.length);
  view.addSlot.appendChild(add);
  layout();
  view.pageEls.forEach((d) => io.observe(d));
  placeSel(); // Auswahlrahmen eines Bildes wieder anbringen
  placeBox();
}

/** scrollLeft, bei dem Seite `i` mittig steht */
export const pageLeft = (i) => i * view.slotW + (view.slotW - sc.clientWidth) / 2;

/** Abstand über und unter der Seite im Slot (CSS-Padding, inkl. Platz für die Seitenanzeige) */
function slotPadY() {
  const s = view.pageEls[0] && view.pageEls[0]._s;
  if (!s) return 100;
  const cs = getComputedStyle(s);
  return parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
}

/** Passt Seiten- und Slotgrösse an Fensterbreite und Zoom an und behält die aktuelle Seite. */
export function layout() {
  const ratio = sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0;
  const z = ZOOMS[pref.zoom] || 1;
  const padY = slotPadY();
  // Grundbreite bei 100 %: so breit wie möglich (max. 880 px); passt die Seite dann in der Höhe
  // knapp nicht, so weit verkleinern, dass sie ganz sichtbar ist
  const byWidth = Math.min(sc.clientWidth - 32, 880);
  const byHeight = ((sc.clientHeight - padY) * PW) / PH;
  const base = byHeight < byWidth && byHeight >= byWidth * FIT_MIN ? byHeight : byWidth;
  view.W = Math.max(240, Math.floor(base * z));
  view.H = Math.round((view.W * PH) / PW);
  // Ein Slot ist so breit wie der Bildschirm, bei starkem Zoom so breit wie die Seite
  view.slotW = Math.max(sc.clientWidth, view.W + 32);
  const sw = view.slotW + 'px';
  for (const d of view.pageEls) {
    d.style.width = view.W + 'px';
    d.style.height = view.H + 'px';
    d._s.style.width = sw;
    if (d._vis) drawPage(d);
  }
  if (view.addSlot) view.addSlot.style.width = sw;
  // Ist die Seite breiter als der Bildschirm (Zoom), frei scrollen und nicht einrasten.
  // Sonst blättert swipe.js seitenweise, und passt die Seite auch in der Höhe ganz auf den
  // Bildschirm, lässt sie sich mit dem Finger gar nicht verschieben.
  const free = view.slotW > sc.clientWidth;
  sc.classList.toggle('free', free);
  sc.classList.toggle('paged', !free);
  sc.classList.toggle('fit', !free && view.H + padY <= sc.clientHeight);
  view.cur = Math.max(0, Math.min(view.cur, view.pageEls.length - 1));
  sc.scrollLeft = pageLeft(view.cur);
  sc.scrollTop = ratio * sc.scrollHeight;
  $('#zv').textContent = Math.round(z * 100) + ' %';
}

async function renameBook() {
  const book = state.book;
  const v = await dialog({
    title: 'Heft umbenennen',
    html: `<label class="fl">Titel<input id="rn" type="text" value="${esc(book.title)}" maxlength="80"></label>`,
    buttons: [
      { v: 'cancel', t: 'Abbrechen' },
      { v: 'ok', t: 'Sichern', pri: true },
    ],
  });
  if (v === 'ok') {
    book.title = ($('#rn').value.trim() || book.title).slice(0, 80);
    $('#bTitle').textContent = book.title;
    dirty(null);
  }
}

export function initEditor() {
  $('#backBtn').onclick = closeBook;
  $('#bTitle').onclick = renameBook;
  // Neu anordnen, wenn sich der Seitenbereich ändert: Fenster, Drehen, aber auch wenn die
  // Werkzeugleiste umbricht (z. B. beim Wechsel zum Radierer)
  let size = '';
  new ResizeObserver(() => {
    const now = sc.clientWidth + '×' + sc.clientHeight;
    if (now === size) return;
    size = now;
    if (state.book && view.pageEls.length) layout();
  }).observe(sc);
  // Nach dem Pinch-Zoom die sichtbaren Seiten in höherer Auflösung neu zeichnen
  if (window.visualViewport) {
    let t = 0;
    let last = visualViewport.scale;
    visualViewport.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (!state.book || visualViewport.scale === last) return;
        last = visualViewport.scale;
        for (const d of view.pageEls) if (d._vis) drawPage(d);
      }, 250);
    });
  }
}
