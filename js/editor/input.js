/* Eingabe (Apple Pencil, Maus, optional Finger) über Pointer Events */
import { PW, PH, SHAPE_HOLD_MS, SHAPE_HOLD_TOL, SMOOTH_CATCH } from '../config.js';
import { canvasScale } from '../util.js';
import { pref } from '../prefs.js';
import { dirty } from '../store.js';
import { sc, view } from './view.js';
import { drawPage, drawOnPage, drawStroke, hits } from './render.js';
import { push } from './history.js';
import { closeMenu } from './toolbar.js';
import { shapePts, recognize } from './shapes.js';
import { imgDown, imgMove, imgUp, grabs } from './images.js';
import { selDown, selMove, selUp, selGrabs } from './select.js';
import { toPts } from '../model.js';
import { makeFilter } from './smooth.js';

// Eine gemeinsame Live-Canvas für den aktiven Strich
const live = document.createElement('canvas');
live.style.pointerEvents = 'none';
const lctx = live.getContext('2d');
let raf = 0;

/** Stift und Maus zeichnen immer; der Finger nur, wenn «Mit Finger zeichnen» an ist. */
function canDraw(e) {
  if (e.pointerType === 'pen') return true;
  if (e.pointerType === 'mouse') return e.button === 0;
  return pref.finger;
}

function toPage(e, r) {
  return {
    x: ((e.clientX - r.left) * PW) / r.width,
    y: ((e.clientY - r.top) * PH) / r.height,
    p: e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5,
  };
}

function schedule() {
  if (!raf) raf = requestAnimationFrame(renderLive);
}

function renderLive() {
  raf = 0;
  lctx.save();
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.clearRect(0, 0, live.width, live.height);
  lctx.restore();
  const drawing = view.drawing;
  if (!drawing) return;
  if (drawing.st) drawStroke(lctx, drawing.st);
  else if (drawing.cursor) {
    // Radierer-Cursor
    const r = pref.width.er;
    lctx.save();
    lctx.strokeStyle = 'rgba(60,60,70,.7)';
    lctx.lineWidth = 1.5;
    lctx.fillStyle = 'rgba(255,255,255,.4)';
    lctx.beginPath();
    lctx.arc(drawing.cursor.x, drawing.cursor.y, r, 0, 7);
    lctx.fill();
    lctx.stroke();
    lctx.restore();
  }
}

/** Löscht alle Striche, die der Radierer an `pt` berührt. */
function eraseAt(pt) {
  const drawing = view.drawing;
  const r = pref.width.er;
  const s = drawing.p.strokes;
  let hit = false;
  for (let i = s.length - 1; i >= 0; i--)
    if (hits(s[i], pt, r)) {
      drawing.er.list.push([i, s[i]]);
      s.splice(i, 1);
      hit = true;
    }
  if (hit && drawing.d._vis) drawPage(drawing.d);
}

/* ---------- Formen erkennen: am Ende eines Strichs kurz still halten ---------- */

let holdT = 0;

/** Bei jeder deutlichen Bewegung neu starten; steht der Stift lange genug still, Form erkennen */
function armHold(drawing, pt) {
  if (!pref.snap || drawing.snapped || !drawing.st || drawing.shape) return;
  const tol = (SHAPE_HOLD_TOL * PW) / view.W;
  const h = drawing.hold;
  if (h && Math.hypot(pt.x - h.x, pt.y - h.y) <= tol) return;
  drawing.hold = { x: pt.x, y: pt.y };
  clearTimeout(holdT);
  holdT = setTimeout(() => {
    if (view.drawing !== drawing || drawing.snapped) return;
    const src = drawing.st.pts;
    const pts = recognize(src);
    if (!pts) return;
    // Druck wie beim gezeichneten Strich, damit die Form gleich dick bleibt
    let sum = 0;
    for (let i = 2; i < src.length; i += 3) sum += src[i];
    const avg = sum / (src.length / 3);
    for (let i = 2; i < pts.length; i += 3) pts[i] = avg;
    // neues Objekt: die zwischengespeicherte Stiftform gilt für den alten Strich
    drawing.st = { ...drawing.st, pts };
    drawing.snapped = true;
    schedule();
  }, SHAPE_HOLD_MS);
}

function onDown(e) {
  const d = e.target.closest && e.target.closest('.pg');
  if (!d || view.drawing) return;
  // Bild-Werkzeug: Bilder auswählen und verschieben, auch mit dem Finger
  if (pref.tool === 'img') {
    if (e.pointerType !== 'mouse' || e.button === 0) imgDown(e, d);
    return;
  }
  // Auswählen: Viereck aufziehen (wie Zeichnen) oder die Auswahl verschieben (auch mit dem Finger)
  if (pref.tool === 'sel') {
    if (e.pointerType !== 'mouse' || e.button === 0) selDown(e, d, canDraw(e));
    return;
  }
  if (!canDraw(e)) return;
  e.preventDefault();
  closeMenu();
  try {
    d.setPointerCapture(e.pointerId);
  } catch {}
  const pt = toPage(e, d.getBoundingClientRect());
  const drawing = (view.drawing = { id: e.pointerId, d, p: d._p, cursor: pt });
  if (live.parentNode !== d) d.appendChild(live);
  const r = canvasScale(view.W, view.H);
  const w = Math.round(view.W * r);
  const h = Math.round(view.H * r);
  if (live.width !== w || live.height !== h) {
    live.width = w;
    live.height = h;
  }
  lctx.setTransform(w / PW, 0, 0, h / PH, 0, 0);
  const t = pref.tool;
  if (t === 'er') {
    drawing.er = { k: 'er', p: d._p, list: [] };
    eraseAt(pt);
  } else if (t === 'shape') {
    // Formen-Werkzeug: mit Farbe und Stärke des Stifts, gleichmässige Breite
    drawing.shape = { kind: pref.shape, a: [pt.x, pt.y], b: [pt.x, pt.y] };
    drawing.st = { t: 'pen', c: pref.colors.pen, w: pref.width.pen, pts: shapePts(pref.shape, [pt.x, pt.y], [pt.x, pt.y]) };
  } else {
    // Zittern glätten: der Filter verarbeitet jeden Punkt des Strichs (auch die zu nahen)
    drawing.flt = makeFilter(pref.smooth);
    drawing.flt(pt.x, pt.y, e.timeStamp);
    drawing.raw = pt;
    drawing.st = { t, c: pref.colors[t], w: pref.width[t], pts: [pt.x, pt.y, pt.p] };
    armHold(drawing, pt);
  }
  schedule();
}

function onMove(e) {
  const drawing = view.drawing;
  if (!drawing || e.pointerId !== drawing.id) return;
  if (drawing.img) return imgMove(e);
  if (drawing.sel) return selMove(e);
  const r = drawing.d.getBoundingClientRect();
  let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  if (!evs.length) evs = [e];
  for (const ev of evs) {
    const pt = toPage(ev, r);
    drawing.cursor = pt;
    if (drawing.er) eraseAt(pt);
    else if (drawing.snapped) continue; // erkannte Form bleibt bis zum Absetzen
    else if (drawing.shape) drawing.shape.b = [pt.x, pt.y];
    else {
      const a = drawing.st.pts;
      const l = a.length;
      const [x, y] = drawing.flt(pt.x, pt.y, ev.timeStamp);
      drawing.raw = pt;
      if (Math.hypot(x - a[l - 3], y - a[l - 2]) > 0.6) a.push(x, y, pt.p);
      else a[l - 1] = Math.max(a[l - 1], pt.p);
      armHold(drawing, pt);
    }
  }
  if (drawing.shape) {
    const s = drawing.shape;
    drawing.st = { ...drawing.st, pts: shapePts(s.kind, s.a, s.b) };
  }
  schedule();
}

function onUp(e) {
  const drawing = view.drawing;
  if (!drawing || (e && e.pointerId !== drawing.id)) return;
  if (drawing.img) return imgUp();
  if (drawing.sel) return selUp();
  const { d, p, er, shape } = drawing;
  let { st } = drawing;
  view.drawing = null;
  clearTimeout(holdT);
  // Formen-Werkzeug: nur angetippt, ohne zu ziehen → nichts zeichnen
  if (shape && Math.hypot(shape.b[0] - shape.a[0], shape.b[1] - shape.a[1]) < 3) st = null;
  // Glättung hinkt der Spitze nach: Strich bis zum letzten echten Punkt ergänzen (sonst werden kurze,
  // schnelle Striche wie i-Punkte oder t-Querstriche zu kurz); kleine Lücken (Zittern) nicht, sonst Haken am Ende
  const raw = drawing.raw;
  if (st && raw && !drawing.snapped) {
    const a = st.pts;
    const l = a.length;
    if (Math.hypot(raw.x - a[l - 3], raw.y - a[l - 2]) > SMOOTH_CATCH) a.push(raw.x, raw.y, raw.p);
  }
  // fertiger Strich: Punkte kompakt ablegen (während des Zeichnens wächst ein normales Array)
  if (st) st = { ...st, pts: toPts(st.pts) };
  if (st) {
    p.strokes.push(st);
    push({ k: 'add', p, st });
  } else if (er && er.list.length) push(er);
  if (raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  lctx.setTransform(1, 0, 0, 1, 0, 0);
  lctx.clearRect(0, 0, live.width, live.height);
  if (d._vis) st ? drawOnPage(d, st) : drawPage(d);
  if (st || (er && er.list.length)) dirty(p);
}

export function initInput() {
  // Safari soll beim Schreiben mit dem Pencil nicht scrollen
  sc.addEventListener(
    'touchstart',
    (e) => {
      if (!e.target.closest || !e.target.closest('.pg')) return;
      for (const t of e.changedTouches)
        if (t.touchType === 'stylus' || pref.finger || grabs(e.target, t.clientX, t.clientY) || selGrabs(e.target)) {
          e.preventDefault();
          return;
        }
    },
    { passive: false },
  );
  sc.addEventListener(
    'touchmove',
    (e) => {
      if (view.drawing) e.preventDefault();
    },
    { passive: false },
  );
  sc.addEventListener('pointerdown', onDown);
  sc.addEventListener('pointermove', onMove);
  sc.addEventListener('pointerup', onUp);
  sc.addEventListener('pointercancel', onUp);
}
