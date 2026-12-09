/* Geometrische Formen: Gerade, Dreieck, Viereck, Kreis/Ellipse
 *
 * Formen werden als gewöhnliche Stiftstriche gespeichert (gleichmässiger Druck), damit sich am
 * Datenmodell nichts ändert und Radierer, Undo und Export ohne Weiteres funktionieren.
 * Die Stiftform glättet mit Quadratkurven über Mittelpunkte. Damit Ecken spitz bleiben, steht jeder
 * Eckpunkt doppelt in der Punktliste: Die Kurve läuft dann genau durch die Ecke.
 */

/** Druck für Formen (gleichmässige Breite) */
const P = 0.5;
/** Abstand der Stützpunkte auf Kanten und Bögen (Seiteneinheiten) */
const STEP = 6;
/** Kleinere Striche (Seiteneinheiten, Diagonale bzw. Länge) bleiben Handschrift, z. B. ein «o» */
const MIN_SIZE = 40;
/** Geraden rasten auf 0°, 45°, 90° … ein, wenn sie so nah dran sind (Grad) */
const SNAP_DEG = 4;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Polygon (Ecken [[x,y],…]) als Punktliste; geschlossen kehrt es zum ersten Punkt zurück */
function polyPts(vs, closed) {
  const list = closed ? [...vs, vs[0]] : vs;
  const out = [];
  for (let i = 0; i < list.length - 1; i++) {
    const [x0, y0] = list[i];
    const [x1, y1] = list[i + 1];
    out.push(x0, y0, P, x0, y0, P); // Ecke doppelt
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / STEP));
    for (let k = 1; k < n; k++) out.push(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, P);
  }
  const [xe, ye] = list[list.length - 1];
  out.push(xe, ye, P, xe, ye, P);
  return out;
}

/** Ellipse um (cx, cy) mit den Halbachsen rx, ry */
function ellipsePts(cx, cy, rx, ry) {
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(48, Math.ceil(per / STEP));
  const out = [];
  // Start oben, damit der Übergang am Ende der Linie nicht auffällt
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    out.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, P);
  }
  return out;
}

/** Endpunkt einer Geraden auf 0°/45°/90° … einrasten, wenn der Winkel nahe dran ist */
function snapLine(a, b) {
  const len = dist(a, b);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const step = Math.PI / 4;
  const near = Math.round(ang / step) * step;
  if (Math.abs(ang - near) > (SNAP_DEG * Math.PI) / 180) return b;
  return [a[0] + Math.cos(near) * len, a[1] + Math.sin(near) * len];
}

/** Ellipse im Rechteck; fast quadratisch wird ein Kreis */
function boxEllipse(x0, y0, x1, y1) {
  let rx = Math.abs(x1 - x0) / 2;
  let ry = Math.abs(y1 - y0) / 2;
  if (Math.min(rx, ry) / Math.max(rx, ry, 1e-6) > 0.88) rx = ry = (rx + ry) / 2;
  return ellipsePts((x0 + x1) / 2, (y0 + y1) / 2, rx, ry);
}

/**
 * Formen-Werkzeug: Form vom Startpunkt a bis zum aktuellen Punkt b (Seitenkoordinaten).
 * Gerade von a nach b; die anderen Formen füllen das Rechteck zwischen a und b.
 */
export function shapePts(kind, a, b) {
  const [x0, y0] = a;
  const [x1, y1] = b;
  if (kind === 'line') return polyPts([a, snapLine(a, b)], false);
  if (kind === 'rect')
    return polyPts(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      true,
    );
  if (kind === 'tri')
    // Spitze auf der Seite des Startpunkts: nach oben gezogen zeigt sie nach unten
    return polyPts(
      [
        [(x0 + x1) / 2, y0],
        [x1, y1],
        [x0, y1],
      ],
      true,
    );
  return boxEllipse(x0, y0, x1, y1);
}

/* ---------- Erkennen einer freihändig gezeichneten Form ---------- */

/** Abstand eines Punkts zur Strecke a–b */
function segDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Ramer–Douglas–Peucker: wichtige Eckpunkte einer Linie */
function rdp(pts, eps) {
  if (pts.length < 3) return pts.slice();
  let best = 0;
  let idx = 0;
  const a = pts[0];
  const b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i], a, b);
    if (d > best) {
      best = d;
      idx = i;
    }
  }
  if (best <= eps) return [a, b];
  return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
}

/** Ecken eines geschlossenen Polygons entfernen, an denen die Linie fast gerade weiterläuft */
function dropStraight(vs, minTurnDeg) {
  let changed = true;
  while (changed && vs.length > 3) {
    changed = false;
    for (let i = 0; i < vs.length; i++) {
      const p = vs[(i - 1 + vs.length) % vs.length];
      const c = vs[i];
      const n = vs[(i + 1) % vs.length];
      const a1 = Math.atan2(c[1] - p[1], c[0] - p[0]);
      const a2 = Math.atan2(n[1] - c[1], n[0] - c[0]);
      let turn = Math.abs(a2 - a1);
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (turn < (minTurnDeg * Math.PI) / 180) {
        vs.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return vs;
}

/**
 * Erkennt in einem Stiftstrich (Punktliste [x,y,druck,…]) eine Gerade, ein Dreieck, ein Viereck
 * oder einen Kreis bzw. eine Ellipse und liefert die saubere Form als Punktliste, sonst null.
 */
export function recognize(arr) {
  const pts = [];
  for (let i = 0; i < arr.length; i += 3) pts.push([arr[i], arr[i + 1]]);
  if (pts.length < 4) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const D = Math.hypot(maxX - minX, maxY - minY);
  if (D < MIN_SIZE) return null;
  const A = pts[0];
  const B = pts[pts.length - 1];
  const gap = dist(A, B);

  // Gerade: alle Punkte nahe der Verbindung von Anfang und Ende
  if (gap > 0.8 * D) {
    let worst = 0;
    for (const p of pts) worst = Math.max(worst, segDist(p, A, B));
    return worst < Math.max(3, 0.05 * gap) ? polyPts([A, snapLine(A, B)], false) : null;
  }

  // Sonst nur geschlossene Formen: Ende nahe beim Anfang
  if (gap > 0.3 * D) return null;

  // Polygon: Eckpunkte suchen, fast gerade Ecken entfernen
  let vs = rdp(pts, 0.05 * D);
  if (vs.length > 1 && dist(vs[0], vs[vs.length - 1]) < 0.3 * D) vs.pop();
  vs = dropStraight(vs, 28);
  if (vs.length === 3 || vs.length === 4) {
    let err = 0;
    for (const p of pts) {
      let d = Infinity;
      for (let i = 0; i < vs.length; i++) d = Math.min(d, segDist(p, vs[i], vs[(i + 1) % vs.length]));
      err += d;
    }
    if (err / pts.length < 0.04 * D) {
      if (vs.length === 4) {
        // fast achsparallel: exaktes Rechteck
        const axis = vs.every((v, i) => {
          const n = vs[(i + 1) % 4];
          const a = Math.abs(Math.atan2(n[1] - v[1], n[0] - v[0])) % (Math.PI / 2);
          return Math.min(a, Math.PI / 2 - a) < (10 * Math.PI) / 180;
        });
        if (axis) {
          const xs = vs.map((v) => v[0]).sort((a, b) => a - b);
          const ys = vs.map((v) => v[1]).sort((a, b) => a - b);
          const l = (xs[0] + xs[1]) / 2;
          const r = (xs[2] + xs[3]) / 2;
          const t = (ys[0] + ys[1]) / 2;
          const b = (ys[2] + ys[3]) / 2;
          return polyPts(
            [
              [l, t],
              [r, t],
              [r, b],
              [l, b],
            ],
            true,
          );
        }
      }
      return polyPts(vs, true);
    }
  }

  // Kreis/Ellipse (achsparallel) im umgebenden Rechteck
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = (maxX - minX) / 2;
  const ry = (maxY - minY) / 2;
  if (Math.min(rx, ry) < 8) return null;
  let e = 0;
  for (const [x, y] of pts) e += Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1);
  return e / pts.length < 0.1 ? boxEllipse(minX, minY, maxX, maxY) : null;
}
