/* Primero la red (para recibir mejoras); sin señal usa la copia guardada. */
const C = 'rutas-1';
const A = ['./', 'index.html', 'app.css', 'app.js', 'puente.js', 'stickers.js', 'manifest.webmanifest', 'icono-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(A))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const x = r.clone(); caches.open(C).then(c => c.put(e.request, x)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
