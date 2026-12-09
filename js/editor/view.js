/* Gemeinsamer Zustand des Editors */
import { $ } from '../util.js';

/** Scroll-Container und Innenbereich mit den Seiten */
export const sc = $('#sc');
export const inner = $('#inner');

/**
 * pageEls: DOM-Elemente der Seiten (je mit _c = Canvas, _p = Seite, _s = Slot, _vis = sichtbar)
 * addSlot: Slot «Seite hinzufügen» nach der letzten Seite
 * W/H:     aktuelle Seitengrösse in CSS-Pixeln
 * slotW:   Breite eines Slots (eine Seite beim horizontalen Blättern)
 * cur:     Index der aktuellen Seite
 * shown:   Seite, bei der das Blättern zuletzt zur Ruhe kam (für den Sprung an den Seitenanfang)
 * drawing: laufender Strich bzw. Radiervorgang, sonst null
 */
export const view = {
  pageEls: [],
  addSlot: null,
  W: 800,
  H: 1131,
  slotW: 800,
  cur: 0,
  shown: 0,
  drawing: null,
};
