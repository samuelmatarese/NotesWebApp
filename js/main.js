/* Einstiegspunkt: Module verdrahten und Bibliothek laden */
import { state, dbAll, dbPut, initStore } from './store.js';
import { makeBook } from './model.js';
import { renderLib, initLibrary } from './library.js';
import { initEditor } from './editor/editor.js';
import { initHistory } from './editor/history.js';
import { initPages } from './editor/pages.js';
import { initToolbar } from './editor/toolbar.js';
import { initInput } from './editor/input.js';
import { initSwipe } from './editor/swipe.js';
import { initExport } from './editor/export.js';
import { toast } from './ui.js';

initStore();
initLibrary();
initEditor();
initHistory();
initPages();
initToolbar();
initInput();
initSwipe();
initExport();

/** Service Worker für die Offline-Nutzung (sw.js) */
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  // War die Seite schon von einem Service Worker gesteuert, ist ein Wechsel ein Update
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Update geladen – aktiv beim nächsten Öffnen');
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

async function start() {
  try {
    state.books = await dbAll();
  } catch {
    state.noDB = true;
    state.books = [];
  }
  if (!state.books.length) {
    const b = makeBook('Mein erstes Heft', '#2f5bea', 'lined');
    state.books.push(b);
    dbPut(b);
  }
  renderLib();
}

start();
registerSW();
