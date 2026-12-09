/* Konstanten der App: Seitengrösse, Paletten, Papierarten, Werkzeugstärken */

/** Seitenkoordinaten sind auf 1000 × 1414 normalisiert (A4-Verhältnis). */
export const PW = 1000;
export const PH = 1414;

/** devicePixelRatio wird begrenzt, damit das iPad nicht zu viel Speicher braucht. */
export const MAX_DPR = 2;

export const COVERS = ['#2f5bea', '#1f8a4c', '#d33a2c', '#e08a00', '#8a4fd6', '#2a3038'];
export const INK = ['#1d1d1f', '#2f5bea', '#d33a2c', '#1f8a4c', '#8a4fd6', '#e08a00'];
export const HL = ['#ffe14d', '#7cf0a0', '#ff8fc7', '#7cc8ff', '#ffb347'];

/** Papierarten: Schlüssel → Bezeichnung */
export const TPL = { blank: 'Leer', lined: 'Liniert', grid: 'Kariert', dots: 'Punkte' };

/** Strichstärken pro Werkzeug (je drei Stufen) */
export const SIZES = { pen: [1.8, 3.2, 6], hl: [14, 22, 34], er: [8, 18, 36] };

export const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5, 2];

export const HEX = /^#[0-9a-f]{6}$/i;

/** Maximale Länge des Undo-Stacks */
export const UNDO_MAX = 300;

/** Verzögerung fürs automatische Speichern (ms) */
export const SAVE_DELAY = 400;

export const JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
