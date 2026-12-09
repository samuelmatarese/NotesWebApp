/* Speicher (IndexedDB «hefte», Store «books») und App-Zustand */
import { SAVE_DELAY } from './config.js';
import { toast } from './ui.js';

/** Gemeinsamer Zustand: alle Hefte und das gerade geöffnete Heft */
export const state = { books: [], book: null, noDB: false };

let dbp = null;
let saveT = 0;

function idb() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('hefte', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      } catch (e) {
        rej(e);
      }
    });
  return dbp;
}

function tx(mode, fn) {
  return idb().then(
    (d) =>
      new Promise((res, rej) => {
        const t = d.transaction('books', mode);
        const q = fn(t.objectStore('books'));
        t.oncomplete = () => res(q && q.result);
        t.onerror = () => rej(t.error);
      }),
  );
}

export const dbAll = () => tx('readonly', (s) => s.getAll());

export const dbPut = (b) =>
  state.noDB ? Promise.resolve() : tx('readwrite', (s) => s.put(b)).catch(() => toast('Speichern fehlgeschlagen'));

export const dbDel = (id) => (state.noDB ? Promise.resolve() : tx('readwrite', (s) => s.delete(id)).catch(() => {}));

/** Markiert das offene Heft als geändert und speichert verzögert. */
export function dirty() {
  if (!state.book) return;
  state.book.updated = Date.now();
  clearTimeout(saveT);
  saveT = setTimeout(flush, SAVE_DELAY);
}

/** Speichert sofort. */
export function flush() {
  clearTimeout(saveT);
  saveT = 0;
  if (state.book) dbPut(state.book);
}

export function initStore() {
  try {
    navigator.storage && navigator.storage.persist && navigator.storage.persist();
  } catch {}
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
}
