/* Zeichnen: Papier, Striche, Treffertest für den Radierer */
import { PW, PH, SMOOTH_STEP, GAP_DEFAULT } from '../config.js';
import { canvasScale } from '../util.js';
import { view } from './view.js';

/** Zeichnet eine sichtbare Seite neu in ihre Canvas. */
export function drawPage(d) {
  const c = d._c;
  const r = canvasScale(view.W, view.H);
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

/**
 * Zeichnet einen neuen Stiftstrich direkt auf die Seite, ohne sie ganz neu aufzubauen.
 * (Marker brauchen ein Neuzeichnen, weil sie unter der Tinte liegen.)
 */
export function drawOnPage(d, s) {
  const c = d._c;
  if (!c.width || s.t !== 'pen') return drawPage(d);
  const x = c.getContext('2d');
  x.setTransform(c.width / PW, 0, 0, c.height / PH, 0, 0);
  drawStroke(x, s);
}

/** Papier, Bilder, dann Marker (unter der Tinte), dann Stift. */
export function paint(x, p) {
  drawTpl(x, p.tpl, p.gap);
  drawImgs(x, p);
  for (const s of p.strokes) if (s.t === 'hl' && !(hiddenSel && hiddenSel.has(s))) drawStroke(x, s);
  for (const s of p.strokes) if (s.t === 'pen' && !(hiddenSel && hiddenSel.has(s))) drawStroke(x, s);
}

/** Ausgewähltes, das gerade verschoben wird (select.js): nicht in die Seite zeichnen */
let hiddenSel = null;
export function hideSel(set) {
  hiddenSel = set;
}

/* ---------- Bilder ----------
 * Bilder liegen als data-URL im Heft. Dekodiert werden sie erst, wenn eine Seite sie zeigt;
 * ist ein Bild noch nicht bereit, wird die Seite nach dem Laden neu gezeichnet.
 * Verlässt eine Seite den sichtbaren Bereich, gibt `dropImgs()` ihre Bilder wieder frei (iPad-Speicher).
 */
let imgCache = new WeakMap();
/** Bild, das gerade verschoben wird: nicht in die Seite zeichnen (es folgt als Vorschau dem Finger) */
let hiddenImg = null;

export function hideImg(im) {
  hiddenImg = im;
}

function imgEl(im) {
  let el = imgCache.get(im);
  if (!el) {
    el = new Image();
    el.onload = () => {
      if (imgCache.get(im) !== el) return;
      for (const d of view.pageEls) if (d._vis && (d._p.imgs || []).includes(im)) drawPage(d);
    };
    el.src = im.src;
    imgCache.set(im, el);
  }
  return el;
}

function drawImgs(x, p) {
  const a = p.imgs || [];
  // Hintergründe (importiertes PDF) immer zuerst, unter allen anderen Bildern
  for (const im of a.some((m) => m.bg) ? [...a.filter((m) => m.bg), ...a.filter((m) => !m.bg)] : a) {
    if (im === hiddenImg || (hiddenSel && hiddenSel.has(im))) continue;
    if (x.addImg) {
      x.addImg(im); // Vektor-Export (PDF)
      continue;
    }
    const el = imgEl(im);
    if (el.complete && el.naturalWidth) x.drawImage(el, im.x, im.y, im.w, im.h);
  }
}

/** Lädt die Bilder der Seiten (vor dem Export als PNG, der synchron zeichnet) */
export const loadImgs = (pages) =>
  Promise.all(pages.flatMap((p) => (p.imgs || []).map((im) => imgEl(im).decode().catch(() => {}))));

/** Gibt die dekodierten Bilder einer Seite frei */
export function dropImgs(p) {
  for (const im of p.imgs || []) imgCache.delete(im);
}

function drawTpl(x, t, gap) {
  const g = gap || GAP_DEFAULT[t];
  x.save();
  if (t === 'lined') {
    x.strokeStyle = '#c5d2e6';
    x.lineWidth = 1.3;
    x.beginPath();
    for (let y = 150; y < PH - 50; y += g) {
      x.moveTo(60, y);
      x.lineTo(PW - 60, y);
    }
    x.stroke();
  } else if (t === 'grid') {
    x.strokeStyle = '#dde3ec';
    x.lineWidth = 1;
    x.beginPath();
    for (let v = g; v < PW; v += g) {
      x.moveTo(v, 0);
      x.lineTo(v, PH);
    }
    for (let v = g; v < PH; v += g) {
      x.moveTo(0, v);
      x.lineTo(PW, v);
    }
    x.stroke();
  } else if (t === 'dots') {
    x.fillStyle = '#b4bdc9';
    if (x.dots) {
      // PDF: alle Punkte in einem Pfad (sonst pro Punkt ein Kreis, bei 5 mm rund 3× grössere Dateien)
      const list = [];
      for (let i = g; i < PW; i += g) for (let j = g; j < PH; j += g) list.push(i, j);
      x.dots(list, 1.9);
    } else {
      x.beginPath();
      for (let i = g; i < PW; i += g)
        for (let j = g; j < PH; j += g) {
          x.moveTo(i + 1.9, j);
          x.arc(i, j, 1.9, 0, 7);
        }
      x.fill();
    }
  }
  x.restore();
}

/** Strichbreite abhängig vom Druck (nur beim Stift). Nie negativ, auch bei fehlerhaften Importen. */
const wid = (s, p) => Math.max(0, s.t === 'hl' ? s.w : s.w * (0.35 + p * 1.1));

/** Grösste Breite, die ein Strich bei vollem Druck erreicht (für den Radierer). */
export const maxWid = (s) => Math.max(0, s.t === 'hl' ? s.w : s.w * 1.45);

export function drawStroke(x, s) {
  const a = s.pts;
  const n = a.length / 3;
  x.save();
  x.strokeStyle = x.fillStyle = s.c;
  if (s.t === 'hl') {
    x.globalAlpha = 0.38;
    x.globalCompositeOperation = 'multiply';
  }
  if (n === 1) {
    x.beginPath();
    x.arc(a[0], a[1], wid(s, a[2]) / 2, 0, 7);
    x.fill();
  } else if (s.t === 'hl') {
    // Marker: gleichmässige Breite, geglättet mit Quadratkurven über Mittelpunkte
    x.lineCap = 'round';
    x.lineJoin = 'round';
    x.lineWidth = s.w;
    x.beginPath();
    x.moveTo(a[0], a[1]);
    for (let i = 1; i < n - 1; i++)
      x.quadraticCurveTo(a[i * 3], a[i * 3 + 1], (a[i * 3] + a[i * 3 + 3]) / 2, (a[i * 3 + 1] + a[i * 3 + 4]) / 2);
    x.lineTo(a[n * 3 - 3], a[n * 3 - 2]);
    x.stroke();
  } else if (x.fillOutline) {
    x.fillOutline(penOutline(s)); // Vektor-Export (PDF)
  } else {
    x.fill(penPath(s));
  }
  x.restore();
}

/* ---------- Stiftstrich als gefüllte Form ----------
 * Statt viele Teilstücke mit unterschiedlicher Linienbreite zu zeichnen (sichtbare Stufen und
 * Kanten), wird der Strich als eine einzige Fläche gefüllt:
 *  1. Mittellinie glätten (Quadratkurven von Mittelpunkt zu Mittelpunkt) und dicht abtasten
 *  2. Druck glätten, daraus pro Stützpunkt den Radius (halbe Strichbreite)
 *  3. Umriss: rechte Kante hin, linke Kante zurück, runde Kappen an den Enden
 * An sehr engen Kehren (Krümmungsradius < 1.5 × halbe Strichbreite) überschlägt sich die innere Kante;
 * dort wird zusätzlich ein Kreis gefüllt, damit keine Lücke entsteht. Alle Teile haben denselben
 * Umlaufsinn, mit der Füllregel «nonzero» ergibt das ihre Vereinigung.
 */

// Fertige Striche ändern sich nicht mehr: Form zwischenspeichern.
// Schlüssel: Punktanzahl und Druck des letzten Punktes (der kann sich beim Zeichnen noch ändern).
let cache = new WeakMap();

/** Gibt die zwischengespeicherten Stiftformen und Bilder frei (beim Schliessen eines Hefts). */
export function clearCaches() {
  cache = new WeakMap();
  imgCache = new WeakMap();
  hiddenImg = null;
  hiddenSel = null;
}

/** Zwischengespeicherte Stiftform verwerfen (nach dem Verschieben eines Strichs) */
export function forget(s) {
  cache.delete(s);
}

function penPath(s) {
  const n = s.pts.length;
  const last = s.pts[n - 1];
  const hit = cache.get(s);
  if (hit && hit.n === n && hit.last === last) return hit.path;
  const path = buildPenPath(s);
  cache.set(s, { n, last, path });
  return path;
}

/** Tastet die geglättete Mittellinie ab: [x, y, r, x, y, r, …] */
function centerline(s) {
  const a = s.pts;
  const n = a.length / 3;

  // Druck glätten (gleitender Mittelwert), damit die Breite nicht zittert
  const rad = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
      sum += a[j * 3 + 2];
      cnt++;
    }
    rad[i] = wid(s, sum / cnt) / 2;
  }

  const out = [a[0], a[1], rad[0]];
  const push = (x, y, r) => {
    const l = out.length;
    if (Math.abs(x - out[l - 3]) + Math.abs(y - out[l - 2]) < 0.05) out[l - 1] = r;
    else out.push(x, y, r);
  };
  let sx = a[0];
  let sy = a[1];
  let sr = rad[0];
  for (let i = 1; i < n - 1; i++) {
    const cx = a[i * 3];
    const cy = a[i * 3 + 1];
    const cr = rad[i];
    const ex = (cx + a[i * 3 + 3]) / 2;
    const ey = (cy + a[i * 3 + 4]) / 2;
    const er = (cr + rad[i + 1]) / 2;
    const len = Math.hypot(cx - sx, cy - sy) + Math.hypot(ex - cx, ey - cy);
    const m = Math.max(1, Math.ceil(len / SMOOTH_STEP));
    for (let k = 1; k <= m; k++) {
      const t = k / m;
      const u = 1 - t;
      const b0 = u * u;
      const b1 = 2 * u * t;
      const b2 = t * t;
      push(b0 * sx + b1 * cx + b2 * ex, b0 * sy + b1 * cy + b2 * ey, b0 * sr + b1 * cr + b2 * er);
    }
    sx = ex;
    sy = ey;
    sr = er;
  }
  // letztes Stück gerade zum Endpunkt
  const lx = a[n * 3 - 3];
  const ly = a[n * 3 - 2];
  const lr = rad[n - 1];
  const m = Math.max(1, Math.ceil(Math.hypot(lx - sx, ly - sy) / SMOOTH_STEP));
  for (let k = 1; k <= m; k++) {
    const t = k / m;
    push(sx + (lx - sx) * t, sy + (ly - sy) * t, sr + (lr - sr) * t);
  }
  return out;
}

function buildPenPath(s) {
  const { poly, discs } = penOutline(s);
  const path = new Path2D();
  if (poly.length) {
    path.moveTo(poly[0], poly[1]);
    for (let i = 2; i < poly.length; i += 2) path.lineTo(poly[i], poly[i + 1]);
    path.closePath();
  }
  for (const [x, y, r] of discs) {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2);
  }
  return path;
}

/**
 * Umriss eines Stiftstrichs in Seitenkoordinaten: ein Polygon [x,y,x,y,…] und Kreise [[x,y,r],…].
 * Alles zusammen (Füllregel «nonzero») ergibt den Strich. Auch für den Vektor-Export ins PDF.
 */
export function penOutline(s) {
  const c = centerline(s);
  const n = c.length / 3;
  const poly = [];
  const discs = [];
  const disc = (i) => discs.push([c[i * 3], c[i * 3 + 1], c[i * 3 + 2]]);
  if (n === 1) {
    disc(0);
    return { poly, discs };
  }

  // Einheits-Tangente pro Stützpunkt
  const tx = new Float32Array(n);
  const ty = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(n - 1, i + 1);
    let dx = c[i1 * 3] - c[i0 * 3];
    let dy = c[i1 * 3 + 1] - c[i0 * 3 + 1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) {
      dx = i ? tx[i - 1] : 1;
      dy = i ? ty[i - 1] : 0;
    } else {
      dx /= l;
      dy /= l;
    }
    tx[i] = dx;
    ty[i] = dy;
  }

  // Umriss: rechte Kante (Normale (ty, -tx)) hin, linke Kante zurück
  for (let i = 0; i < n; i++) {
    const r = c[i * 3 + 2];
    poly.push(c[i * 3] + r * ty[i], c[i * 3 + 1] - r * tx[i]);
  }
  for (let i = n - 1; i >= 0; i--) {
    const r = c[i * 3 + 2];
    poly.push(c[i * 3] - r * ty[i], c[i * 3 + 1] + r * tx[i]);
  }

  // Runde Enden und Kreise an engen Kehren
  disc(0);
  disc(n - 1);
  for (let i = 1; i < n - 1; i++) {
    const cos = tx[i - 1] * tx[i + 1] + ty[i - 1] * ty[i + 1];
    const step = Math.hypot(c[i * 3 + 3] - c[i * 3 - 3], c[i * 3 + 4] - c[i * 3 - 2]);
    const turn = Math.acos(Math.max(-1, Math.min(1, cos)));
    // Krümmungsradius ≈ Weg / Drehwinkel; kleiner als 1.5 × Strichradius → Kehre
    if (turn > 1e-3 && step / turn < c[i * 3 + 2] * 1.5) disc(i);
  }
  return { poly, discs };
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
  const rr = r + maxWid(s) / 2;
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
