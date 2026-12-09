/* Eigene Farben (Farbrad) und freie Strichstärke (Schieberegler) */
import { PW, INK, HL, HEX, CUSTOM_MAX, WIDTH_RANGE } from '../config.js';
import { $ } from '../util.js';
import { pref, savePref, clampWidth, inkTool } from '../prefs.js';
import { toast } from '../ui.js';
import { view } from './view.js';
import { drawStroke } from './render.js';
import { renderTools, closeMenu } from './toolbar.js';

/* ---------- Farben umrechnen ---------- */

const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');

/** h in Grad (0–360), s und v 0–1 → [r, g, b] 0–255 */
function hsv2rgb(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)].map((x) => Math.round(x * 255));
}

function rgb2hsv([r, g, b]) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}

/* ---------- Farbrad ---------- */

let hsv = [0, 0, 0];
let edit = null; // { t: 'pen'|'hl', i: Index der eigenen Farbe oder -1 für eine neue }
let wheelDone = false;

const curHex = () => rgb2hex(hsv2rgb(...hsv));

/** Zeichnet das Rad (Farbton im Kreis, Sättigung nach aussen) einmal in voller Helligkeit.
 *  Die Helligkeit zeigt eine schwarze Ebene darüber (#wheelDim), das Rad selbst bleibt. */
function drawWheel() {
  $('#wheelDim').style.opacity = 1 - hsv[2];
  if (wheelDone) return;
  wheelDone = true;
  const cv = $('#wheel');
  const n = cv.width;
  const R = n / 2;
  const x = cv.getContext('2d');
  const img = x.createImageData(n, n);
  const d = img.data;
  for (let py = 0; py < n; py++)
    for (let px = 0; px < n; px++) {
      const dx = px + 0.5 - R;
      const dy = py + 0.5 - R;
      const dist = Math.hypot(dx, dy);
      const a = Math.min(1, Math.max(0, R - dist)); // weicher Rand
      if (!a) continue;
      const [r, g, b] = hsv2rgb(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, Math.min(1, dist / R), 1);
      const o = (py * n + px) * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = a * 255;
    }
  x.putImageData(img, 0, 0);
}

function showColor(fromHex) {
  drawWheel();
  const c = curHex();
  const a = (hsv[0] * Math.PI) / 180;
  const dot = $('#wheelDot');
  dot.style.left = 50 + Math.cos(a) * hsv[1] * 50 + '%';
  dot.style.top = 50 + Math.sin(a) * hsv[1] * 50 + '%';
  dot.style.background = c;
  $('#pkPrev').style.background = c;
  const r = $('#valR');
  r.value = Math.round(hsv[2] * 100);
  r.style.setProperty('--full', rgb2hex(hsv2rgb(hsv[0], hsv[1], 1)));
  if (!fromHex) $('#hexIn').value = c;
}

function pickAt(e) {
  const r = $('#wheel').getBoundingClientRect();
  const dx = e.clientX - (r.left + r.width / 2);
  const dy = e.clientY - (r.top + r.height / 2);
  hsv[0] = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  hsv[1] = Math.min(1, Math.hypot(dx, dy) / (r.width / 2));
  // Bei (fast) Schwarz wäre die Wahl des Farbtons unsichtbar: dann Helligkeit hochsetzen
  if (hsv[2] < 0.1) hsv[2] = 1;
  showColor();
}

/** Popover an einem Button der Werkzeugleiste ausrichten */
function place(pop, anchor) {
  closeMenu();
  pop.hidden = false;
  const tb = $('.tb').getBoundingClientRect();
  const a = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  const left = Math.min(tb.width - w - 10, Math.max(10, a.left + a.width / 2 - w / 2 - tb.left));
  pop.style.left = left + 'px';
}

/** Farbrad öffnen: für eine neue eigene Farbe (i = -1) oder zum Ändern der eigenen Farbe i */
export function openColor(anchor, t, i) {
  edit = { t, i };
  hsv = rgb2hsv(hex2rgb(i >= 0 ? pref.custom[t][i] : pref.colors[t]));
  $('#pkTitle').textContent = i >= 0 ? 'Eigene Farbe ändern' : 'Eigene Farbe';
  $('#pkDel').hidden = i < 0;
  place($('#colPop'), anchor);
  showColor();
}

function saveColor() {
  const { t, i } = edit;
  const c = curHex();
  const list = pref.custom[t];
  const preset = (t === 'hl' ? HL : INK).includes(c);
  const first = !list.length;
  if (i >= 0) {
    list.splice(i, 1);
    if (!preset && !list.includes(c)) list.splice(i, 0, c);
  } else if (!preset && !list.includes(c)) {
    list.push(c);
    if (list.length > CUSTOM_MAX) list.shift();
  }
  pref.colors[t] = c;
  savePref();
  renderTools();
  closeMenu();
  if (first && list.length) toast('Eigene Farbe gespeichert – nochmals antippen zum Ändern');
}

function deleteColor() {
  const { t, i } = edit;
  const [c] = pref.custom[t].splice(i, 1);
  if (pref.colors[t] === c) pref.colors[t] = (t === 'hl' ? HL : INK)[0];
  savePref();
  renderTools();
  closeMenu();
}

/* ---------- Stärke ---------- */

/** Schieberegler für die Stärke des aktuellen Werkzeugs öffnen */
export function openSize(anchor) {
  const t = inkTool();
  const [min, max, step] = WIDTH_RANGE[t];
  const r = $('#wR');
  Object.assign(r, { min, max, step });
  r.value = pref.width[t];
  $('#wTitle').textContent = { pen: 'Stärke · Stift', hl: 'Stärke · Marker', er: 'Grösse · Radierer' }[t];
  place($('#sizePop'), anchor);
  showSize();
}

/** Wert und Vorschau in der Grösse, wie der Strich auf der Seite erscheint */
export function showSize() {
  if ($('#sizePop').hidden) return;
  const t = inkTool();
  const w = pref.width[t];
  $('#wR').value = w;
  $('#wv').textContent = w.toLocaleString('de-CH');
  const cv = $('#wPrev');
  const maxW = t === 'er' ? 2 * WIDTH_RANGE.er[1] : WIDTH_RANGE[t][1] * 1.45;
  // Bildschirm-Pixel pro Seiteneinheit wie auf der Seite; nur bei starkem Zoom verkleinert, damit alles Platz hat
  const k = Math.min((view.W || PW) / PW, 174 / maxW);
  const cssW = cv.clientWidth || 280;
  const cssH = Math.round(Math.min(190, Math.max(64, maxW * k + 16)));
  const dpr = Math.min(3, devicePixelRatio || 1);
  cv.style.height = cssH + 'px';
  cv.width = Math.round(cssW * dpr);
  cv.height = Math.round(cssH * dpr);
  const x = cv.getContext('2d');
  x.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
  const uw = cssW / k;
  const uh = cssH / k;
  if (t === 'er') {
    x.strokeStyle = 'rgba(60,60,70,.7)';
    x.fillStyle = 'rgba(60,60,70,.08)';
    x.lineWidth = 1.5 / k;
    x.beginPath();
    x.arc(uw / 2, uh / 2, w, 0, 7);
    x.fill();
    x.stroke();
    return;
  }
  // Wellenlinie; beim Stift mit wechselndem Druck wie beim Schreiben
  const pad = Math.max(w, 12 / k);
  const amp = Math.max(0, uh / 2 - pad - (t === 'pen' ? w * 0.75 : w / 2));
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const f = i / 48;
    pts.push(pad + f * (uw - 2 * pad), uh / 2 + Math.sin(f * Math.PI * 2) * Math.min(amp, 14 / k), 0.25 + 0.55 * Math.sin(f * Math.PI));
  }
  drawStroke(x, { t, c: pref.colors[t], w, pts });
}

export function initPicker() {
  const wheel = $('#wheel');
  wheel.addEventListener('pointerdown', (e) => {
    wheel.setPointerCapture(e.pointerId);
    pickAt(e);
  });
  wheel.addEventListener('pointermove', (e) => {
    if (wheel.hasPointerCapture(e.pointerId)) pickAt(e);
  });
  $('#valR').oninput = (e) => {
    hsv[2] = e.target.value / 100;
    showColor();
  };
  $('#hexIn').oninput = (e) => {
    let v = e.target.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (HEX.test(v)) {
      hsv = rgb2hsv(hex2rgb(v.toLowerCase()));
      showColor(true);
    }
  };
  $('#hexIn').onblur = () => ($('#hexIn').value = curHex());
  $('#hexIn').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveColor();
    } else if (e.key === 'Escape') closeMenu();
  };
  $('#pkOk').onclick = saveColor;
  $('#pkDel').onclick = deleteColor;

  $('#wR').oninput = (e) => {
    pref.width[inkTool()] = clampWidth(inkTool(), e.target.value);
    savePref();
    renderTools();
    showSize();
  };
}
