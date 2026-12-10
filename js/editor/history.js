/* Rückgängig / Wiederholen (Operations-Stack, gilt pro geöffnetem Heft)
 *
 * Operationen:
 *   { k:'add',   p, st }           Strich hinzugefügt
 *   { k:'er',    p, list:[[i,s]] } Striche radiert (mit ursprünglichem Index)
 *   { k:'tpl',   p, from, to }     Papier geändert
 *   { k:'gap',   p, from, to }     Linienabstand geändert (from fehlt bei älteren Seiten)
 *   { k:'mv',    p, strokes, imgs, dx, dy }  Auswahl verschoben
 *   { k:'addsel', p, strokes, imgs }  Kopie eingefügt
 *   { k:'delsel', p, strokes:[[i,s]], imgs:[[i,im]] }  Auswahl gelöscht (mit ursprünglichem Index)
 *   { k:'addpg', i, pg }           Seite eingefügt
 *   { k:'delpg', i, pg }           Seite gelöscht
 *   { k:'addimg', p, im }          Bild eingefügt
 *   { k:'delimg', p, i, im }       Bild gelöscht (mit ursprünglichem Index)
 *   { k:'imgmv', p, im, from, to } Bild verschoben oder Grösse geändert ({x,y,w,h})
 */
import { UNDO_MAX } from '../config.js';
import { $ } from '../util.js';
import { state, dirty } from '../store.js';
import { dialogOpen } from '../ui.js';
import { view } from './view.js';
import { refresh } from './render.js';
import { showPage } from './pages.js';
import { renderTpl } from './toolbar.js';
import { imgsChanged } from './images.js';
import { moveItems, selChanged } from './select.js';

let undo = [];
let redo = [];

export function resetHistory() {
  undo = [];
  redo = [];
  updUndo();
}

export function push(op) {
  undo.push(op);
  if (undo.length > UNDO_MAX) undo.shift();
  redo = [];
  updUndo();
}

function updUndo() {
  $('#undoBtn').disabled = !undo.length;
  $('#redoBtn').disabled = !redo.length;
}

function apply(op, back) {
  const P = state.book.pages;
  if (op.k === 'add') {
    if (back) {
      const i = op.p.strokes.indexOf(op.st);
      if (i >= 0) op.p.strokes.splice(i, 1);
    } else op.p.strokes.push(op.st);
    refresh(op.p);
  } else if (op.k === 'er') {
    if (back) for (let j = op.list.length - 1; j >= 0; j--) op.p.strokes.splice(op.list[j][0], 0, op.list[j][1]);
    else
      for (const [, s] of op.list) {
        const i = op.p.strokes.indexOf(s);
        if (i >= 0) op.p.strokes.splice(i, 1);
      }
    refresh(op.p);
  } else if (op.k === 'addimg' || op.k === 'delimg') {
    const imgs = op.p.imgs || (op.p.imgs = []);
    const ins = (op.k === 'addimg') !== back;
    const i = imgs.indexOf(op.im);
    if (ins && i < 0) imgs.splice(op.k === 'delimg' ? Math.min(op.i, imgs.length) : imgs.length, 0, op.im);
    else if (!ins && i >= 0) imgs.splice(i, 1);
    refresh(op.p);
    imgsChanged();
  } else if (op.k === 'imgmv') {
    Object.assign(op.im, back ? op.from : op.to);
    refresh(op.p);
    imgsChanged();
  } else if (op.k === 'mv') {
    moveItems(op.strokes, op.imgs, back ? -op.dx : op.dx, back ? -op.dy : op.dy);
    refresh(op.p);
  } else if (op.k === 'addsel') {
    const imgs = op.p.imgs || (op.p.imgs = []);
    if (back) {
      // an Ort und Stelle entfernen (andere Stellen halten die Listen der Seite)
      for (const s of op.strokes) op.p.strokes.includes(s) && op.p.strokes.splice(op.p.strokes.indexOf(s), 1);
      for (const m of op.imgs) imgs.includes(m) && imgs.splice(imgs.indexOf(m), 1);
    } else {
      op.p.strokes.push(...op.strokes);
      imgs.push(...op.imgs);
    }
    refresh(op.p);
    imgsChanged();
  } else if (op.k === 'delsel') {
    const imgs = op.p.imgs || (op.p.imgs = []);
    if (back) {
      for (const [i, s] of op.strokes) op.p.strokes.splice(Math.min(i, op.p.strokes.length), 0, s);
      for (const [i, m] of op.imgs) imgs.splice(Math.min(i, imgs.length), 0, m);
    } else {
      for (const [, s] of op.strokes) op.p.strokes.includes(s) && op.p.strokes.splice(op.p.strokes.indexOf(s), 1);
      for (const [, m] of op.imgs) imgs.includes(m) && imgs.splice(imgs.indexOf(m), 1);
    }
    refresh(op.p);
    imgsChanged();
  } else if (op.k === 'gap') {
    if (back ? op.from : op.to) op.p.gap = back ? op.from : op.to;
    else delete op.p.gap;
    refresh(op.p);
    renderTpl();
  } else if (op.k === 'tpl') {
    op.p.tpl = back ? op.from : op.to;
    refresh(op.p);
    renderTpl();
  } else if (op.k === 'addpg' || op.k === 'delpg') {
    const ins = (op.k === 'addpg') !== back;
    if (ins) P.splice(op.i, 0, op.pg);
    else P.splice(op.i, 1);
    showPage(op.i); // die betroffene Seite zeigen (bzw. die, die jetzt an ihrer Stelle steht)
  }
  // Seiten einfügen/löschen ändert nur die Reihenfolge (neue Seiten speichert dbPut ohnehin)
  dirty(op.p || null);
  selChanged();
}

function doUndo() {
  if (view.drawing || !undo.length) return;
  const op = undo.pop();
  apply(op, true);
  redo.push(op);
  updUndo();
}

function doRedo() {
  if (view.drawing || !redo.length) return;
  const op = redo.pop();
  apply(op, false);
  undo.push(op);
  updUndo();
}

export function initHistory() {
  $('#undoBtn').onclick = doUndo;
  $('#redoBtn').onclick = doRedo;
  addEventListener('keydown', (e) => {
    if (!state.book || dialogOpen()) return;
    if (e.target.closest && e.target.closest('input')) return; // dort gilt Rückgängig für den Text
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? doRedo() : doUndo();
    }
  });
}
