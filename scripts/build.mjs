// Baut die Seite für GitHub Pages in einen Ordner (Standard: _site):
//  - kopiert nur die Dateien der Web-App
//  - setzt im Service Worker die Version (Commit) und die Liste aller Dateien zum Vorab-Laden ein
// Aufruf: node scripts/build.mjs [Zielordner] [Version]
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || join(root, '_site'));
const version = (process.argv[3] || process.env.GITHUB_SHA || 'local-' + Date.now()).slice(0, 12);

// Alles, was die App braucht (Ordner werden vollständig kopiert)
const ENTRIES = ['index.html', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'css', 'js', 'fonts', 'vendor', 'icons'];

// Schutz: niemals das Repo selbst oder einen übergeordneten Ordner löschen
if (!relative(out, root).startsWith('..')) throw new Error(`Ungültiger Zielordner: ${out}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const e of ENTRIES) {
  if (!existsSync(join(root, e))) throw new Error(`Fehlt: ${e}`);
  cpSync(join(root, e), join(out, e), { recursive: true });
}

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

// Vorab zu ladende Dateien: alles ausser Service Worker, .nojekyll und Lizenztexten.
// './' steht für den Aufruf der App (liefert index.html).
const files = [
  './',
  ...walk(out)
    .map((f) => relative(out, f).split('\\').join('/'))
    .filter((f) => f !== 'sw.js' && f !== '.nojekyll' && !/LICENSE/i.test(f))
    .sort(),
];

const swPath = join(out, 'sw.js');
const sw = readFileSync(swPath, 'utf8');
const patched = sw
  .replace("const VERSION = 'dev';", `const VERSION = ${JSON.stringify(version)};`)
  .replace('const FILES = [];', `const FILES = ${JSON.stringify(files, null, 2)};`);
if (patched === sw) throw new Error('sw.js: Platzhalter für VERSION/FILES nicht gefunden');
writeFileSync(swPath, patched);

console.log(`Gebaut: ${relative(process.cwd(), out) || out} · Version ${version} · ${files.length} Dateien im Service Worker`);
