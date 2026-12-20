// Service worker BikeCake : l'app s'ouvre même sans réseau (une fois visitée).
// - Pages : réseau d'abord (toujours la dernière version), sinon la copie gardée.
// - Fichiers /assets/* (noms avec empreinte, donc immuables) : copie gardée d'abord.
// - /api/* (Strava, en ligne) : jamais mis en cache.
// Un cache par version de l'app (?v=… à l'enregistrement) : une nouvelle version efface l'ancienne.
// Sauf « bikecake-dem » : les tuiles de relief réel des routes GPX (indépendantes de la version).
const CACHE = `bikecake-${new URL(self.location.href).searchParams.get('v') || 'v1'}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'bikecake-dem').map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

const isHtml = (res) => (res.headers.get('content-type') || '').includes('text/html');

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(req, { ignoreVary: true }).then((hit) => {
        // Une page HTML rangée sous /assets/ (ancienne version absente du serveur) est une fausse copie.
        if (hit && !isHtml(hit)) return hit;
        if (hit) caches.open(CACHE).then((c) => c.delete(req));
        return fetch(req).then((res) => {
          if (res.ok && !isHtml(res)) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        });
      }),
    );
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (req.mode === 'navigate' || url.pathname.endsWith('.webmanifest') || url.pathname.endsWith('.png') || url.pathname.endsWith('.svg'))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req.mode === 'navigate' ? './' : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req.mode === 'navigate' ? './' : req, { ignoreVary: true }).then((hit) => hit || Response.error())),
  );
});
