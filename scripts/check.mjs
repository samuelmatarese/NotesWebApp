// Prüft die Web-App ohne Abhängigkeiten:
//  1. JS-Syntax aller Module (node --check)
//  2. Jeder relative Import zeigt auf eine existierende Datei, die den Namen auch exportiert
//  3. Alle lokalen Dateien, die index.html einbindet, existieren
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const errors = [];

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const jsFiles = walk(join(root, 'js')).filter((f) => f.endsWith('.js'));

// 1. Syntax
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    errors.push(`Syntaxfehler in ${relative(root, f)}:\n${e.stderr}`);
  }
}

// 2. Importe und Exporte
const exportsOf = (src) => {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g))
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop();
      if (n) names.add(n);
    }
  return names;
};

for (const f of jsFiles) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/import\s*(?:\{([^}]*)\}\s*from\s*)?['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const target = resolve(dirname(f), m[2]);
    if (!existsSync(target)) {
      errors.push(`${relative(root, f)}: Import «${m[2]}» existiert nicht`);
      continue;
    }
    if (!m[1]) continue;
    const exp = exportsOf(readFileSync(target, 'utf8'));
    for (const part of m[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/)[0];
      if (n && !exp.has(n)) errors.push(`${relative(root, f)}: «${n}» wird von ${m[2]} nicht exportiert`);
    }
  }
}

// 3. Lokale Dateien in index.html
const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
  if (!existsSync(join(root, m[1]))) errors.push(`index.html: «${m[1]}» existiert nicht`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK: ${jsFiles.length} JS-Module geprüft, index.html-Verweise vorhanden.`);
