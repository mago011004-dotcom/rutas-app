/* Abre siempre desde la copia guardada (inmediato, aun con mala señal).
   Para publicar una versión nueva: subir V aquí y VERSION en app.js. El teléfono la baja
   completa en segundo plano y la app muestra el aviso para actualizar. */
const V = '2.2', C = 'rutas-' + V, F = 'rutas-fuentes';
const A = ['./', 'index.html', 'app.css', 'app.js', 'puente.js', 'stickers.js', 'manifest.webmanifest', 'logo.png', 'icono-180.png', 'icono-192.png', 'icono-512.png', 'icono-maskable-512.png'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(C);
  await Promise.all(A.map(async u => {
    const r = await fetch(u + '?v=' + V, { cache: 'reload' });
    if (!r.ok) throw new Error(u);
    await c.put(u, r);
  }));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== C && k !== F) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'actualizar') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(F), g = await c.match(e.request);
      if (g) return g;
      const r = await fetch(e.request);
      if (r.ok) await c.put(e.request, r.clone());
      return r;
    })());
    return;
  }
  if (u.origin !== location.origin) return;
  e.respondWith(caches.open(C).then(c => c.match(e.request, { ignoreSearch: true })).then(g => g || fetch(e.request)));
});
