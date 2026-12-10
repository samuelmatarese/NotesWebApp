/* Blättern per Wischen mit dem Finger (statt nativem Scroll-Snap, der zu empfindlich war)
 *
 * Gilt, solange die Seite nicht breiter als der Bildschirm ist (#sc.paged). Die Seite folgt dem
 * Finger; gewechselt wird erst ab SWIPE_DIST der Breite oder bei einem schnellen Wisch. Vertikale
 * Bewegungen bleiben dem Browser überlassen (Scrollen innerhalb einer hohen Seite).
 * Ausgenommen: Apple Pencil, «Mit Finger zeichnen», Zwei-Finger-Gesten (Pinch-Zoom), Bilder im Bild-Werkzeug.
 */
import { SWIPE_DIST, SWIPE_FLICK_V, SWIPE_FLICK_MIN } from '../config.js';
import { pref } from '../prefs.js';
import { state } from '../store.js';
import { sc, view } from './view.js';
import { pageLeft } from './editor.js';
import { goTo, slotAt } from './pages.js';
import { grabs } from './images.js';
import { selGrabs } from './select.js';

let g = null; // laufende Geste: { id, x0, y0, left0, dir, hist: [[t, x], …] }

// Nicht bei Pinch-Zoom von Safari: dann verschiebt ein Finger den vergrösserten Ausschnitt
const pinched = () => window.visualViewport && visualViewport.scale > 1.01;

const active = () =>
  state.book && sc.classList.contains('paged') && !pref.finger && !view.drawing && !pinched();

function onStart(e) {
  if (g || !active() || e.touches.length !== 1) {
    cancel();
    return;
  }
  const t = e.changedTouches[0];
  // Pencil schreibt; im Bild-Werkzeug verschiebt der Finger ein Bild
  if (t.touchType === 'stylus' || grabs(e.target, t.clientX, t.clientY) || selGrabs(e.target)) return;
  g = { id: t.identifier, x0: t.clientX, y0: t.clientY, left0: sc.scrollLeft, dir: null, hist: [] };
}

function onMove(e) {
  if (!g) return;
  if (e.touches.length !== 1 || view.drawing) return cancel();
  const t = [...e.changedTouches].find((x) => x.identifier === g.id);
  if (!t) return;
  const dx = t.clientX - g.x0;
  const dy = t.clientY - g.y0;
  if (!g.dir) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    // Richtung einmal festlegen: eher waagrecht → blättern, sonst dem Browser überlassen
    // Hat der Browser schon zu scrollen begonnen (nicht mehr abbrechbar), ihm die Geste lassen
    g.dir = Math.abs(dx) > Math.abs(dy) * 1.2 && e.cancelable ? 'x' : 'y';
    if (g.dir === 'y') {
      g = null;
      return;
    }
  }
  if (e.cancelable) e.preventDefault();
  // Am Anfang und hinter dem Platz «Seite hinzufügen» nur gedämpft mitgehen
  const n = state.book.pages.length;
  let left = g.left0 - dx;
  const min = pageLeft(0);
  const max = pageLeft(n);
  if (left < min) left = min - (min - left) * 0.3;
  if (left > max) left = max + (left - max) * 0.3;
  sc.scrollLeft = left;
  g.hist.push([e.timeStamp, t.clientX]);
  if (g.hist.length > 6) g.hist.shift();
}

function onEnd(e) {
  if (!g) return;
  const t = [...e.changedTouches].find((x) => x.identifier === g.id);
  if (!t) return;
  const was = g;
  g = null;
  if (was.dir !== 'x') return;
  const dx = t.clientX - was.x0;
  // Geschwindigkeit über die letzten ~100 ms
  const h = was.hist;
  let v = 0;
  if (h.length > 1) {
    const last = h[h.length - 1];
    const first = h.find((p) => last[0] - p[0] <= 100) || h[0];
    if (last[0] > first[0]) v = (last[1] - first[1]) / (last[0] - first[0]);
  }
  const far = Math.abs(dx) >= view.slotW * SWIPE_DIST;
  const flick = Math.abs(dx) >= SWIPE_FLICK_MIN && Math.abs(v) >= SWIPE_FLICK_V && Math.sign(v) === Math.sign(dx);
  const from = Math.round((was.left0 - pageLeft(0)) / view.slotW);
  goTo(far || flick ? from - Math.sign(dx) : from);
}

function cancel() {
  if (!g) return;
  const was = g;
  g = null;
  if (was.dir === 'x') goTo(Math.round((was.left0 - pageLeft(0)) / view.slotW));
}

/** Trackpad/Mausrad am Computer: waagrechtes Scrollen blättert seitenweise */
function onWheel(e) {
  if (!active() || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  e.preventDefault();
  const now = e.timeStamp;
  if (onWheel.lock > now) return;
  const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaMode === 2 ? e.deltaX * sc.clientWidth : e.deltaX;
  onWheel.acc = (onWheel.last && now - onWheel.last < 200 ? onWheel.acc : 0) + dx;
  onWheel.last = now;
  if (Math.abs(onWheel.acc) > 80) {
    goTo(slotAt() + Math.sign(onWheel.acc));
    onWheel.acc = 0;
    onWheel.lock = now + 450;
  }
}

export function initSwipe() {
  sc.addEventListener('touchstart', onStart, { passive: true });
  sc.addEventListener('touchmove', onMove, { passive: false });
  sc.addEventListener('touchend', onEnd);
  sc.addEventListener('touchcancel', cancel);
  sc.addEventListener('wheel', onWheel, { passive: false });
}
