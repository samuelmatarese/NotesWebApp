/* Datenmodell: Hefte anlegen, Sicherungen lesen und schreiben
 *
 * Heft: { id, title, color, tpl, updated,
 *         pages: [ { id, tpl, strokes: [ { t:'pen'|'hl', c, w, pts:[x,y,druck,…] } ] } ] }
 *
 * Wichtig: Ändert sich das Modell, müssen alte Hefte und Sicherungen weiter laden.
 */
import { COVERS, HEX, TPL } from './config.js';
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

/** Sicherungsformat (.json) */
export const toBackup = (book) => JSON.stringify({ app: 'hefte', v: 1, book });

const num = (x) => typeof x === 'number' && isFinite(x);

const validStroke = (s) =>
  s &&
  (s.t === 'pen' || s.t === 'hl') &&
  HEX.test(s.c) &&
  num(s.w) &&
  Array.isArray(s.pts) &&
  s.pts.length >= 3 &&
  s.pts.length % 3 === 0 &&
  s.pts.every(num);

/**
 * Liest eine Sicherung, prüft und bereinigt alles und vergibt neue IDs.
 * Wirft einen Fehler, wenn die Datei kein Heft enthält.
 */
export function fromBackup(text) {
  const j = JSON.parse(text);
  const src = j.book || j;
  if (!Array.isArray(src.pages)) throw new Error('Keine Heft-Sicherung');
  const b = {
    id: uid(),
    title: String(src.title || 'Importiertes Heft').slice(0, 80),
    color: HEX.test(src.color) ? src.color : COVERS[0],
    tpl: TPL[src.tpl] ? src.tpl : 'lined',
    updated: Date.now(),
    pages: src.pages.map((p) => ({
      id: uid(),
      tpl: TPL[p && p.tpl] ? p.tpl : 'blank',
      strokes: (Array.isArray(p && p.strokes) ? p.strokes : [])
        .filter(validStroke)
        .map((s) => ({ t: s.t, c: s.c, w: s.w, pts: s.pts })),
    })),
  };
  if (!b.pages.length) b.pages.push(makePage(b.tpl));
  return b;
}
