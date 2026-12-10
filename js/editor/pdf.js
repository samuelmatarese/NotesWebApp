/* Vektor-Export ins PDF
 *
 * Statt jede Seite als Bild einzubetten (unscharf beim Zoomen), zeichnet `paint()` aus render.js
 * direkt in ein PDF. PdfCtx bildet dafür den kleinen Teil der Canvas-API nach, den render.js
 * braucht (Pfade, Linien, Kreise, Farben, Deckkraft), und übersetzt ihn in jsPDF-Befehle.
 * Stiftstriche kommen als fertiger Umriss über `fillOutline()`, Bilder über `addImg()` (eingebettet wie gespeichert).
 *
 * Marker zeichnet die App mit «multiply». PDF-Deckkraft gibt es in jsPDF, Mischmodi nicht. Da Marker
 * immer unter der Tinte liegen, sieht normale Deckkraft auf weissem Papier gleich aus.
 *
 * Dateigrösse: Koordinaten mit 2 Nachkommastellen (`floatPrecision` in export.js, sonst schreibt
 * jsPDF 16), Umrisse der Stiftstriche vereinfacht (`simplify()`), Bilder neu als JPEG in der Grösse,
 * in der sie auf der Seite stehen (`pdfImages()`).
 */
import { PW, PDF_IMG_DPI, PDF_IMG_QUALITY, PDF_SIMPLIFY } from '../config.js';
import { paint } from './render.js';

/** '#rrggbb' → [r, g, b] (andere Angaben: schwarz) */
function rgb(c) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(c));
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/**
 * Vereinfacht ein Polygon [x,y,x,y,…] (Ramer-Douglas-Peucker): lässt Punkte weg, die weniger als
 * `tol` von der Verbindung ihrer Nachbarn abweichen. Die Striche sind sehr dicht abgetastet
 * (SMOOTH_STEP), das braucht der Bildschirm, im PDF nur Platz.
 */
function simplify(a, tol) {
  const n = a.length / 2;
  if (n < 4) return a;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const ax = a[i * 2];
    const ay = a[i * 2 + 1];
    const dx = a[j * 2] - ax;
    const dy = a[j * 2 + 1] - ay;
    const l2 = dx * dx + dy * dy;
    let best = -1;
    let bi = -1;
    for (let k = i + 1; k < j; k++) {
      const px = a[k * 2] - ax;
      const py = a[k * 2 + 1] - ay;
      // Abstand zur Strecke, nicht zur Geraden: sonst fiele eine Spitze weg, die über ein Ende hinausragt
      const t = l2 > 1e-12 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > best) {
        best = d;
        bi = k;
      }
    }
    if (best > tol) {
      keep[bi] = 1;
      stack.push([i, bi], [bi, j]);
    }
  }
  const out = [];
  for (let k = 0; k < n; k++) if (keep[k]) out.push(a[k * 2], a[k * 2 + 1]);
  return out;
}

/** Lädt ein Bild aus seiner data-URL */
async function decode(src) {
  const el = new Image();
  el.src = src;
  await el.decode();
  return el;
}

/**
 * Bereitet die Bilder der Seiten fürs PDF vor: immer JPEG, höchstens so viele Pixel, wie das Bild
 * auf der Seite bei PDF_IMG_DPI braucht (ein klein gezogenes Foto wird entsprechend kleiner).
 * Nacheinander, damit das iPad nicht alle Bilder gleichzeitig dekodiert.
 * @returns Map Bild → data-URL (JPEG)
 */
export async function pdfImages(pages) {
  const out = new Map();
  const pxPerUnit = ((210 / 25.4) * PDF_IMG_DPI) / PW;
  for (const p of pages)
    for (const im of p.imgs || []) {
      try {
        const el = await decode(im.src);
        const s = Math.min(1, (im.w * pxPerUnit) / el.naturalWidth, (im.h * pxPerUnit) / el.naturalHeight);
        const jpeg = im.src.startsWith('data:image/jpeg');
        if (s > 0.9 && jpeg) {
          out.set(im, im.src); // passt schon: nicht nochmals komprimieren
          continue;
        }
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(el.naturalWidth * s));
        c.height = Math.max(1, Math.round(el.naturalHeight * s));
        const x = c.getContext('2d');
        x.fillStyle = '#fff';
        x.fillRect(0, 0, c.width, c.height);
        x.imageSmoothingQuality = 'high';
        x.drawImage(el, 0, 0, c.width, c.height);
        out.set(im, c.toDataURL('image/jpeg', PDF_IMG_QUALITY));
        c.width = c.height = 0;
      } catch {
        // nicht lesbar: Bild weglassen (export.js meldet es)
        out.set(im, null);
        out.missing = (out.missing || 0) + 1;
      }
    }
  return out;
}

class PdfCtx {
  /**
   * @param doc  jsPDF-Dokument in mm, k = mm pro Seiteneinheit
   * @param imgs vorbereitete Bilder aus pdfImages()
   */
  constructor(doc, k, imgs) {
    this.doc = doc;
    this.k = k;
    this.imgs = imgs;
    this.stack = [];
    this.ops = [];
    Object.assign(this, PdfCtx.defaults());
  }

  static defaults() {
    return {
      strokeStyle: '#000000',
      fillStyle: '#000000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
    };
  }

  save() {
    const d = PdfCtx.defaults();
    this.stack.push(Object.fromEntries(Object.keys(d).map((key) => [key, this[key]])));
  }

  restore() {
    Object.assign(this, this.stack.pop() || {});
  }

  beginPath() {
    this.ops = [];
  }

  moveTo(x, y) {
    this.ops.push(['m', x, y]);
  }

  lineTo(x, y) {
    this.ops.push(['l', x, y]);
  }

  quadraticCurveTo(cx, cy, x, y) {
    this.ops.push(['q', cx, cy, x, y]);
  }

  closePath() {
    this.ops.push(['z']);
  }

  /**
   * Viele gleich grosse Punkte (Punktpapier) als ein Pfad aus Linien der Länge 0 mit runden Enden:
   * PDF zeichnet diese als gefüllte Kreise, braucht aber nur einen Befehl pro Punkt.
   */
  dots(list, r) {
    const { doc, k } = this;
    this.setAlpha();
    doc.setDrawColor(...rgb(this.fillStyle));
    doc.setLineWidth(2 * r * k);
    doc.setLineCap('round');
    for (let i = 0; i < list.length; i += 2) {
      doc.moveTo(list[i] * k, list[i + 1] * k);
      doc.lineTo(list[i] * k, list[i + 1] * k);
    }
    doc.stroke();
  }

  /** Nur ganze Kreise (mehr braucht render.js nicht) */
  arc(x, y, r) {
    this.ops.push(['o', x, y, r]);
  }

  setAlpha() {
    const a = Math.max(0, Math.min(1, this.globalAlpha));
    this.doc.setGState(new this.doc.GState({ opacity: a, 'stroke-opacity': a }));
  }

  /** Pfad (ohne Kreise) an jsPDF übergeben; liefert true, wenn er etwas enthält */
  emitPath() {
    const { doc, k } = this;
    let has = false;
    let px = 0;
    let py = 0;
    for (const o of this.ops) {
      if (o[0] === 'm') {
        doc.moveTo(o[1] * k, o[2] * k);
        [px, py] = [o[1], o[2]];
        has = true;
      } else if (o[0] === 'l') {
        doc.lineTo(o[1] * k, o[2] * k);
        [px, py] = [o[1], o[2]];
      } else if (o[0] === 'q') {
        // Quadratische Kurve als kubische
        const [, cx, cy, x, y] = o;
        doc.curveTo(
          (px + (2 / 3) * (cx - px)) * k,
          (py + (2 / 3) * (cy - py)) * k,
          (x + (2 / 3) * (cx - x)) * k,
          (y + (2 / 3) * (cy - y)) * k,
          x * k,
          y * k,
        );
        [px, py] = [x, y];
      } else if (o[0] === 'z') doc.close();
    }
    return has;
  }

  stroke() {
    const { doc, k } = this;
    this.setAlpha();
    doc.setDrawColor(...rgb(this.strokeStyle));
    doc.setLineWidth(this.lineWidth * k);
    doc.setLineCap(this.lineCap === 'round' ? 'round' : 'butt');
    doc.setLineJoin(this.lineJoin === 'round' ? 'round' : 'miter');
    if (this.emitPath()) doc.stroke();
  }

  fill() {
    const { doc, k } = this;
    this.setAlpha();
    doc.setFillColor(...rgb(this.fillStyle));
    if (this.emitPath()) doc.fill();
    for (const o of this.ops) if (o[0] === 'o') doc.circle(o[1] * k, o[2] * k, o[3] * k, 'F');
  }

  /** Bild als JPEG (aus pdfImages); gleiche Bilder bettet jsPDF dank der ID nur einmal ein */
  addImg(im) {
    const src = this.imgs && this.imgs.has(im) ? this.imgs.get(im) : im.src;
    if (!src) return;
    const k = this.k;
    this.globalAlpha = 1;
    this.setAlpha();
    const fmt = src.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    this.doc.addImage(src, fmt, im.x * k, im.y * k, im.w * k, im.h * k, im.id);
  }

  /** Stiftstrich: Umriss-Polygon und Kreise aus render.js#penOutline */
  fillOutline({ poly, discs }) {
    poly = simplify(poly, PDF_SIMPLIFY);
    this.beginPath();
    if (poly.length) {
      this.moveTo(poly[0], poly[1]);
      for (let i = 2; i < poly.length; i += 2) this.lineTo(poly[i], poly[i + 1]);
      this.closePath();
    }
    for (const [x, y, r] of discs) this.arc(x, y, r);
    this.fill();
  }
}

/** Zeichnet die Seite `p` als Vektorgrafik auf die aktuelle Seite des PDFs (A4, mm) */
export function pdfPage(doc, p, imgs) {
  const x = new PdfCtx(doc, 210 / PW, imgs);
  paint(x, p);
  x.globalAlpha = 1;
  x.setAlpha();
}
