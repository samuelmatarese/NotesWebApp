/* Speicher (IndexedDB «hefte», Version 3) und App-Zustand
 *
 * Store «books»: nur die Angaben zum Heft: { id, title, color, tpl, updated, pageIds, has }
 *                pageIds = Reihenfolge der Seiten, has = Heft enthält Striche oder Bilder
 *                (für die Bibliothek, ohne die Seiten zu laden).
 * Store «pages»: eine Zeile pro Seite: { id, book, tpl, strokes, imgs } (Index «book»).
 *                Bilder darin ohne Bilddaten, nur id und Lage.
 * Store «imgs»:  { id, book, src } (Index «book»), jedes Bild wird nur einmal geschrieben.
 *
 * Im Speicher hat ein Heft `pages` nur, solange es offen ist (oder gerade gesichert/importiert
 * wird): `loadPages()` lädt sie, `release()` gibt sie frei. Gespeichert werden nur die Angaben und
 * die geänderten Seiten (`dirty(p)`), so bleibt das Speichern auch in dicken Heften schnell.
 * Im Speicher tragen die Bilder ihr `src`, Export und Sicherung brauchen nichts nachzuladen.
 */
import { SAVE_DELAY } from './config.js';
import { toast } from './ui.js';
import { makePage, toPts } from './model.js';

/** Gemeinsamer Zustand: alle Hefte und das gerade geöffnete Heft */
export const state = { books: [], book: null, noDB: false };

const DB_VERSION = 3;
let dbp = null;
let saveT = 0;

/** IDs der Bilder, die schon im Store «imgs» liegen */
const savedImgs = new Set();
/** Heft-ID → IDs der Seiten, die so in «pages» liegen (für Neu/Gelöscht beim Speichern) */
const savedPages = new Map();
/** Seiten, die seit dem letzten Speichern geändert wurden; `all` = alle Seiten des offenen Hefts */
const dirtyPages = new Set();
let allDirty = false;

/* ---------- Datenbank öffnen, ältere Versionen umbauen ---------- */

function idb() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('hefte', DB_VERSION);
        r.onupgradeneeded = (e) => upgrade(r.result, r.transaction, e.oldVersion);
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

const hasContent = (pages) => pages.some((p) => (p.strokes && p.strokes.length) || (p.imgs && p.imgs.length));

/**
 * Version 1: nur «books» (ganze Hefte). Version 2: dazu «imgs» { id, src }, Hefte ohne Bilddaten.
 * Version 3: Seiten in «pages», Bilder mit ihrem Heft. Läuft in der Upgrade-Transaktion: schlägt
 * etwas fehl, bleibt die Datenbank auf der alten Version.
 */
function upgrade(d, t, old) {
  const books = d.objectStoreNames.contains('books') ? t.objectStore('books') : d.createObjectStore('books', { keyPath: 'id' });
  const imgs = d.objectStoreNames.contains('imgs') ? t.objectStore('imgs') : d.createObjectStore('imgs', { keyPath: 'id' });
  if (!imgs.indexNames.contains('book')) imgs.createIndex('book', 'book');
  const pages = d.createObjectStore('pages', { keyPath: 'id' });
  pages.createIndex('book', 'book');
  if (old < 1) return;

  // ganze Hefte zerlegen: Seiten in «pages», Bilder ihrem Heft zuordnen
  const imgBook = new Map();
  const inline = []; // Bilder, die noch Daten im Heft hatten
  books.openCursor().onsuccess = (e) => {
    const cur = e.target.result;
    if (!cur) return fixImgs();
    const b = cur.value;
    if (Array.isArray(b.pages)) {
      for (const p of b.pages) {
        const imgs2 = (p.imgs || []).map((m) => {
          imgBook.set(m.id, b.id);
          if (m.src) inline.push({ id: m.id, book: b.id, src: m.src });
          const { src, ...rest } = m;
          return rest;
        });
        pages.put({ ...p, imgs: imgs2, book: b.id });
      }
      const { pages: ps, ...meta } = b;
      cur.update({ ...meta, pageIds: ps.map((p) => p.id), has: hasContent(ps) });
    }
    cur.continue();
  };
  function fixImgs() {
    for (const m of inline) imgs.put(m);
    imgs.openCursor().onsuccess = (e) => {
      const cur = e.target.result;
      if (!cur) return;
      const book = imgBook.get(cur.value.id);
      if (!book) cur.delete(); // gehört zu keinem Heft mehr
      else if (cur.value.book !== book) cur.update({ ...cur.value, book });
      cur.continue();
    };
  }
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

const req = (r) => new Promise((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))));

/* ---------- Lesen ---------- */

/** Alle Hefte, nur die Angaben (ohne Seiten) */
export async function dbAll() {
  const books = await tx(['books'], 'readonly', (t) => {
    const r = t.objectStore('books').getAll();
    return () => r.result;
  });
  for (const b of books) {
    if (!Array.isArray(b.pageIds)) b.pageIds = [];
    savedPages.set(b.id, new Set(b.pageIds));
  }
  return books;
}

/** Seitenzahl, auch wenn die Seiten nicht geladen sind */
export const pageCount = (b) => (b.pages ? b.pages.length : b.pageIds.length);

/** Hat das Heft Inhalt (Striche oder Bilder)? */
export const hasPages = (b) => (b.pages ? hasContent(b.pages) : !!b.has);

/**
 * Lädt die Seiten eines Hefts (mit Bilddaten) nach `b.pages`. Räumt dabei Bilder des Hefts auf,
 * die auf keiner Seite mehr stehen (gelöscht, Rückgängig nicht mehr möglich).
 */
export async function loadPages(b) {
  if (b.pages || state.noDB) return b;
  let rows = [];
  let imgs = [];
  await tx(['pages', 'imgs'], 'readonly', (t) => {
    req(t.objectStore('pages').index('book').getAll(b.id)).then((x) => (rows = x));
    req(t.objectStore('imgs').index('book').getAll(b.id)).then((x) => (imgs = x));
  });
  if (b.pages) return b; // inzwischen von anderswo geladen
  const byId = new Map(rows.map(({ book, ...p }) => [p.id, p]));
  const src = new Map(imgs.map((m) => [m.id, m.src]));
  const used = new Set();
  // in der gespeicherten Reihenfolge; Seiten ohne Eintrag in pageIds hinten anhängen statt verlieren
  const order = [...b.pageIds.filter((id) => byId.has(id)), ...[...byId.keys()].filter((id) => !b.pageIds.includes(id))];
  const pages = order.map((id) => {
    const p = byId.get(id);
    if (!Array.isArray(p.strokes)) p.strokes = [];
    // ältere Seiten: Punkte als Array → kompakt (gespeichert wird so beim nächsten Ändern der Seite)
    for (const s of p.strokes) s.pts = toPts(s.pts);
    if (Array.isArray(p.imgs))
      p.imgs = p.imgs.filter((m) => {
        used.add(m.id);
        if (!m.src && src.has(m.id)) m.src = src.get(m.id);
        if (m.src) savedImgs.add(m.id);
        return typeof m.src === 'string'; // Bilddaten verloren: Bild weglassen statt Fehler
      });
    return p;
  });
  savedPages.set(b.id, new Set(order));
  if (!pages.length) {
    const p = makePage(b.tpl);
    pages.push(p);
    dirtyPages.add(p);
  }
  b.pages = pages;
  const orphans = imgs.filter((m) => !used.has(m.id)).map((m) => m.id);
  if (orphans.length) tx(['imgs'], 'readwrite', (t) => orphans.forEach((id) => t.objectStore('imgs').delete(id))).catch(() => {});
  return b;
}

/** Gibt die Seiten eines Hefts frei, das nicht offen ist (sie liegen gespeichert in der Datenbank) */
export function release(b) {
  if (state.noDB || b === state.book || !b.pages) return;
  for (const p of b.pages) dirtyPages.delete(p);
  delete b.pages;
}

/* ---------- Schreiben ---------- */

/** Seite ohne Bilddaten, mit ihrem Heft */
const pageRow = (bookId, p) => ({
  ...p,
  book: bookId,
  imgs: (p.imgs || []).map(({ src, ...m }) => m),
});

/**
 * Speichert die Angaben des Hefts und, wenn seine Seiten geladen sind, neue und geänderte Seiten
 * und neue Bilder; gelöschte Seiten werden entfernt. Was geschrieben wird, steht schon beim Aufruf
 * fest. `savedPages` gilt sofort (nicht erst nach dem Abschluss), damit ein zweites Speichern, das
 * vor dem Abschluss beginnt, richtig rechnet. Liefert true, wenn alles gespeichert ist.
 */
export function dbPut(b) {
  if (state.noDB) return Promise.resolve(true);
  const meta = { id: b.id, title: b.title, color: b.color, tpl: b.tpl, updated: b.updated };
  let rows = [];
  let removed = [];
  let newImgs = [];
  let written = [];
  let prev = null;
  if (b.pages) {
    prev = savedPages.get(b.id) || new Set();
    const ids = b.pages.map((p) => p.id);
    const now = new Set(ids);
    const all = allDirty && b === state.book;
    written = b.pages.filter((p) => all || dirtyPages.has(p) || !prev.has(p.id));
    rows = written.map((p) => pageRow(b.id, p));
    removed = [...prev].filter((id) => !now.has(id));
    for (const p of written)
      for (const m of p.imgs || []) if (!savedImgs.has(m.id)) newImgs.push({ id: m.id, book: b.id, src: m.src });
    b.pageIds = ids;
    b.has = hasContent(b.pages);
    for (const p of written) dirtyPages.delete(p);
    if (b === state.book) allDirty = false;
    savedPages.set(b.id, now);
  }
  meta.pageIds = b.pageIds || [];
  meta.has = !!b.has;
  return tx(['books', 'pages', 'imgs'], 'readwrite', (t) => {
    for (const m of newImgs) t.objectStore('imgs').put(m);
    for (const r of rows) t.objectStore('pages').put(r);
    for (const id of removed) t.objectStore('pages').delete(id);
    t.objectStore('books').put(meta);
    return () => {
      for (const m of newImgs) savedImgs.add(m.id);
      return true;
    };
  }).catch(() => {
    // beim nächsten Speichern nochmals versuchen: geschriebene Seiten wieder als geändert,
    // und Seiten, die hätten gelöscht werden sollen, gelten weiter als gespeichert (→ erneut löschen)
    if (prev) {
      const cur = savedPages.get(b.id);
      if (cur) for (const id of prev) cur.add(id);
      for (const p of written) if (b.pages && b.pages.includes(p)) dirtyPages.add(p);
    }
    toast('Speichern fehlgeschlagen');
    return false;
  });
}

/** Löscht ein Heft mit seinen Seiten und Bildern */
export function dbDel(id) {
  savedPages.delete(id);
  if (state.noDB) return Promise.resolve();
  return tx(['books', 'pages', 'imgs'], 'readwrite', (t) => {
    t.objectStore('books').delete(id);
    for (const s of ['pages', 'imgs'])
      t.objectStore(s).index('book').openKeyCursor(IDBKeyRange.only(id)).onsuccess = (e) => {
        const cur = e.target.result;
        if (!cur) return;
        t.objectStore(s).delete(cur.primaryKey);
        cur.continue();
      };
  }).catch(() => {});
}

/**
 * Markiert das offene Heft als geändert und speichert verzögert.
 * @param p die geänderte Seite; `null` = nur Angaben des Hefts (Titel, Papier, Reihenfolge);
 *          ohne Angabe = alle Seiten (sicher, aber langsamer)
 */
export function dirty(p) {
  if (!state.book) return;
  if (p) dirtyPages.add(p);
  else if (p === undefined) allDirty = true;
  state.book.updated = Date.now();
  clearTimeout(saveT);
  saveT = setTimeout(flush, SAVE_DELAY);
}

/** Speichert sofort. Liefert true, wenn alles gespeichert ist. */
export function flush() {
  clearTimeout(saveT);
  saveT = 0;
  return state.book ? dbPut(state.book) : Promise.resolve(true);
}

/** Anfrage um dauerhafte Speicherung (aus initStore); renderStorage() wartet darauf, bevor es persisted() abfragt */
export let persisting = Promise.resolve();

export function initStore() {
  try {
    if (navigator.storage && navigator.storage.persist) persisting = navigator.storage.persist().catch(() => {});
  } catch {}
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
}
