/* Dateien herunterladen und jsPDF bei Bedarf nachladen (aus vendor/, offline verfügbar) */
import { JSPDF_URL } from './config.js';
import { toast } from './ui.js';

// window.claude.use('downloads') gibt es nur in der Claude-Artifact-Vorschau.
// Auf GitHub Pages greift der Fallback über <a download>.
let dlNs = null;
try {
  const u = window.claude && window.claude.use;
  if (u)
    window.claude
      .use('downloads')
      .then((x) => (dlNs = x))
      .catch(() => {});
} catch {}

export async function saveFile(name, blob) {
  if (dlNs) {
    try {
      await dlNs.save({ filename: name, data: blob });
      toast('Gespeichert: ' + name);
    } catch {
      toast('Download abgebrochen');
    }
    return;
  }
  try {
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  } catch {
    toast('Download hier nicht möglich');
  }
}

/**
 * Teilt eine Datei über das Teilen-Menü (iPad: «In Dateien sichern» → iCloud Drive).
 * Ohne Teilen-Menü wird heruntergeladen. Liefert false bei Abbruch oder Fehler.
 */
export async function shareFile(file) {
  if (navigator.canShare && navigator.share) {
    let ok = false;
    try {
      ok = navigator.canShare({ files: [file] });
    } catch {}
    if (ok)
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (e) {
        if (!e || e.name !== 'AbortError') toast('Teilen nicht möglich – bitte nochmals versuchen');
        return false;
      }
  }
  await saveFile(file.name, file);
  return true;
}

let pdfLib = null;

/** Lädt jsPDF einmalig aus `vendor/jspdf/` und liefert `window.jspdf`. */
export function loadJsPdf() {
  if (!pdfLib)
    pdfLib = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = JSPDF_URL;
      s.onload = () => res(window.jspdf);
      s.onerror = () => {
        pdfLib = null;
        rej();
      };
      document.head.appendChild(s);
    });
  return pdfLib;
}
