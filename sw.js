/* Service Worker: macht die App offline nutzbar
 *
 * Beim Deployment setzt scripts/build.mjs VERSION (Commit) und FILES (alle Dateien der App) ein.
 * Dann gilt: Beim Installieren werden alle Dateien in einen Cache pro Version geladen; danach
 * kommen sie aus dem Cache (schnell, auch offline). Eine neue Version wird im Hintergrund
 * installiert, sobald man online ist, und ersetzt die alte.
 *
 * Lokal (VERSION 'dev', FILES leer) zuerst aus dem Netz laden und nur als Rückfall den Cache
 * nutzen, damit Änderungen beim Entwickeln sofort sichtbar sind.
 */
const VERSION = 'dev';
const FILES = [];

const CACHE = 'hefte-' + VERSION;
const DEV = VERSION === 'dev';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        Promise.all(
          FILES.map(async (f) => {
            // ?v=… umgeht den CDN-Cache von GitHub Pages (bis 10 Min.), cache:'reload' den des Browsers,
            // damit kurz nach einem Deployment keine alten Dateien in die neue Version geraten
            const url = new URL(f, location.href);
            url.searchParams.set('v', VERSION);
            const res = await fetch(url, { cache: 'reload' });
            if (!res.ok) throw new Error(`${f}: ${res.status}`);
            await c.put(f, res);
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hefte-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(DEV ? networkFirst(req) : cacheFirst(req));
});

// Treffer aus dem Cache dieser Version; '/'-Aufruf der App (auch mit ?… oder #…) → index.html
async function fromCache(req) {
  const c = await caches.open(CACHE);
  return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && (await c.match('./'))) || null;
}

// Nur in den eigenen Cache schreiben, solange es ihn gibt: Ein abgelöster Service Worker würde
// sonst den eben gelöschten Cache seiner alten Version neu anlegen
async function store(req, res) {
  if (res.ok && (await caches.has(CACHE))) (await caches.open(CACHE)).put(req, res);
}

async function cacheFirst(req) {
  const hit = await fromCache(req);
  if (hit) return hit;
  const res = await fetch(req);
  store(req, res.clone());
  return res;
}

async function networkFirst(req) {
  try {
    const res = await fetch(req);
    // lokal: Cache bei Bedarf anlegen, damit die App auch hier offline startet
    if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await fromCache(req);
    if (hit) return hit;
    throw err;
  }
}
