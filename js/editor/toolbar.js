/* Werkzeugleiste und Menü (⋯) */
import { INK, HL, TPL, ZOOMS, SIZES, SMOOTH_NAMES, GAPS, GAP_DEFAULT, gapMm } from '../config.js';
import { $ } from '../util.js';
import { pref, savePref, inkTool } from '../prefs.js';
import { state, dirty } from '../store.js';
import { toast } from '../ui.js';
import { view } from './view.js';
import { refresh } from './render.js';
import { push } from './history.js';
import { layout } from './editor.js';
import { addPage, delPage } from './pages.js';
import { openColor, openSize, showSize } from './picker.js';
import { placeSel, hasSel, deleteSel } from './images.js';
import { placeBox } from './select.js';

/** Schliesst das Menü (⋯) und die Popover für Farbe und Stärke */
export const closeMenu = () => {
  for (const id of ['#menu', '#colPop', '#sizePop']) $(id).hidden = true;
};

export function renderTools() {
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === pref.tool));
  const shp = $('#shapes');
  shp.hidden = pref.tool !== 'shape';
  shp.querySelectorAll('[data-shape]').forEach((b) => b.classList.toggle('on', b.dataset.shape === pref.shape));
  // Bild-Werkzeug: Einfügen und Löschen statt Farben und Stärke
  const img = pref.tool === 'img';
  const selT = pref.tool === 'sel';
  $('#imgs').hidden = !img;
  $('#imgDel').disabled = !hasSel();
  $('#selBar').hidden = !selT;
  $('#sizes').hidden = img || selT;
  placeSel();
  placeBox();
  if (img || selT) {
    $('#cols').hidden = true;
    return;
  }
  const t = inkTool();
  const pal = t === 'hl' ? HL : INK;
  $('#cols').hidden = t === 'er';
  const sw = (c, label, extra = '') =>
    `<button class="sw ${c === pref.colors[t] ? 'on' : ''}" data-c="${c}" ${extra} style="--c:${c}" aria-label="${label}"></button>`;
  $('#cols').innerHTML =
    t === 'er'
      ? ''
      : pal.map((c, i) => sw(c, `Farbe ${i + 1}`)).join('') +
        pref.custom[t].map((c, i) => sw(c, `Eigene Farbe ${i + 1}`, `data-ci="${i}"`)).join('') +
        `<button class="sw add" data-add aria-label="Eigene Farbe hinzufügen"><svg class="i"><use href="#i-plus"/></svg></button>`;
  const w = pref.width[t];
  const preset = SIZES[t].indexOf(w);
  $('#sizes').innerHTML =
    SIZES[t]
      .map(
        (v, i) =>
          `<button class="sz ${i === preset ? 'on' : ''}" data-s="${i}" aria-label="Stärke ${i + 1}"><i style="width:${[6, 10, 15][i]}px;height:${[6, 10, 15][i]}px"></i></button>`,
      )
      .join('') +
    `<button class="sz ${preset < 0 ? 'on' : ''}" data-wid aria-label="Stärke einstellen"><svg class="i"><use href="#i-slide"/></svg></button>`;
}

/** Papier-Auswahl im Menü für die aktuelle Seite */
export function renderTpl() {
  const p = state.book && state.book.pages[view.cur];
  if (!p) return;
  $('#tplSeg').innerHTML = Object.entries(TPL)
    .map(([k, t]) => `<button data-t="${k}" class="${p.tpl === k ? 'on' : ''}">${t}</button>`)
    .join('');
  // Abstand: nur bei Papier mit Linien, Karos oder Punkten; markiert ist die nächste Stufe
  $('#gapRow').hidden = p.tpl === 'blank';
  const g = p.gap || GAP_DEFAULT[p.tpl] || GAPS[2];
  const near = GAPS.reduce((a, b) => (Math.abs(b - g) < Math.abs(a - g) ? b : a));
  $('#gapSeg').innerHTML = GAPS.map(
    (v) => `<button data-g="${v}" class="${v === near ? 'on' : ''}">${gapMm(v)} mm</button>`,
  ).join('');
}

/** Stufen der Glättung im Menü */
function renderSmooth() {
  $('#smoothSeg').innerHTML = SMOOTH_NAMES.map(
    (n, i) => `<button data-s="${i}" class="${pref.smooth === i ? 'on' : ''}">${n}</button>`,
  ).join('');
}

function setZoom(step) {
  pref.zoom = Math.max(0, Math.min(ZOOMS.length - 1, pref.zoom + step));
  savePref();
  layout();
}

export function initToolbar() {
  const onToolClick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const t = inkTool();
    if (b.dataset.add !== undefined) return openColor(b, t, -1);
    if (b.dataset.wid !== undefined) return $('#sizePop').hidden ? openSize(b) : closeMenu();
    // eine eigene Farbe, die schon gewählt ist, nochmals antippen: ändern oder löschen
    if (b.dataset.ci !== undefined && b.classList.contains('on')) return openColor(b, t, +b.dataset.ci);
    if (b.dataset.tool) {
      if (b.dataset.tool !== pref.tool) closeMenu();
      pref.tool = b.dataset.tool;
    } else if (b.dataset.c) pref.colors[t] = b.dataset.c;
    else if (b.dataset.s) pref.width[t] = SIZES[t][+b.dataset.s];
    else return;
    $('#colPop').hidden = true;
    savePref();
    renderTools();
    showSize();
  };
  // Zeile 1 (Werkzeuge) und Zeile 2 (Farben, Stärke)
  for (const el of document.querySelectorAll('.tools')) el.addEventListener('click', onToolClick);

  $('#imgAdd').onclick = () => {
    closeMenu();
    $('#imgIn').click();
  };
  $('#imgDel').onclick = deleteSel;

  $('#shapes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-shape]');
    if (!b) return;
    pref.shape = b.dataset.shape;
    closeMenu();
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
    dirty(p);
  };

  $('#gapSeg').onclick = (e) => {
    const b = e.target.closest('button[data-g]');
    // die markierte Stufe nochmals antippen ändert nichts (bei älteren Seiten ist sie nur die nächste)
    if (!b || b.classList.contains('on')) return;
    const p = state.book.pages[view.cur];
    const to = +b.dataset.g;
    if (p.gap === to) return;
    const op = { k: 'gap', p, from: p.gap, to };
    p.gap = to;
    push(op);
    refresh(p);
    renderTpl();
    dirty(p);
  };

  $('#moreBtn').onclick = (e) => {
    e.stopPropagation();
    const m = $('#menu');
    m.hidden = !m.hidden;
    if (!m.hidden) {
      renderTpl();
      $('#finger').checked = pref.finger;
      $('#snap').checked = pref.snap;
      renderSmooth();
    }
  };
  document.addEventListener('pointerdown', (e) => {
    const m = $('#menu');
    if (!m.hidden && !m.contains(e.target) && !e.target.closest('#moreBtn')) m.hidden = true;
    // Farbrad und Stärke: schliessen bei Tipp ausserhalb (Werkzeugleiste ausgenommen, die steuert selbst)
    for (const p of [$('#colPop'), $('#sizePop')])
      if (!p.hidden && !p.contains(e.target) && !e.target.closest('.tools')) p.hidden = true;
  });

  $('#finger').onchange = (e) => {
    pref.finger = e.target.checked;
    savePref();
    toast(
      pref.finger
        ? 'Finger zeichnet jetzt – blättern mit ‹ › unten'
        : 'Finger blättert, nur der Stift zeichnet',
    );
  };
  $('#smoothSeg').onclick = (e) => {
    const b = e.target.closest('button[data-s]');
    if (!b) return;
    pref.smooth = +b.dataset.s;
    savePref();
    renderSmooth();
  };
  $('#snap').onchange = (e) => {
    pref.snap = e.target.checked;
    savePref();
  };
  $('#zIn').onclick = () => setZoom(1);
  $('#zOut').onclick = () => setZoom(-1);
  $('#mAdd').onclick = () => {
    closeMenu();
    addPage(view.cur + 1);
  };
  $('#mDel').onclick = delPage;
}
