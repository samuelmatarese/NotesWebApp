/* Kleine Hilfsfunktionen */
import { MAX_SCALE, MAX_PIXELS } from './config.js';

export const $ = (s) => document.querySelector(s);

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

/** Dateiname aus einem Heft-Titel */
export const fname = (t) => String(t).replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'Heft';

/** «1 Seite» / «3 Seiten» */
export const pages = (n) => `${n} Seite${n === 1 ? '' : 'n'}`;

export const fmtDate = (t) =>
  new Date(t).toLocaleDateString('de-CH', {
    day: 'numeric',
    month: 'short',
    year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });

/**
 * Faktor von CSS-Pixeln zu Canvas-Pixeln für eine Fläche von w × h CSS-Pixeln.
 * Berücksichtigt Pixeldichte und Pinch-Zoom, damit Striche auch vergrössert scharf bleiben.
 */
export function canvasScale(w, h) {
  const zoom = (window.visualViewport && visualViewport.scale) || 1;
  let r = Math.min((devicePixelRatio || 1) * Math.max(1, zoom), MAX_SCALE);
  if (w * h * r * r > MAX_PIXELS) r = Math.sqrt(MAX_PIXELS / (w * h));
  return r;
}
