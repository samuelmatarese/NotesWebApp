/* Rückgängig / Wiederholen (Operations-Stack, gilt pro geöffnetem Heft)
 *
 * Operationen:
 *   { k:'add',   p, st }           Strich hinzugefügt
 *   { k:'er',    p, list:[[i,s]] } Striche radiert (mit ursprünglichem Index)
 *   { k:'tpl',   p, from, to }     Papier geändert
 *   { k:'addpg', i, pg }           Seite eingefügt
 *   { k:'delpg', i, pg }           Seite gelöscht
 */
import { UNDO_MAX } from '../config.js';
import { $ } from '../util.js';
import { state, dirty } from '../store.js';
import { dialogOpen } from '../ui.js';
import { view } from './view.js';
import { refresh } from './render.js';
import { showPage } from './pages.js';
import { renderTpl } from './toolbar.js';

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
  dirty();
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
