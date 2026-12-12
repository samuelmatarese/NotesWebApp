/* Datenmodell: Hefte anlegen, Sicherungen lesen und schreiben
 *
 * Heft: { id, title, color, tpl, updated,
 *         pages: [ { id, tpl, strokes: [ { t:'pen'|'hl', c, w, pts:[x,y,druck,…] } ],
 *                    gap?: Linienabstand (fehlt = früherer Abstand),
 *                    imgs?: [ { id, src:'data:image/jpeg;base64,…', x, y, w, h, bg?: true } ] } ] }
 * `imgs` fehlt bei älteren Seiten (= keine Bilder). `bg: true` = Hintergrund aus einem importierten PDF.
 * `pts` ist im Speicher und in IndexedDB ein Float32Array (4 statt 8 Byte pro Zahl, gemessen etwa ein Drittel des Speichers), in Sicherungen
 * ein normales Zahlen-Array (`toBackup`, gerundet). Ältere Seiten mit Arrays wandelt `loadPages()` um.
 *
 * Wichtig: Ändert sich das Modell, müssen alte Hefte und Sicherungen weiter laden.
 */
import { COVERS, HEX, TPL, GAP_RANGE } from './config.js';
import { uid } from './util.js';

export const makePage = (tpl) => ({ id: uid(), tpl, strokes: [] });

export const makeBook = (title, color, tpl) => ({
  id: uid(),
  title,
  color,
  tpl,
  updated: Date.now(),
  pages: [makePage(tpl)],
});

/** Punkte als kompaktes Float32Array (im Speicher und in IndexedDB) */
export const toPts = (a) => (a instanceof Float32Array ? a : Float32Array.from(a));

/** Punkte für JSON: normales Array; Lage auf 0.01, Druck auf 0.001 gerundet (Float32 hätte sonst lange Nachkommastellen) */
const ptsJson = (a) => Array.from(a, (v, i) => (i % 3 === 2 ? Math.round(v * 1000) / 1000 : Math.round(v * 100) / 100));

/** Heft im Sicherungsformat (mit geladenen Seiten, ohne interne Felder wie pageIds) */
const full = (b) => ({
  id: b.id,
  title: b.title,
  color: b.color,
  tpl: b.tpl,
  updated: b.updated,
  pages: b.pages.map((p) => ({ ...p, strokes: p.strokes.map((s) => ({ ...s, pts: ptsJson(s.pts) })) })),
});

/** Sicherungsformat (.json) */
export const toBackup = (book) => JSON.stringify({ app: 'hefte', v: 1, book: full(book) });

/** Gesamtsicherung aller Hefte (Seiten müssen geladen sein); `at` = Zeitpunkt der Sicherung */
export const toBackupAll = (books) => JSON.stringify({ app: 'hefte', v: 1, at: Date.now(), books: books.map(full) });

const num = (x) => typeof x === 'number' && isFinite(x);

// Punkte: endlich und in einem vernünftigen Bereich (sonst Infinity als Float32 bzw. endloses Abtasten in render.js)
const ptNum = (x) => num(x) && Math.abs(x) <= 1e5;

const validStroke = (s) =>
  s &&
  (s.t === 'pen' || s.t === 'hl') &&
  HEX.test(s.c) &&
  num(s.w) &&
  Array.isArray(s.pts) &&
  s.pts.length >= 3 &&
  s.pts.length % 3 === 0 &&
  s.pts.every(ptNum);

// nur eingebettete JPEG/PNG (keine externen Adressen, damit die App offline und privat bleibt)
const IMG_SRC = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

const validImg = (m) =>
  m && typeof m.src === 'string' && IMG_SRC.test(m.src) && [m.x, m.y, m.w, m.h].every(num) && m.w > 0 && m.h > 0;

/** Prüft und bereinigt ein Heft aus einer Sicherung (neue Seiten-IDs). Liefert null, wenn es keines ist. */
function cleanBook(src, keepId) {
  if (!src || !Array.isArray(src.pages)) return null;
  const okId = keepId && typeof src.id === 'string' && /^[\w-]{1,60}$/.test(src.id);
  const b = {
    id: okId ? src.id : uid(),
    title: String(src.title || 'Importiertes Heft').slice(0, 80),
    color: HEX.test(src.color) ? src.color : COVERS[0],
    tpl: TPL[src.tpl] ? src.tpl : 'lined',
    // unverändert übernehmen (auch bei abweichender Uhr), sonst erkennt ein erneuter Import das Heft nicht
    updated: keepId && num(src.updated) && src.updated > 0 ? src.updated : Date.now(),
    pages: src.pages.map((p) => ({
      id: uid(),
      tpl: TPL[p && p.tpl] ? p.tpl : 'blank',
      ...(num(p && p.gap) && p.gap >= GAP_RANGE[0] && p.gap <= GAP_RANGE[1] ? { gap: p.gap } : {}),
      strokes: (Array.isArray(p && p.strokes) ? p.strokes : [])
        .filter(validStroke)
        .map((s) => ({ t: s.t, c: s.c, w: s.w, pts: toPts(s.pts) })),
      imgs: (Array.isArray(p && p.imgs) ? p.imgs : [])
        .filter(validImg)
        .map((m) => ({ id: uid(), src: m.src, x: m.x, y: m.y, w: m.w, h: m.h, ...(m.bg === true ? { bg: true } : {}) })),
    })),
  };
  if (!b.pages.length) b.pages.push(makePage(b.tpl));
  return b;
}

/**
 * Liest eine Sicherung: ein einzelnes Heft (`book` oder das Heft selbst) oder alle Hefte (`books`).
 * Bei einer Gesamtsicherung behalten die Hefte ihre ID und ihr Änderungsdatum, damit ein erneuter
 * Import sie wiedererkennt. Einzelne Hefte bekommen wie bisher eine neue ID.
 * Wirft einen Fehler, wenn die Datei kein gültiges Heft enthält.
 * @returns {{ all: boolean, at: number, books: object[] }}
 */
export function readBackup(text) {
  const j = JSON.parse(text);
  const all = !!j && Array.isArray(j.books);
  const books = (all ? j.books : [j && j.book ? j.book : j]).map((b) => cleanBook(b, all)).filter(Boolean);
  if (!books.length) throw new Error('Keine Heft-Sicherung');
  // doppelte IDs innerhalb der Datei: nur das erste behalten
  const seen = new Set();
  return {
    all,
    at: all && num(j.at) ? j.at : 0,
    books: books.filter((b) => !seen.has(b.id) && seen.add(b.id)),
  };
}
