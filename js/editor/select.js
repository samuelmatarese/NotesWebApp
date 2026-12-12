/* Auswählen (Werkzeug «sel»): ein Viereck aufziehen, alles darin verschieben oder löschen.
 *
 * Ausgewählt werden Striche, von denen mehr als die Hälfte der Punkte im Viereck liegt, und Bilder,
 * deren Mitte darin liegt. Die Auswahl gilt für eine Seite (`sel.p`); ihr Rahmen (.lsel) ist ein
 * DOM-Element in der Seite, positioniert in Prozent (folgt Zoom und Layout wie der Bildrahmen).
 *
 * Beim Verschieben fehlen die ausgewählten Dinge in der Seiten-Canvas; sie liegen einmal gezeichnet
 * in einer eigenen Canvas im Rahmen, die per CSS mitwandert (kein Neuzeichnen pro Bewegung).
 * Erst beim Loslassen werden die Punkte verschoben (Undo-Operation `mv`).
 */
import { PW, PH, SEL_KEEP } from '../config.js';
import { $, canvasScale, uid } from '../util.js';
import { dialogOpen, toast } from '../ui.js';
import { pref } from '../prefs.js';
import { state, dirty } from '../store.js';
import { view } from './view.js';
import { drawPage, refresh, paint, hideSel, forget, maxWid } from './render.js';
import { push } from './history.js';
import { renderTools, closeMenu } from './toolbar.js';
import { visibleCenter } from './images.js';

/** Aktuelle Auswahl: Seite, Striche, Bilder, umgebendes Rechteck (Seitenkoordinaten) */
const sel = { p: null, strokes: [], imgs: [], box: null };

const frame = document.createElement('div');
frame.className = 'lsel';
const ov = document.createElement('canvas');
frame.appendChild(ov);

const pageEl = (p) => view.pageEls.find((d) => d._p === p);

export const hasBox = () => !!sel.box;

const toPage = (cx, cy, d) => {
  const r = d.getBoundingClientRect();
  return { x: ((cx - r.left) * PW) / r.width, y: ((cy - r.top) * PH) / r.height };
};

/** Element in Prozent der Seite an ein Rechteck setzen */
function placeAt(el, b) {
  Object.assign(el.style, {
    left: (b.x / PW) * 100 + '%',
    top: (b.y / PH) * 100 + '%',
    width: (b.w / PW) * 100 + '%',
    height: (b.h / PH) * 100 + '%',
  });
}

/** Umgebendes Rechteck eines Strichs (mit halber Strichbreite) */
function strokeBox(s) {
  const a = s.pts;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < a.length; i += 3) {
    if (a[i] < x0) x0 = a[i];
    if (a[i] > x1) x1 = a[i];
    if (a[i + 1] < y0) y0 = a[i + 1];
    if (a[i + 1] > y1) y1 = a[i + 1];
  }
  const r = maxWid(s) / 2;
  return { x0: x0 - r, y0: y0 - r, x1: x1 + r, y1: y1 + r };
}

/** Rahmen um alle ausgewählten Dinge (etwas Luft, damit er sich gut greifen lässt) */
function calcBox() {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const s of sel.strokes) {
    const b = strokeBox(s);
    x0 = Math.min(x0, b.x0);
    y0 = Math.min(y0, b.y0);
    x1 = Math.max(x1, b.x1);
    y1 = Math.max(y1, b.y1);
  }
  for (const m of sel.imgs) {
    x0 = Math.min(x0, m.x);
    y0 = Math.min(y0, m.y);
    x1 = Math.max(x1, m.x + m.w);
    y1 = Math.max(y1, m.y + m.h);
  }
  if (x0 === Infinity) return null;
  const pad = 6;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/** Rahmen anbringen (oder entfernen, wenn nichts ausgewählt bzw. anderes Werkzeug) */
export function placeBox() {
  const ok = sel.box && pref.tool === 'sel' && state.book && state.book.pages.includes(sel.p);
  const d = ok && pageEl(sel.p);
  $('#selDel').disabled = !ok;
  $('#selCopy').disabled = !ok;
  $('#selPaste').disabled = !clip;
  if (!d) {
    if (sel.box && !ok) clear();
    frame.remove();
    return;
  }
  frame.classList.remove('band');
  placeAt(frame, sel.box);
  if (frame.parentNode !== d) d.appendChild(frame);
}

function clear() {
  sel.p = sel.box = null;
  sel.strokes = [];
  sel.imgs = [];
}

export function deselectBox() {
  if (!sel.box) return;
  clear();
  placeBox();
  renderTools();
}

/** Beim Schliessen des Hefts */
export function clearBox() {
  clear();
  frame.remove();
}

/** Nach Rückgängig/Wiederholen: Gelöschtes aus der Auswahl nehmen, Rahmen neu berechnen */
export function selChanged() {
  if (!sel.box) return;
  const p = sel.p;
  sel.strokes = sel.strokes.filter((s) => p.strokes.includes(s));
  sel.imgs = sel.imgs.filter((m) => (p.imgs || []).includes(m));
  sel.box = calcBox();
  if (!sel.box) clear();
  placeBox();
  renderTools();
}

const inBox = (b, x, y) => b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/**
 * Nimmt das Auswahl-Werkzeug eine Berührung an dieser Stelle an (im Rahmen)?
 * Dann darf der Finger weder scrollen noch blättern.
 */
export function selGrabs(target) {
  return pref.tool === 'sel' && !!sel.box && !!target && !!target.closest && !!target.closest('.lsel');
}

/** pointerdown im Auswahl-Werkzeug. `draw` = darf ein neues Viereck aufziehen (Pencil, Maus, Finger-Modus) */
export function selDown(e, d, draw) {
  const pt = toPage(e.clientX, e.clientY, d);
  const move = sel.p === d._p && inBox(sel.box, pt.x, pt.y);
  if (!move) {
    if (!draw) return; // Finger ausserhalb der Auswahl: scrollen bzw. blättern, Auswahl bleibt
    deselectBox();
  }
  e.preventDefault();
  closeMenu();
  try {
    d.setPointerCapture(e.pointerId);
  } catch {}
  view.drawing = move
    ? { id: e.pointerId, sel: 'move', d, p: d._p, pt, dx: 0, dy: 0, moved: false }
    : { id: e.pointerId, sel: 'band', d, p: d._p, a: pt, b: pt };
}

export function selMove(e) {
  const g = view.drawing;
  const pt = toPage(e.clientX, e.clientY, g.d);
  if (g.sel === 'band') {
    g.b = pt;
    const b = { x: Math.min(g.a.x, pt.x), y: Math.min(g.a.y, pt.y), w: Math.abs(pt.x - g.a.x), h: Math.abs(pt.y - g.a.y) };
    frame.classList.add('band');
    placeAt(frame, b);
    if (frame.parentNode !== g.d) g.d.appendChild(frame);
    return;
  }
  let dx = pt.x - g.pt.x;
  let dy = pt.y - g.pt.y;
  if (!g.moved) {
    if (Math.hypot(dx, dy) < (3 * PW) / view.W) return; // kleines Zittern beim Antippen ignorieren
    g.moved = true;
    startDrag(g.d);
  }
  // mindestens SEL_KEEP vom Rahmen bleibt auf der Seite
  const b = sel.box;
  dx = Math.min(PW - SEL_KEEP - b.x, Math.max(SEL_KEEP - b.x - b.w, dx));
  dy = Math.min(PH - SEL_KEEP - b.y, Math.max(SEL_KEEP - b.y - b.h, dy));
  g.dx = dx;
  g.dy = dy;
  placeAt(frame, { ...b, x: b.x + dx, y: b.y + dy });
}

/** Ausgewähltes aus der Seite nehmen und einmal in die Canvas des Rahmens zeichnen */
function startDrag(d) {
  const b = sel.box;
  const r = canvasScale(view.W, view.H);
  const w = Math.max(1, Math.round((b.w / PW) * view.W * r));
  const h = Math.max(1, Math.round((b.h / PH) * view.H * r));
  ov.width = w;
  ov.height = h;
  const x = ov.getContext('2d');
  x.setTransform(w / b.w, 0, 0, h / b.h, (-b.x * w) / b.w, (-b.y * h) / b.h);
  paint(x, { tpl: 'blank', strokes: sel.strokes, imgs: sel.imgs });
  frame.classList.add('drag');
  hideSel(new Set([...sel.strokes, ...sel.imgs]));
  drawPage(d);
}

/** Auswahl um dx, dy verschieben (auch für Rückgängig/Wiederholen) */
export function moveItems(strokes, imgs, dx, dy) {
  for (const s of strokes) {
    const a = s.pts;
    for (let i = 0; i < a.length; i += 3) {
      a[i] += dx;
      a[i + 1] += dy;
    }
    forget(s); // zwischengespeicherte Stiftform gilt nicht mehr
  }
  for (const m of imgs) {
    m.x += dx;
    m.y += dy;
  }
}

export function selUp() {
  const g = view.drawing;
  view.drawing = null;
  if (g.sel === 'band') {
    frame.remove();
    frame.classList.remove('band');
    select(g.p, g.a, g.b);
    return;
  }
  if (!g.moved) return;
  hideSel(null);
  frame.classList.remove('drag');
  ov.width = ov.height = 0;
  if (g.dx || g.dy) {
    moveItems(sel.strokes, sel.imgs, g.dx, g.dy);
    push({ k: 'mv', p: g.p, strokes: [...sel.strokes], imgs: [...sel.imgs], dx: g.dx, dy: g.dy });
    sel.box = calcBox();
    dirty(g.p);
  }
  placeBox();
  if (g.d._vis) drawPage(g.d);
}

/** Alles im Viereck a–b auf Seite p auswählen */
function select(p, a, b) {
  const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  const strokes = p.strokes.filter((s) => {
    const n = s.pts.length / 3;
    let k = 0;
    for (let i = 0; i < s.pts.length; i += 3) if (inBox(r, s.pts[i], s.pts[i + 1])) k++;
    return k > n / 2;
  });
  const imgs = (p.imgs || []).filter((m) => !m.bg && inBox(r, m.x + m.w / 2, m.y + m.h / 2));
  sel.p = p;
  sel.strokes = strokes;
  sel.imgs = imgs;
  sel.box = calcBox();
  if (!sel.box) clear();
  placeBox();
  renderTools();
}

/** Ausgewähltes löschen (Undo-Operation `delsel`) */
export function deleteBox() {
  if (!sel.box) return;
  const p = sel.p;
  const strokes = sel.strokes
    .map((s) => [p.strokes.indexOf(s), s])
    .filter(([i]) => i >= 0)
    .sort((x, y) => x[0] - y[0]);
  const imgs = sel.imgs
    .map((m) => [(p.imgs || []).indexOf(m), m])
    .filter(([i]) => i >= 0)
    .sort((x, y) => x[0] - y[0]);
  for (let j = strokes.length - 1; j >= 0; j--) p.strokes.splice(strokes[j][0], 1);
  for (let j = imgs.length - 1; j >= 0; j--) p.imgs.splice(imgs[j][0], 1);
  push({ k: 'delsel', p, strokes, imgs });
  deselectBox();
  refresh(p);
  dirty(p);
}

/* ---------- Kopieren und Einfügen ----------
 * Die Zwischenablage gehört zur App (nicht zum System) und bleibt bis zum Neuladen erhalten,
 * auch beim Wechsel der Seite oder des Hefts. Sie enthält Kopien, das Original kann sich danach ändern.
 */
let clip = null;

const copyStroke = (s, dx = 0, dy = 0) => {
  const pts = Float32Array.from(s.pts);
  for (let i = 0; i < pts.length; i += 3) {
    pts[i] += dx;
    pts[i + 1] += dy;
  }
  return { t: s.t, c: s.c, w: s.w, pts };
};
const copyImg = (m, dx = 0, dy = 0) => ({ id: uid(), src: m.src, x: m.x + dx, y: m.y + dy, w: m.w, h: m.h });

export function copyBox(msg = 'Kopiert') {
  if (!sel.box) return;
  clip = { strokes: sel.strokes.map((s) => copyStroke(s)), imgs: sel.imgs.map((m) => copyImg(m)), box: { ...sel.box } };
  placeBox();
  toast(msg);
}

/** Fügt die Zwischenablage mitten im sichtbaren Teil der aktuellen Seite ein und wählt sie aus */
export function pasteClip() {
  const d = clip && state.book && view.pageEls[view.cur];
  if (!d) return;
  const p = d._p;
  const b = clip.box;
  const c = visibleCenter(d);
  // Mitte auf die Mitte des sichtbaren Bereichs, aber ganz auf der Seite (sofern sie passt)
  let x = Math.min(PW - b.w, Math.max(0, c.x - b.w / 2));
  let y = Math.min(PH - b.h, Math.max(0, c.y - b.h / 2));
  // genau über dem Original: etwas versetzen, damit man die Kopie sieht
  // (zur Seitenmitte hin, damit die Kopie nicht über den Rand ragt)
  if (Math.abs(x - b.x) < 1 && Math.abs(y - b.y) < 1) {
    x += x + b.w / 2 > PW / 2 ? -30 : 30;
    y += y + b.h / 2 > PH / 2 ? -30 : 30;
  }
  const dx = x - b.x;
  const dy = y - b.y;
  const strokes = clip.strokes.map((s) => copyStroke(s, dx, dy));
  const imgs = clip.imgs.map((m) => copyImg(m, dx, dy));
  p.strokes.push(...strokes);
  if (imgs.length) (p.imgs || (p.imgs = [])).push(...imgs);
  push({ k: 'addsel', p, strokes, imgs });
  refresh(p);
  dirty(p);
  sel.p = p;
  sel.strokes = strokes;
  sel.imgs = imgs;
  sel.box = calcBox();
  placeBox();
  renderTools();
}

export function initSelect() {
  $('#selDel').onclick = deleteBox;
  $('#selCopy').onclick = () => copyBox();
  $('#selPaste').onclick = pasteClip;
  addEventListener('keydown', (e) => {
    if (pref.tool !== 'sel' || !state.book || view.drawing) return;
    if (e.target.closest && e.target.closest('input')) return;
    if (dialogOpen()) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (k === 'c' || k === 'x' || k === 'v')) {
      // Einfügen ohne eigene Zwischenablage: dem System überlassen (z. B. ein kopiertes Bild)
      if (k === 'v' ? !clip : !sel.box) return;
      e.preventDefault();
      if (k === 'v') return pasteClip();
      copyBox(k === 'x' ? 'Ausgeschnitten' : 'Kopiert');
      if (k === 'x') deleteBox();
      return;
    }
    if (!sel.box) return;
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      deleteBox();
    } else if (e.key === 'Escape') deselectBox();
  });
}
