/* Speicher (IndexedDB «hefte») und App-Zustand
 *
 * Store «books»: die Hefte, aber ohne Bilddaten (bei Bildern nur id und Lage).
 * Store «imgs»:  { id, src } – jedes Bild wird nur einmal geschrieben. So bleibt das Speichern nach
 *                jedem Strich schnell, auch wenn ein Heft viele Bilder hat.
 * Im Speicher (state.books) tragen die Bilder ihr `src` wieder, Export und Sicherung brauchen nichts zu laden.
 */
import { SAVE_DELAY } from './config.js';
import { toast } from './ui.js';

/** Gemeinsamer Zustand: alle Hefte und das gerade geöffnete Heft */
export const state = { books: [], book: null, noDB: false };

let dbp = null;
let saveT = 0;

/** IDs der Bilder, die schon im Store «imgs» liegen */
const savedImgs = new Set();

function idb() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      try {
        // Version 2: Store «imgs» dazu (Version 1 hatte nur «books»)
        const r = indexedDB.open('hefte', 2);
        r.onupgradeneeded = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains('books')) d.createObjectStore('books', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('imgs')) d.createObjectStore('imgs', { keyPath: 'id' });
        };
        r.onblocked = () => toast('Hefte ist noch in einem anderen Fenster offen – bitte dort schliessen');
        r.onsuccess = () => {
          // eine spätere Version darf die Datenbank umbauen: dann hier loslassen
          r.result.onversionchange = () => r.result.close();
          res(r.result);
        };
        r.onerror = () => rej(r.error);
      } catch (e) {
        rej(e);
      }
    });
  return dbp;
}

/** Transaktion über `stores`; `fn(t)` stellt die Anfragen und liefert optional, was nach dem Abschluss gilt */
function tx(stores, mode, fn) {
  return idb().then(
    (d) =>
      new Promise((res, rej) => {
        const t = d.transaction(stores, mode);
        const done = fn(t);
        t.oncomplete = () => res(typeof done === 'function' ? done() : undefined);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error);
      }),
  );
}

/** Alle Hefte, Bilder wieder mit ihren Daten. Räumt Bilder auf, die zu keinem Heft mehr gehören. */
export function dbAll() {
  let books = [];
  let imgs = [];
  return tx(['books', 'imgs'], 'readonly', (t) => {
    t.objectStore('books').getAll().onsuccess = (e) => (books = e.target.result);
    t.objectStore('imgs').getAll().onsuccess = (e) => (imgs = e.target.result);
  }).then(() => {
    const src = new Map(imgs.map((m) => [m.id, m.src]));
    const used = new Set();
    for (const b of books)
      for (const p of b.pages || []) {
        if (!Array.isArray(p.imgs)) continue;
        p.imgs = p.imgs.filter((m) => {
          if (!m.src && src.has(m.id)) {
            m.src = src.get(m.id);
            savedImgs.add(m.id);
          }
          used.add(m.id);
          return typeof m.src === 'string'; // Bilddaten verloren: Bild weglassen statt Fehler
        });
      }
    const orphans = imgs.filter((m) => !used.has(m.id)).map((m) => m.id);
    if (orphans.length) tx(['imgs'], 'readwrite', (t) => orphans.forEach((id) => t.objectStore('imgs').delete(id))).catch(() => {});
    return books;
  });
}

/** Heft ohne Bilddaten (die liegen im Store «imgs») */
const strip = (b) => ({
  ...b,
  pages: b.pages.map((p) => (p.imgs && p.imgs.length ? { ...p, imgs: p.imgs.map(({ src, ...m }) => m) } : p)),
});

export const dbPut = (b) =>
  state.noDB
    ? Promise.resolve()
    : tx(['books', 'imgs'], 'readwrite', (t) => {
        // neue Bilder einmal schreiben, das Heft selbst ohne Bilddaten
        const fresh = [];
        for (const p of b.pages)
          for (const m of p.imgs || [])
            if (!savedImgs.has(m.id)) {
              t.objectStore('imgs').put({ id: m.id, src: m.src });
              fresh.push(m.id);
            }
        t.objectStore('books').put(strip(b));
        return () => fresh.forEach((id) => savedImgs.add(id));
      }).catch(() => toast('Speichern fehlgeschlagen'));

/** Löscht ein Heft; seine Bilder räumt `dbAll()` beim nächsten Start auf */
export const dbDel = (id) =>
  state.noDB ? Promise.resolve() : tx(['books'], 'readwrite', (t) => void t.objectStore('books').delete(id)).catch(() => {});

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
