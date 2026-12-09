/* Seiten: aktuelle Seite bestimmen, einfügen, löschen */
import { $ } from '../util.js';
import { state, dirty } from '../store.js';
import { dialog, toast } from '../ui.js';
import { makePage } from '../model.js';
import { sc, view } from './view.js';
import { buildPages } from './editor.js';
import { push } from './history.js';
import { renderTpl, closeMenu } from './toolbar.js';

/** Bestimmt die aktuelle Seite (die bei 40 % der Höhe) und aktualisiert die Anzeige. */
export function updCur() {
  const book = state.book;
  if (!book) return;
  const mid = sc.getBoundingClientRect().top + sc.clientHeight * 0.4;
  let best = 0;
  view.pageEls.forEach((d, i) => {
    if (d.getBoundingClientRect().top <= mid) best = i;
  });
  view.cur = Math.min(best, book.pages.length - 1);
  $('#ind').textContent = `${view.cur + 1} / ${book.pages.length}`;
  renderTpl();
}

/** Fügt an Index `i` eine leere Seite mit dem Papier der aktuellen Seite ein. */
export function addPage(i) {
  const book = state.book;
  const pg = makePage((book.pages[Math.min(view.cur, book.pages.length - 1)] || {}).tpl || book.tpl);
  book.pages.splice(i, 0, pg);
  push({ k: 'addpg', i, pg });
  buildPages();
  dirty();
  requestAnimationFrame(() => {
    view.pageEls[i].scrollIntoView({ block: 'start', behavior: 'smooth' });
    updCur();
  });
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
  buildPages();
  dirty();
  updCur();
}

export function initPages() {
  let raf = 0;
  sc.addEventListener(
    'scroll',
    () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          updCur();
        });
    },
    { passive: true },
  );
}
