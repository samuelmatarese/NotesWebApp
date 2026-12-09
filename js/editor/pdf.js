/* Vektor-Export ins PDF
 *
 * Statt jede Seite als Bild einzubetten (unscharf beim Zoomen), zeichnet `paint()` aus render.js
 * direkt in ein PDF. PdfCtx bildet dafür den kleinen Teil der Canvas-API nach, den render.js
 * braucht (Pfade, Linien, Kreise, Farben, Deckkraft), und übersetzt ihn in jsPDF-Befehle.
 * Stiftstriche kommen als fertiger Umriss über `fillOutline()`, Bilder über `addImg()` (eingebettet wie gespeichert).
 *
 * Marker zeichnet die App mit «multiply». PDF-Deckkraft gibt es in jsPDF, Mischmodi nicht. Da Marker
 * immer unter der Tinte liegen, sieht normale Deckkraft auf weissem Papier gleich aus.
 */
import { PW } from '../config.js';
import { paint } from './render.js';

/** '#rrggbb' → [r, g, b] (andere Angaben: schwarz) */
function rgb(c) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(c));
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

class PdfCtx {
  /** @param doc jsPDF-Dokument in mm, k = mm pro Seiteneinheit */
  constructor(doc, k) {
    this.doc = doc;
    this.k = k;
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

  /** Bild (data-URL, JPEG oder PNG); gleiche Bilder bettet jsPDF dank der ID nur einmal ein */
  addImg(im) {
    const k = this.k;
    this.globalAlpha = 1;
    this.setAlpha();
    const fmt = im.src.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    this.doc.addImage(im.src, fmt, im.x * k, im.y * k, im.w * k, im.h * k, im.id);
  }

  /** Stiftstrich: Umriss-Polygon und Kreise aus render.js#penOutline */
  fillOutline({ poly, discs }) {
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
export function pdfPage(doc, p) {
  const x = new PdfCtx(doc, 210 / PW);
  paint(x, p);
  x.globalAlpha = 1;
  x.setAlpha();
}
