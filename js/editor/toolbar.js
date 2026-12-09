/* Werkzeugleiste und Menü (⋯) */
import { INK, HL, TPL, ZOOMS } from '../config.js';
import { $ } from '../util.js';
import { pref, savePref } from '../prefs.js';
import { state, dirty } from '../store.js';
import { toast } from '../ui.js';
import { view } from './view.js';
import { refresh } from './render.js';
import { push } from './history.js';
import { layout } from './editor.js';
import { addPage, delPage } from './pages.js';

export const closeMenu = () => ($('#menu').hidden = true);

export function renderTools() {
  const t = pref.tool;
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  const pal = t === 'hl' ? HL : INK;
  $('#cols').style.display = t === 'er' ? 'none' : '';
  $('#cols').innerHTML =
    t === 'er'
      ? ''
      : pal
          .map(
            (c, i) =>
              `<button class="sw ${c === pref.colors[t] ? 'on' : ''}" data-c="${c}" style="--c:${c}" aria-label="Farbe ${i + 1}"></button>`,
          )
          .join('');
  $('#sizes').innerHTML = [0, 1, 2]
    .map(
      (i) =>
        `<button class="sz ${i === pref.size[t] ? 'on' : ''}" data-s="${i}" aria-label="Stärke ${i + 1}"><i style="width:${[6, 10, 15][i]}px;height:${[6, 10, 15][i]}px"></i></button>`,
    )
    .join('');
}

/** Papier-Auswahl im Menü für die aktuelle Seite */
export function renderTpl() {
  const p = state.book && state.book.pages[view.cur];
  if (!p) return;
  $('#tplSeg').innerHTML = Object.entries(TPL)
    .map(([k, t]) => `<button data-t="${k}" class="${p.tpl === k ? 'on' : ''}">${t}</button>`)
    .join('');
}

function setZoom(step) {
  pref.zoom = Math.max(0, Math.min(ZOOMS.length - 1, pref.zoom + step));
  savePref();
  layout();
}

export function initToolbar() {
  document.querySelector('.tools').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) pref.tool = b.dataset.tool;
    else if (b.dataset.c) pref.colors[pref.tool] = b.dataset.c;
    else if (b.dataset.s) pref.size[pref.tool] = +b.dataset.s;
    else return;
    savePref();
    renderTools();
  });

  $('#tplSeg').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const book = state.book;
    const p = book.pages[view.cur];
    if (p.tpl === b.dataset.t) return;
    const op = { k: 'tpl', p, from: p.tpl, to: b.dataset.t };
    p.tpl = op.to;
    book.tpl = op.to;
    push(op);
    refresh(p);
    renderTpl();
    dirty();
  };

  $('#moreBtn').onclick = (e) => {
    e.stopPropagation();
    const m = $('#menu');
    m.hidden = !m.hidden;
    if (!m.hidden) {
      renderTpl();
      $('#finger').checked = pref.finger;
    }
  };
  document.addEventListener('pointerdown', (e) => {
    const m = $('#menu');
    if (!m.hidden && !m.contains(e.target) && !e.target.closest('#moreBtn')) m.hidden = true;
  });

  $('#finger').onchange = (e) => {
    pref.finger = e.target.checked;
    savePref();
    toast(
      pref.finger
        ? 'Finger zeichnet jetzt – zum Blättern zwischen den Seiten wischen'
        : 'Finger blättert, nur der Stift zeichnet',
    );
  };
  $('#zIn').onclick = () => setZoom(1);
  $('#zOut').onclick = () => setZoom(-1);
  $('#mAdd').onclick = () => {
    closeMenu();
    addPage(view.cur + 1);
  };
  $('#mDel').onclick = delPage;
}
