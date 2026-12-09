/* Einstellungen merken (localStorage «hefte-pref») */
import { INK, HL } from './config.js';

const KEY = 'hefte-pref';

export const pref = {
  tool: 'pen',
  colors: { pen: INK[0], hl: HL[0] },
  size: { pen: 1, hl: 1, er: 1 },
  finger: false,
  zoom: 2,
};

try {
  Object.assign(pref, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {}

export function savePref() {
  try {
    localStorage.setItem(KEY, JSON.stringify(pref));
  } catch {}
}
