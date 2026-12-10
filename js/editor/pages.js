/* Seiten: aktuelle Seite bestimmen, einfügen, löschen */
import { $ } from '../util.js';
import { state, dirty } from '../store.js';
import { dialog, dialogOpen, toast } from '../ui.js';
import { makePage } from '../model.js';
import { sc, view } from './view.js';
import { buildPages, pageLeft } from './editor.js';
import { push } from './history.js';
import { renderTpl, closeMenu } from './toolbar.js';

/** Bestimmt die aktuelle Seite (der Slot in der Bildschirmmitte) und aktualisiert die Anzeige. */
export function updCur() {
  const book = state.book;
  if (!book) return;
  const n = book.pages.length;
  const i = Math.floor((sc.scrollLeft + sc.clientWidth / 2) / (view.slotW || sc.clientWidth));
  view.cur = Math.max(0, Math.min(i, n - 1));
  $('#indTxt').textContent = `${view.cur + 1} / ${n}`;
  $('#prevPg').disabled = view.cur === 0;
  $('#nextPg').disabled = view.cur === n - 1;
  renderTpl();
}

/**
 * Zeigt nach dem Neuaufbau (Einfügen, Löschen, Rückgängig) Seite `i` von ihrem Anfang an.
 */
export function showPage(i) {
  view.cur = Math.max(0, Math.min(i, state.book.pages.length - 1));
  view.shown = view.cur;
  buildPages();
  sc.scrollTop = 0;
  updCur();
}

/** Slot, der gerade in der Mitte steht (anders als `view.cur` auch der Platz «Seite hinzufügen»). */
export const slotAt = () => Math.round((sc.scrollLeft - pageLeft(0)) / view.slotW);

/** Blättert zu Seite `i` (i = Seitenanzahl ist der Platz «Seite hinzufügen»). */
export function goTo(i, smooth = true) {
  const n = state.book.pages.length;
  i = Math.max(0, Math.min(i, n));
  sc.scrollTo({ left: pageLeft(i), behavior: smooth ? 'smooth' : 'auto' });
}

/** Fügt an Index `i` eine leere Seite mit dem Papier der aktuellen Seite ein. */
export function addPage(i) {
  const book = state.book;
  const src = book.pages[Math.min(view.cur, book.pages.length - 1)] || {};
  const pg = makePage(src.tpl || book.tpl);
  if (src.gap) pg.gap = src.gap; // gleicher Linienabstand wie die aktuelle Seite
  book.pages.splice(i, 0, pg);
  push({ k: 'addpg', i, pg });
  buildPages();
  dirty(pg);
  requestAnimationFrame(() => goTo(i));
}

export async function delPage() {
  const book = state.book;
  closeMenu();
  if (book.pages.length < 2) {
    toast('Ein Heft braucht mindestens eine Seite');
    return;
  }
  const v = await dialog({
    title: `Seite ${view.cur + 1} löschen?`,
    html: '<p>Du kannst das mit «Rückgängig» wiederherstellen, solange das Heft offen ist.</p>',
    buttons: [
      { v: 'cancel', t: 'Abbrechen' },
      { v: 'ok', t: 'Löschen', pri: true },
    ],
  });
  if (v !== 'ok') return;
  const i = view.cur;
  const pg = book.pages[i];
  book.pages.splice(i, 1);
  push({ k: 'delpg', i, pg });
  showPage(i);
  dirty(null); // nur die Reihenfolge; dbPut entfernt die Seite
}

export function initPages() {
  let raf = 0;
  let settleT = 0;
  sc.addEventListener(
    'scroll',
    () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          updCur();
        });
      // Kommt das Blättern auf einer anderen Seite zur Ruhe, an deren Anfang springen
      clearTimeout(settleT);
      settleT = setTimeout(() => {
        if (!state.book || view.drawing || view.cur === view.shown) return;
        view.shown = view.cur;
        // sofort, nicht weich: sonst verschiebt sich die Seite, wenn man gleich zu schreiben beginnt.
        // Nur setzen, wenn nötig – jede Zuweisung bricht eine laufende Scroll-Animation ab.
        if (sc.scrollTop) sc.scrollTop = 0;
      }, 200);
    },
    { passive: true },
  );
  $('#prevPg').onclick = () => goTo(slotAt() - 1);
  $('#nextPg').onclick = () => goTo(view.cur + 1);
  addEventListener('keydown', (e) => {
    if (!state.book || dialogOpen() || view.drawing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest && e.target.closest('input')) return;
    if (e.key === 'ArrowLeft') goTo(slotAt() - 1);
    else if (e.key === 'ArrowRight') goTo(Math.min(view.cur + 1, state.book.pages.length - 1));
    else return;
    e.preventDefault();
  });
}
