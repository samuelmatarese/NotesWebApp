/* Einstellungen merken (localStorage «hefte-pref») */
import { INK, HL, HEX, SIZES, WIDTH_RANGE, CUSTOM_MAX, ZOOMS } from './config.js';

const KEY = 'hefte-pref';

export const pref = {
  tool: 'pen',
  colors: { pen: INK[0], hl: HL[0] },
  /** Strichstärke pro Werkzeug in Seiteneinheiten (frei über den Schieberegler) */
  width: { pen: SIZES.pen[1], hl: SIZES.hl[1], er: SIZES.er[1] },
  /** Eigene Farben pro Werkzeug (aus dem Farbrad) */
  custom: { pen: [], hl: [] },
  finger: false,
  zoom: 2,
};

/** Stärke auf den erlaubten Bereich und die Schrittweite des Reglers bringen */
export function clampWidth(t, w) {
  const [min, max, step] = WIDTH_RANGE[t];
  const v = Math.min(max, Math.max(min, +w || min));
  return +(Math.round(v / step) * step).toFixed(2);
}

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  if (saved && typeof saved === 'object') {
    if (['pen', 'hl', 'er'].includes(saved.tool)) pref.tool = saved.tool;
    if (typeof saved.finger === 'boolean') pref.finger = saved.finger;
    if (Number.isInteger(saved.zoom) && ZOOMS[saved.zoom] !== undefined) pref.zoom = saved.zoom;
    for (const t of ['pen', 'hl']) {
      if (Array.isArray(saved.custom?.[t]))
        pref.custom[t] = [...new Set(saved.custom[t].filter((c) => HEX.test(c)).map((c) => c.toLowerCase()))].slice(-CUSTOM_MAX);
      if (HEX.test(saved.colors?.[t])) pref.colors[t] = saved.colors[t];
    }
    for (const t of ['pen', 'hl', 'er']) {
      if (Number.isFinite(saved.width?.[t])) pref.width[t] = clampWidth(t, saved.width[t]);
      // ältere Version: nur eine der drei Stufen (pref.size) gespeichert
      else if (SIZES[t][saved.size?.[t]] !== undefined) pref.width[t] = SIZES[t][saved.size[t]];
    }
  }
} catch {}

export function savePref() {
  try {
    localStorage.setItem(KEY, JSON.stringify(pref));
  } catch {}
}
