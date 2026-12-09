/* Gemeinsamer Zustand des Editors */
import { $ } from '../util.js';

/** Scroll-Container und Innenbereich mit den Seiten */
export const sc = $('#sc');
export const inner = $('#inner');

/**
 * pageEls: DOM-Elemente der Seiten (je mit _c = Canvas, _p = Seite, _vis = sichtbar)
 * W/H:     aktuelle Seitengrösse in CSS-Pixeln
 * cur:     Index der aktuellen Seite
 * drawing: laufender Strich bzw. Radiervorgang, sonst null
 */
export const view = { pageEls: [], W: 800, H: 1131, cur: 0, drawing: null };
