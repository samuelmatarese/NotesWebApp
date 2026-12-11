/* Toast & Dialog (eigene Dialoge statt prompt/confirm) */
import { $, esc } from './util.js';

let toastT = 0;

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), 2400);
}

/**
 * Zeigt einen Dialog und liefert den `v`-Wert des gewählten Buttons
 * (bzw. 'cancel' bei Escape oder Klick daneben).
 * `init` wird nach dem Einsetzen von `html` aufgerufen; ein Textfeld mit `data-nofocus` bekommt
 * nicht automatisch den Fokus (auf dem iPad sonst sofort die Tastatur).
 * @param {{title:string, html?:string, buttons:{v:string,t:string,pri?:boolean,danger?:boolean}[], init?:Function}} opts
 */
export function dialog({ title, html = '', buttons, init }) {
  return new Promise((res) => {
    const s = $('#dlg');
    s.querySelector('h3').textContent = title;
    s.querySelector('.db').innerHTML = html;
    const b = s.querySelector('.btns');
    b.innerHTML = buttons
      .map((x, i) => `<button data-i="${i}" class="${x.pri ? 'pri' : ''} ${x.danger ? 'dan' : ''}">${esc(x.t)}</button>`)
      .join('');
    s.hidden = false;
    if (init) init(); // Ereignisse für Elemente im Inhalt

    const inp = s.querySelector('input[type=text]');
    setTimeout(() => {
      if (inp && !('nofocus' in inp.dataset)) {
        inp.focus();
        inp.select();
      } else b.lastElementChild.focus();
    }, 60);

    const done = (v) => {
      s.hidden = true;
      b.onclick = null;
      s.onkeydown = null;
      s.onclick = null;
      res(v);
    };
    b.onclick = (e) => {
      const t = e.target.closest('button');
      if (t) done(buttons[+t.dataset.i].v);
    };
    s.onclick = (e) => {
      if (e.target === s) done('cancel');
    };
    s.onkeydown = (e) => {
      if (e.key === 'Escape') done('cancel');
      if (e.key === 'Enter' && inp) {
        e.preventDefault();
        done((buttons.find((x) => x.pri) || {}).v || 'ok');
      }
    };
  });
}

export const dialogOpen = () => !$('#dlg').hidden;
