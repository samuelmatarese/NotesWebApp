/* Glättung der Stifteingabe gegen Zittern: «One Euro Filter» (Casiez et al. 2012)
 * Ein Tiefpass, dessen Grenzfrequenz mit der Geschwindigkeit steigt: Beim langsamen Schreiben
 * (dort zittert die Hand sichtbar) glättet er stark, beim schnellen kaum (keine Verzögerung,
 * Ecken bleiben scharf). Gefiltert wird nur die Lage, den Druck glättet render.js. */
import { SMOOTH, SMOOTH_DCUT } from '../config.js';

const alpha = (fc, dt) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));

/**
 * Filter für einen Strich. `level` = Stufe aus pref.smooth (0 = aus).
 * `f(x, y, t)` mit Seitenkoordinaten und Zeit in ms liefert die geglättete Lage [x, y].
 */
export function makeFilter(level) {
  const cfg = SMOOTH[level];
  if (!cfg || !Number.isFinite(cfg.min) || !Number.isFinite(cfg.beta)) return (x, y) => [x, y];
  let px, py, pt, vx = 0, vy = 0;
  return (x, y, t) => {
    if (px === undefined) {
      px = x;
      py = y;
      pt = t;
      return [x, y];
    }
    // Zeitabstand in s; fehlt er (gleicher Zeitstempel), mit 240 Hz rechnen
    const dt = t > pt ? Math.min(0.1, (t - pt) / 1000) : 1 / 240;
    pt = t;
    // Geschwindigkeit (selbst geglättet) bestimmt die Grenzfrequenz
    const ad = alpha(SMOOTH_DCUT, dt);
    vx += ad * ((x - px) / dt - vx);
    vy += ad * ((y - py) / dt - vy);
    const a = alpha(cfg.min + cfg.beta * Math.hypot(vx, vy), dt);
    px += a * (x - px);
    py += a * (y - py);
    return [px, py];
  };
}
