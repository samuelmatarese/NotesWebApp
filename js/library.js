/* Bibliothek: Hefte anzeigen, anlegen, umbenennen, löschen, Sicherung laden */
import { COVERS, TPL, BACKUP_EVERY_DAYS, BACKUP_SNOOZE_DAYS, STORAGE_WARN } from './config.js';
import { $, esc, fmtDate, pages } from './util.js';
import { state, persisting, dbPut, dbDel, flush, loadPages, release, pageCount, hasPages } from './store.js';
import { dialog, toast } from './ui.js';
import { makeBook, readBackup, toBackupAll } from './model.js';
import { shareFile } from './files.js';
import { pdfToPages } from './pdfimport.js';
import { openBook } from './editor/editor.js';

export function renderLib() {
  const list = [...state.books].sort((a, b) => b.updated - a.updated);
  $('#grid').innerHTML =
    `<div class="book"><button class="cover new" data-new><span><svg class="i"><use href="#i-plus"/></svg>Neues Heft</span></button></div>` +
    list
      .map(
        (b) => `<div class="book"><button class="cover" style="--c:${esc(b.color)}" data-open="${esc(b.id)}" aria-label="${esc(b.title)} öffnen"><span class="lbl">${esc(b.title)}</span></button>
  <div class="meta"><span><b>${esc(b.title)}</b><small>${pages(pageCount(b))} · ${esc(fmtDate(b.updated))}</small></span>
  <button class="ic" data-more="${esc(b.id)}" aria-label="Optionen für ${esc(b.title)}"><svg class="i"><use href="#i-more"/></svg></button></div></div>`,
      )
      .join('');
  if (state.noDB)
    $('#libNote').textContent =
      'Speichern ist in diesem Browser nicht verfügbar: Hefte gehen beim Schliessen verloren. Sichere sie mit «Alle sichern».';
  renderHint();
  renderStorage();
}

/* ---------- Speicheranzeige ---------- */

/** Bytes als «12.3 MB» bzw. «4.2 GB» */
function fmtBytes(n) {
  const u = ['KB', 'MB', 'GB', 'TB'];
  let i = 0;
  n /= 1024;
  while (n >= 1000 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toLocaleString('de-CH', { maximumFractionDigits: n < 10 ? 1 : 0 })} ${u[i]}`;
}

let stoSeq = 0;
/** Belegter und freier Speicher (navigator.storage.estimate) und ob die Daten dauerhaft gespeichert sind */
export async function renderStorage() {
  const el = $('#stoNote');
  const st = navigator.storage;
  if (state.noDB || !st || !st.estimate) return void (el.hidden = true);
  const seq = ++stoSeq;
  const persisted = async () => {
    try {
      await persisting;
      return st.persisted ? await st.persisted() : null;
    } catch {
      return null;
    }
  };
  let est, per;
  try {
    [est, per] = await Promise.all([st.estimate(), persisted()]);
  } catch {
    return void (el.hidden = true);
  }
  if (seq !== stoSeq) return; // inzwischen neu aufgerufen
  const used = +est.usage || 0;
  const quota = +est.quota || 0;
  let t = `Speicher: ${fmtBytes(used)} belegt`;
  if (quota > used) t += ` · ${fmtBytes(quota - used)} frei`;
  const full = quota > 0 && used / quota > STORAGE_WARN;
  if (full)
    t +=
      ' – der Speicher ist fast voll. Sichere deine Hefte und lösche nicht mehr benötigte.' +
      (per === false ? ' Die Daten sind nicht dauerhaft zugesichert: Das System kann sie bei Speichermangel löschen.' : '');
  else if (per === true) t += ' · dauerhaft gespeichert ✓';
  else if (per === false) t += ' · nicht dauerhaft zugesichert: Bei Speichermangel kann das System die Daten löschen. Sichere regelmässig.';
  el.textContent = t;
  el.classList.toggle('warn', full);
  el.hidden = false;
}

/* ---------- Gesamtsicherung und Erinnerung ---------- */

const BAK_KEY = 'hefte-backup';
const DAY = 864e5;
const hefte = (n) => `${n} Heft${n === 1 ? '' : 'e'}`;

/** { at: Zeitpunkt der letzten Gesamtsicherung, snooze: Erinnerung erst ab diesem Zeitpunkt } */
function getBak() {
  try {
    const j = JSON.parse(localStorage.getItem(BAK_KEY) || '{}');
    return { at: +j.at || 0, snooze: +j.snooze || 0 };
  } catch {
    return { at: 0, snooze: 0 };
  }
}

function setBak(v) {
  try {
    localStorage.setItem(BAK_KEY, JSON.stringify({ ...getBak(), ...v }));
  } catch {}
}

/** Hinweis «Sicherung fällig»: Änderungen seit der letzten Sicherung und diese länger als BACKUP_EVERY_DAYS her */
function renderHint() {
  const { at, snooze } = getBak();
  const now = Date.now();
  const changed = at
    ? state.books.some((b) => b.updated > at)
    : state.books.some(hasPages);
  const due = changed && now - at > BACKUP_EVERY_DAYS * DAY && now >= snooze;
  const h = $('#bakHint');
  h.hidden = !due;
  if (!due) return;
  const d = Math.floor((now - at) / DAY);
  $('#bakTxt').textContent = at
    ? `Letzte Sicherung vor ${d} Tagen. Seither hast du Hefte geändert.`
    : 'Deine Hefte sind noch nicht gesichert.';
}

/** Alle Hefte als eine Datei sichern (Teilen-Menü oder Download) */
async function backupAll() {
  if (!state.books.length) return toast('Noch keine Hefte zum Sichern');
  flush();
  const d = new Date();
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
  // Seiten aller Hefte laden (die Bibliothek hält nur die Angaben), danach wieder freigeben
  const books = [...state.books];
  let text;
  try {
    for (const b of books) await loadPages(b);
    text = toBackupAll(books);
  } catch {
    return toast('Sicherung fehlgeschlagen: Hefte konnten nicht gelesen werden');
  } finally {
    books.forEach(release);
  }
  const file = new File([text], `Hefte-Sicherung ${day}.json`, { type: 'application/json' });
  if (!(await shareFile(file))) return;
  setBak({ at: Date.now(), snooze: 0 });
  toast('Gesichert: ' + hefte(state.books.length));
  renderHint();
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
      html: `<p>Das Heft mit ${pages(pageCount(b))} wird endgültig gelöscht.</p>`,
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
  let r;
  try {
    r = readBackup(await f.text());
  } catch {
    return toast('Diese Datei ist keine gültige Heft-Sicherung');
  }
  // Hefte aus einer Gesamtsicherung behalten ihre ID: vorhandene nicht doppelt anlegen
  const added = [];
  const newer = [];
  let same = 0;
  for (const b of r.books) {
    const loc = state.books.find((x) => x.id === b.id);
    if (!loc) added.push(b);
    else if (loc.updated >= b.updated) same++;
    else newer.push([loc, b]);
  }
  let replace = false;
  if (newer.length)
    replace =
      (await dialog({
        title: 'Neuere Version in der Sicherung',
        html: `<p>${newer.length === 1 ? `«${esc(newer[0][1].title)}» ist` : `${hefte(newer.length)} sind`} in der Sicherung neuer als hier auf dem Gerät. Durch die Version aus der Sicherung ersetzen?</p>`,
        buttons: [
          { v: 'keep', t: 'Behalten' },
          { v: 'ok', t: 'Ersetzen', pri: true },
        ],
      })) === 'ok';
  for (const b of added) {
    state.books.push(b);
    if (await dbPut(b)) release(b);
  }
  if (replace)
    for (const [loc, b] of newer) {
      state.books[state.books.indexOf(loc)] = b;
      if (await dbPut(b)) release(b); // entfernt auch die Seiten der alten Version
    }
  // Was aus einer Gesamtsicherung stammt, ist gesichert
  if (r.all && r.at > getBak().at) setBak({ at: Math.min(r.at, Date.now()) });
  renderLib();
  if (!r.all) return toast('Geladen: ' + r.books[0].title);
  const msg = [];
  if (added.length) msg.push(hefte(added.length) + ' geladen');
  if (replace && newer.length) msg.push(newer.length + ' ersetzt');
  const kept = same + (replace ? 0 : newer.length);
  if (kept) msg.push(kept + ' schon vorhanden');
  toast(msg.join(', ') || 'Nichts zu laden');
}

/** PDF als neues Heft: jede PDF-Seite wird zum Hintergrund einer Heftseite */
let importing = false;
async function importPdf(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || importing) return;
  importing = true;
  try {
    const pages = await pdfToPages(f);
    if (!pages) return;
    const title = (f.name.replace(/\.pdf$/i, '').trim() || 'PDF').slice(0, 80);
    const b = makeBook(title, COVERS[state.books.length % COVERS.length], 'blank');
    b.pages = pages;
    state.books.push(b);
    if (await dbPut(b)) release(b);
    renderLib();
    toast(`Importiert: ${title} (${pages.length === 1 ? '1 Seite' : pages.length + ' Seiten'})`);
  } catch (err) {
    toast(
      err && err.name === 'PasswordException'
        ? 'Das PDF ist mit einem Passwort geschützt'
        : 'Das PDF konnte nicht gelesen werden',
    );
  } finally {
    importing = false;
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
  $('#pdfBtn').onclick = () => $('#pdfFile').click();
  $('#pdfFile').onchange = importPdf;
  $('#bakBtn').onclick = backupAll;
  $('#bakNow').onclick = backupAll;
  $('#bakLater').onclick = () => {
    setBak({ snooze: Date.now() + BACKUP_SNOOZE_DAYS * DAY });
    renderHint();
  };
}
