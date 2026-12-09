/* Bibliothek: Hefte anzeigen, anlegen, umbenennen, löschen, Sicherung laden */
import { COVERS, TPL } from './config.js';
import { $, esc, fmtDate, pages } from './util.js';
import { state, dbPut, dbDel } from './store.js';
import { dialog, toast } from './ui.js';
import { makeBook, fromBackup } from './model.js';
import { openBook } from './editor/editor.js';

export function renderLib() {
  const list = [...state.books].sort((a, b) => b.updated - a.updated);
  $('#grid').innerHTML =
    `<div class="book"><button class="cover new" data-new><span><svg class="i"><use href="#i-plus"/></svg>Neues Heft</span></button></div>` +
    list
      .map(
        (b) => `<div class="book"><button class="cover" style="--c:${esc(b.color)}" data-open="${esc(b.id)}" aria-label="${esc(b.title)} öffnen"><span class="lbl">${esc(b.title)}</span></button>
  <div class="meta"><span><b>${esc(b.title)}</b><small>${pages(b.pages.length)} · ${esc(fmtDate(b.updated))}</small></span>
  <button class="ic" data-more="${esc(b.id)}" aria-label="Optionen für ${esc(b.title)}"><svg class="i"><use href="#i-more"/></svg></button></div></div>`,
      )
      .join('');
  if (state.noDB)
    $('#libNote').textContent =
      'Speichern ist in diesem Browser nicht verfügbar: Hefte gehen beim Schliessen verloren. Nutze die Sicherung im Heft unter ⋯.';
}

async function newBook() {
  const v = await dialog({
    title: 'Neues Heft',
    html: `<label class="fl">Titel<input id="nT" type="text" value="Neues Heft" maxlength="80"></label>
  <div class="fl">Umschlag<div class="cc">${COVERS.map((c, i) => `<label><input type="radio" name="nc" value="${c}" ${i ? '' : 'checked'} aria-label="Farbe ${i + 1}"><i style="--c:${c}"></i></label>`).join('')}</div></div>
  <div class="fl">Papier<div class="seg">${Object.entries(TPL).map(([k, t]) => `<label><input type="radio" name="nt" value="${k}" ${k === 'lined' ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>`,
    buttons: [
      { v: 'cancel', t: 'Abbrechen' },
      { v: 'ok', t: 'Erstellen', pri: true },
    ],
  });
  if (v !== 'ok') return;
  const b = makeBook(
    ($('#nT').value.trim() || 'Neues Heft').slice(0, 80),
    $('input[name=nc]:checked').value,
    $('input[name=nt]:checked').value,
  );
  state.books.push(b);
  await dbPut(b);
  openBook(b.id);
}

async function bookMore(id) {
  const b = state.books.find((x) => x.id === id);
  if (!b) return;
  const v = await dialog({
    title: 'Heft bearbeiten',
    html: `<label class="fl">Titel<input id="rn" type="text" value="${esc(b.title)}" maxlength="80"></label>`,
    buttons: [
      { v: 'del', t: 'Löschen', danger: true },
      { v: 'cancel', t: 'Abbrechen' },
      { v: 'ok', t: 'Sichern', pri: true },
    ],
  });
  if (v === 'ok') {
    b.title = ($('#rn').value.trim() || b.title).slice(0, 80);
    b.updated = Date.now();
    await dbPut(b);
    renderLib();
  }
  if (v === 'del') {
    const c = await dialog({
      title: `«${b.title}» löschen?`,
      html: `<p>Das Heft mit ${pages(b.pages.length)} wird endgültig gelöscht.</p>`,
      buttons: [
        { v: 'cancel', t: 'Abbrechen' },
        { v: 'ok', t: 'Löschen', pri: true },
      ],
    });
    if (c === 'ok') {
      state.books = state.books.filter((x) => x !== b);
      await dbDel(b.id);
      renderLib();
    }
  }
}

async function importBackup(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const b = fromBackup(await f.text());
    state.books.push(b);
    await dbPut(b);
    renderLib();
    toast('Geladen: ' + b.title);
  } catch {
    toast('Diese Datei ist keine gültige Heft-Sicherung');
  }
}

export function initLibrary() {
  $('#grid').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.new !== undefined) newBook();
    else if (t.dataset.open) openBook(t.dataset.open);
    else if (t.dataset.more) bookMore(t.dataset.more);
  });
  $('#newBtn').onclick = newBook;
  $('#impBtn').onclick = () => $('#impFile').click();
  $('#impFile').onchange = importBackup;
}
