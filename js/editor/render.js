/* Zeichnen: Papier, Striche, Treffertest für den Radierer */
import { PW, PH } from '../config.js';
import { dpr } from '../util.js';
import { view } from './view.js';

/** Zeichnet eine sichtbare Seite neu in ihre Canvas. */
export function drawPage(d) {
  const c = d._c;
  const r = dpr();
  const w = Math.round(view.W * r);
  const h = Math.round(view.H * r);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, w, h);
  x.setTransform(w / PW, 0, 0, h / PH, 0, 0);
  paint(x, d._p);
}

/** Zeichnet die Seite `p` neu, falls sie gerade sichtbar ist. */
export function refresh(p) {
  const d = view.pageEls.find((x) => x._p === p);
  if (d && d._vis) drawPage(d);
}

/** Papier, dann Marker (unter der Tinte), dann Stift. */
export function paint(x, p) {
  drawTpl(x, p.tpl);
  for (const s of p.strokes) if (s.t === 'hl') drawStroke(x, s);
  for (const s of p.strokes) if (s.t === 'pen') drawStroke(x, s);
}

function drawTpl(x, t) {
  x.save();
  if (t === 'lined') {
    x.strokeStyle = '#c5d2e6';
    x.lineWidth = 1.3;
    x.beginPath();
    for (let y = 150; y < PH - 50; y += 42) {
      x.moveTo(60, y);
      x.lineTo(PW - 60, y);
    }
    x.stroke();
  } else if (t === 'grid') {
    x.strokeStyle = '#dde3ec';
    x.lineWidth = 1;
    x.beginPath();
    for (let v = 40; v < PW; v += 40) {
      x.moveTo(v, 0);
      x.lineTo(v, PH);
    }
    for (let v = 40; v < PH; v += 40) {
      x.moveTo(0, v);
      x.lineTo(PW, v);
    }
    x.stroke();
  } else if (t === 'dots') {
    x.fillStyle = '#b4bdc9';
    for (let i = 40; i < PW; i += 40)
      for (let j = 40; j < PH; j += 40) {
        x.beginPath();
        x.arc(i, j, 1.9, 0, 7);
        x.fill();
      }
  }
  x.restore();
}

/** Strichbreite abhängig vom Druck (nur beim Stift). */
const wid = (s, p) => (s.t === 'hl' ? s.w : s.w * (0.35 + p * 1.1));

/** Zeichnet einen Strich, geglättet mit Quadratkurven über Mittelpunkte. */
export function drawStroke(x, s) {
  const a = s.pts;
  const n = a.length / 3;
  x.save();
  x.strokeStyle = x.fillStyle = s.c;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  if (s.t === 'hl') {
    x.globalAlpha = 0.38;
    x.globalCompositeOperation = 'multiply';
  }
  if (n === 1) {
    x.beginPath();
    x.arc(a[0], a[1], wid(s, a[2]) / 2, 0, 7);
    x.fill();
    x.restore();
    return;
  }
  if (s.t === 'hl') {
    x.lineWidth = s.w;
    x.beginPath();
    x.moveTo(a[0], a[1]);
    for (let i = 1; i < n - 1; i++)
      x.quadraticCurveTo(a[i * 3], a[i * 3 + 1], (a[i * 3] + a[i * 3 + 3]) / 2, (a[i * 3 + 1] + a[i * 3 + 4]) / 2);
    x.lineTo(a[n * 3 - 3], a[n * 3 - 2]);
    x.stroke();
    x.restore();
    return;
  }
  // Stift: jedes Segment einzeln, damit die Breite variieren kann
  let sx = a[0];
  let sy = a[1];
  for (let i = 1; i < n - 1; i++) {
    const cx = a[i * 3];
    const cy = a[i * 3 + 1];
    const mx = (cx + a[i * 3 + 3]) / 2;
    const my = (cy + a[i * 3 + 4]) / 2;
    x.lineWidth = wid(s, a[i * 3 + 2]);
    x.beginPath();
    x.moveTo(sx, sy);
    x.quadraticCurveTo(cx, cy, mx, my);
    x.stroke();
    sx = mx;
    sy = my;
  }
  x.lineWidth = wid(s, a[n * 3 - 1]);
  x.beginPath();
  x.moveTo(sx, sy);
  x.lineTo(a[n * 3 - 3], a[n * 3 - 2]);
  x.stroke();
  x.restore();
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  const ex = ax + t * dx - px;
  const ey = ay + t * dy - py;
  return Math.sqrt(ex * ex + ey * ey);
}

/** Trifft der Punkt `pt` mit Radius `r` den Strich `s`? */
export function hits(s, pt, r) {
  const a = s.pts;
  const n = a.length / 3;
  const rr = r + s.w / 2;
  if (n === 1) return Math.hypot(a[0] - pt.x, a[1] - pt.y) < rr;
  for (let i = 0; i < n - 1; i++)
    if (segDist(pt.x, pt.y, a[i * 3], a[i * 3 + 1], a[i * 3 + 3], a[i * 3 + 4]) < rr) return true;
  return false;
}

/** Rendert eine Seite in eine neue Canvas der Breite `w` (für den Export). */
export function renderTo(p, w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = Math.round((w * PH) / PW);
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.setTransform(w / PW, 0, 0, c.height / PH, 0, 0);
  paint(x, p);
  return c;
}
