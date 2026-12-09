/* Editor: Heft öffnen/schliessen, Seiten aufbauen, Layout & Zoom */
import { PW, PH, ZOOMS } from '../config.js';
import { $, esc } from '../util.js';
import { pref } from '../prefs.js';
import { state, dirty, flush } from '../store.js';
import { dialog } from '../ui.js';
import { renderLib } from '../library.js';
import { sc, inner, view } from './view.js';
import { drawPage, clearPathCache } from './render.js';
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
      }
    }
  },
  { root: sc, rootMargin: '0px 100%' },
);

export function openBook(id) {
  const book = state.books.find((b) => b.id === id);
  if (!book) return;
  state.book = book;
  view.cur = 0;
  resetHistory();
  $('#lib').hidden = true;
  $('#ed').hidden = false;
  closeMenu();
  $('#bTitle').textContent = book.title;
  buildPages();
  sc.scrollTop = 0;
  sc.scrollLeft = 0;
  view.shown = 0;
  renderTools();
  updCur();
}

function closeBook() {
  flush();
  state.book = null;
  io.disconnect();
  inner.innerHTML = '';
  view.pageEls = [];
  clearPathCache();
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
}

/** scrollLeft, bei dem Seite `i` mittig steht */
export const pageLeft = (i) => i * view.slotW + (view.slotW - sc.clientWidth) / 2;

/** Passt Seiten- und Slotgrösse an Fensterbreite und Zoom an und behält die aktuelle Seite. */
export function layout() {
  const ratio = sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0;
  const z = ZOOMS[pref.zoom] || 1;
  view.W = Math.max(240, Math.round(Math.min(sc.clientWidth - 32, 880) * z));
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
  // Ist die Seite breiter als der Bildschirm (Zoom), nicht einrasten: sonst springt schon ein
  // kurzes Verschieben innerhalb der Seite zur nächsten Seite
  sc.classList.toggle('free', view.slotW > sc.clientWidth);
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
    dirty();
  }
}

export function initEditor() {
  $('#backBtn').onclick = closeBook;
  $('#bTitle').onclick = renameBook;
  addEventListener('resize', () => {
    if (state.book) layout();
  });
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
