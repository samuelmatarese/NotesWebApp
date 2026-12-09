/* Eingabe (Apple Pencil, Maus, optional Finger) über Pointer Events */
import { PW, PH, SIZES } from '../config.js';
import { canvasScale } from '../util.js';
import { pref } from '../prefs.js';
import { dirty } from '../store.js';
import { sc, view } from './view.js';
import { drawPage, drawOnPage, drawStroke, hits } from './render.js';
import { push } from './history.js';
import { closeMenu } from './toolbar.js';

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
    const r = SIZES.er[pref.size.er];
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
  const r = SIZES.er[pref.size.er];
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

function onDown(e) {
  const d = e.target.closest && e.target.closest('.pg');
  if (!d || view.drawing || !canDraw(e)) return;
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
  } else drawing.st = { t, c: pref.colors[t], w: SIZES[t][pref.size[t]], pts: [pt.x, pt.y, pt.p] };
  schedule();
}

function onMove(e) {
  const drawing = view.drawing;
  if (!drawing || e.pointerId !== drawing.id) return;
  const r = drawing.d.getBoundingClientRect();
  let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  if (!evs.length) evs = [e];
  for (const ev of evs) {
    const pt = toPage(ev, r);
    drawing.cursor = pt;
    if (drawing.er) eraseAt(pt);
    else {
      const a = drawing.st.pts;
      const l = a.length;
      if (Math.hypot(pt.x - a[l - 3], pt.y - a[l - 2]) > 0.6) a.push(pt.x, pt.y, pt.p);
      else a[l - 1] = Math.max(a[l - 1], pt.p);
    }
  }
  schedule();
}

function onUp(e) {
  const drawing = view.drawing;
  if (!drawing || (e && e.pointerId !== drawing.id)) return;
  const { d, p, st, er } = drawing;
  view.drawing = null;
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
  if (st || (er && er.list.length)) dirty();
}

export function initInput() {
  // Safari soll beim Schreiben mit dem Pencil nicht scrollen
  sc.addEventListener(
    'touchstart',
    (e) => {
      if (!e.target.closest || !e.target.closest('.pg')) return;
      for (const t of e.changedTouches)
        if (t.touchType === 'stylus' || pref.finger) {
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
