/* Bilder: einfügen (Fotos, Kamera, Dateien, Einsetzen, Hineinziehen), auswählen, verschieben,
 * Grösse ändern, löschen. Alles im Werkzeug «Bild» (pref.tool === 'img').
 *
 * Ein Bild ist { id, src: data-URL (JPEG), x, y, w, h } in Seitenkoordinaten und liegt in `page.imgs`
 * unter Marker und Tinte. Beim Einfügen wird es zu JPEG und höchstens A4 bei IMG_DPI, damit Hefte klein bleiben.
 *
 * Ausgewählt ist höchstens ein Bild (`sel`). Sein Rahmen (.isel) ist ein DOM-Element in der Seite,
 * positioniert in Prozent, damit er Zoom und Layout ohne Zutun folgt. Beim Verschieben fehlt das
 * Bild in der Seiten-Canvas, stattdessen zeigt der Rahmen es als <img> (kein Neuzeichnen pro Bewegung).
 */
import { PW, PH, IMG_DPI, IMG_QUALITY, IMG_FIT, IMG_MIN } from '../config.js';
import { $, uid } from '../util.js';
import { pref, savePref } from '../prefs.js';
import { state, dirty } from '../store.js';
import { toast, dialogOpen } from '../ui.js';
import { sc, view } from './view.js';
import { drawPage, refresh, hideImg } from './render.js';
import { push } from './history.js';
import { renderTools, closeMenu } from './toolbar.js';

/** Ausgewähltes Bild und seine Seite */
const sel = { p: null, im: null };

const box = document.createElement('div');
box.className = 'isel';
box.innerHTML = '<img alt="">' + ['nw', 'ne', 'sw', 'se'].map((h) => `<i data-h="${h}"></i>`).join('');
const boxImg = box.firstChild;

const pageEl = (p) => view.pageEls.find((d) => d._p === p);

export const hasSel = () => !!sel.im;

/** Rahmen an die Position des ausgewählten Bildes setzen (oder entfernen) */
export function placeSel() {
  const ok =
    sel.im && pref.tool === 'img' && state.book && state.book.pages.includes(sel.p) && (sel.p.imgs || []).includes(sel.im);
  const d = ok && pageEl(sel.p);
  if (!d) {
    if (sel.im && !ok) sel.p = sel.im = null;
    $('#imgDel').disabled = !sel.im;
    box.remove();
    return;
  }
  const { x, y, w, h } = sel.im;
  Object.assign(box.style, {
    left: (x / PW) * 100 + '%',
    top: (y / PH) * 100 + '%',
    width: (w / PW) * 100 + '%',
    height: (h / PH) * 100 + '%',
  });
  if (box.parentNode !== d) d.appendChild(box);
}

function select(p, im) {
  if (sel.im === im) return;
  sel.p = p;
  sel.im = im;
  placeSel();
  renderTools();
}

export function deselect() {
  if (!sel.im) return;
  sel.p = sel.im = null;
  placeSel();
  renderTools();
}

/** Beim Schliessen des Hefts */
export function clearSel() {
  sel.p = sel.im = null;
  box.remove();
}

const toPage = (cx, cy, d) => {
  const r = d.getBoundingClientRect();
  return { x: ((cx - r.left) * PW) / r.width, y: ((cy - r.top) * PH) / r.height };
};

/** Oberstes Bild der Seite `p` am Punkt (Seitenkoordinaten) */
function imgAt(p, x, y) {
  const a = p.imgs || [];
  for (let i = a.length - 1; i >= 0; i--) {
    const m = a[i];
    if (m.bg) continue; // Hintergrund aus einem PDF: fest
    if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) return m;
  }
  return null;
}

/**
 * Nimmt das Bild-Werkzeug eine Berührung an dieser Stelle an (Bild oder Rahmen)?
 * Dann darf der Finger weder scrollen noch blättern.
 */
export function grabs(target, cx, cy) {
  if (pref.tool !== 'img' || !target || !target.closest) return false;
  if (target.closest('.isel')) return true;
  const d = target.closest('.pg');
  if (!d) return false;
  const pt = toPage(cx, cy, d);
  return !!imgAt(d._p, pt.x, pt.y);
}

/* ---------- Verschieben und Grösse ändern ---------- */

/** pointerdown im Bild-Werkzeug. Liefert true, wenn ein Bild getroffen wurde. */
export function imgDown(e, d) {
  const pt = toPage(e.clientX, e.clientY, d);
  const h = e.target.closest && e.target.closest('[data-h]');
  const im = h && sel.p === d._p ? sel.im : imgAt(d._p, pt.x, pt.y);
  if (!im) {
    deselect();
    return false;
  }
  e.preventDefault();
  closeMenu();
  try {
    d.setPointerCapture(e.pointerId);
  } catch {}
  select(d._p, im);
  const from = { x: im.x, y: im.y, w: im.w, h: im.h };
  view.drawing = { id: e.pointerId, img: true, d, p: d._p, im, mode: h ? h.dataset.h : 'move', pt, from, moved: false };
  return true;
}

export function imgMove(e) {
  const g = view.drawing;
  const pt = toPage(e.clientX, e.clientY, g.d);
  const dx = pt.x - g.pt.x;
  const dy = pt.y - g.pt.y;
  if (!g.moved) {
    if (Math.hypot(dx, dy) < (3 * PW) / view.W) return; // kleines Zittern beim Antippen ignorieren
    g.moved = true;
    // Bild aus der Canvas nehmen, der Rahmen zeigt es beim Ziehen
    boxImg.src = g.im.src;
    box.classList.add('drag');
    hideImg(g.im);
    drawPage(g.d);
  }
  const f = g.from;
  const im = g.im;
  if (g.mode === 'move') {
    // mindestens IMG_MIN vom Bild bleibt auf der Seite
    im.x = Math.min(PW - IMG_MIN, Math.max(IMG_MIN - f.w, f.x + dx));
    im.y = Math.min(PH - IMG_MIN, Math.max(IMG_MIN - f.h, f.y + dy));
  } else {
    // an einer Ecke ziehen: gegenüberliegende Ecke bleibt, Seitenverhältnis bleibt
    const left = g.mode[1] === 'w';
    const top = g.mode[0] === 'n';
    const ax = left ? f.x + f.w : f.x;
    const ay = top ? f.y + f.h : f.y;
    const r = f.w / f.h;
    const w = Math.max(IMG_MIN, Math.abs(pt.x - ax), Math.abs(pt.y - ay) * r, IMG_MIN * r);
    im.w = w;
    im.h = w / r;
    im.x = left ? ax - im.w : ax;
    im.y = top ? ay - im.h : ay;
  }
  placeSel();
}

export function imgUp() {
  const g = view.drawing;
  view.drawing = null;
  if (!g.moved) return;
  hideImg(null);
  box.classList.remove('drag');
  boxImg.removeAttribute('src');
  const im = g.im;
  const to = { x: im.x, y: im.y, w: im.w, h: im.h };
  push({ k: 'imgmv', p: g.p, im, from: g.from, to });
  if (g.d._vis) drawPage(g.d);
  dirty(g.p);
}

/** Nach Rückgängig/Wiederholen: Auswahl anpassen (gelöschtes Bild abwählen) */
export function imgsChanged() {
  placeSel();
  renderTools();
}

/* ---------- Einfügen und Löschen ---------- */

/** Datei → verkleinertes JPEG als data-URL, mit weissem Hintergrund (für Transparenz) */
async function prepare(file) {
  const url = URL.createObjectURL(file);
  try {
    const el = new Image();
    el.src = url;
    await el.decode();
    const iw = el.naturalWidth;
    const ih = el.naturalHeight;
    if (!iw || !ih) throw new Error('leer');
    // nie grösser als die Seite (A4 hoch) bei IMG_DPI: breiter bzw. höher kann es dort nicht werden
    const maxW = (210 / 25.4) * IMG_DPI;
    const maxH = (297 / 25.4) * IMG_DPI;
    const s = Math.min(1, maxW / iw, maxH / ih);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * s));
    c.height = Math.max(1, Math.round(ih * s));
    const x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(el, 0, 0, c.width, c.height);
    const src = c.toDataURL('image/jpeg', IMG_QUALITY);
    c.width = c.height = 0;
    return { src, iw, ih };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Mitte des sichtbaren Teils einer Seite (Seitenkoordinaten) */
export function visibleCenter(d) {
  const r = d.getBoundingClientRect();
  const s = sc.getBoundingClientRect();
  const top = Math.max(r.top, s.top);
  const bottom = Math.min(r.bottom, s.bottom);
  // auch waagrecht: beim Zoomen ist die Seite breiter als der Bildschirm
  const left = Math.max(r.left, s.left);
  const right = Math.min(r.right, s.right);
  return toPage(
    right > left ? (left + right) / 2 : r.left + r.width / 2,
    bottom > top ? (top + bottom) / 2 : r.top + r.height / 2,
    d,
  );
}

/**
 * Fügt Bilddateien ein: auf der Seite `d` an Punkt `at` (Hineinziehen), sonst mitten in den
 * sichtbaren Teil der aktuellen Seite. Danach ist das (letzte) Bild ausgewählt.
 */
export async function insertFiles(files, d = null, at = null) {
  const list = [...(files || [])].filter((f) => f && /^image\//.test(f.type));
  if (!list.length || !state.book) return;
  const book = state.book;
  d = d || view.pageEls[view.cur];
  if (!d) return;
  const p = d._p;
  const c = at || visibleCenter(d);
  let n = 0;
  let last = null;
  for (const f of list) {
    let r;
    try {
      r = await prepare(f);
    } catch {
      toast('Bild konnte nicht geladen werden');
      continue;
    }
    if (state.book !== book) return; // Heft inzwischen geschlossen
    let w = PW * IMG_FIT;
    let h = (w * r.ih) / r.iw;
    if (h > PH * IMG_FIT) {
      h = PH * IMG_FIT;
      w = (h * r.iw) / r.ih;
    }
    // mehrere Bilder leicht versetzt, und ganz auf der Seite
    const off = n++ * 30;
    const x = Math.min(PW - w, Math.max(0, c.x - w / 2 + off));
    const y = Math.min(PH - h, Math.max(0, c.y - h / 2 + off));
    const im = { id: uid(), src: r.src, x, y, w, h };
    (p.imgs || (p.imgs = [])).push(im);
    push({ k: 'addimg', p, im });
    last = im;
  }
  if (!last) return;
  refresh(p);
  dirty(p);
  if (pref.tool !== 'img') {
    pref.tool = 'img';
    savePref();
  }
  sel.p = sel.im = null;
  select(p, last);
}

export function deleteSel() {
  if (!sel.im) return;
  const { p, im } = sel;
  const i = p.imgs.indexOf(im);
  if (i < 0) return deselect();
  p.imgs.splice(i, 1);
  push({ k: 'delimg', p, i, im });
  deselect();
  refresh(p);
  dirty(p);
}

export function initImages() {
  const input = $('#imgIn');
  input.onchange = () => {
    const files = [...input.files];
    input.value = ''; // dieselbe Datei nochmals wählen können
    insertFiles(files);
  };
  // Einsetzen (Cmd+V) eines kopierten Bildes
  document.addEventListener('paste', (e) => {
    if (!state.book || dialogOpen() || (e.target.closest && e.target.closest('input'))) return;
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => /^image\//.test(f.type));
    if (!files.length) return;
    e.preventDefault();
    insertFiles(files);
  });
  // Hineinziehen, z. B. aus Fotos in Split View. Überall im Editor abfangen: sonst öffnet
  // Safari die Datei selbst und verlässt die App.
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragover', (e) => {
    if (state.book && hasFiles(e)) e.preventDefault();
  });
  document.addEventListener('drop', (e) => {
    if (!state.book || !hasFiles(e)) return;
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (!files || !files.length) return;
    const d = e.target.closest && e.target.closest('.pg');
    insertFiles(files, d, d ? toPage(e.clientX, e.clientY, d) : null);
  });
  addEventListener('keydown', (e) => {
    if (!sel.im || !state.book || dialogOpen() || view.drawing) return;
    if (e.target.closest && e.target.closest('input')) return;
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      deleteSel();
    } else if (e.key === 'Escape') deselect();
  });
}
