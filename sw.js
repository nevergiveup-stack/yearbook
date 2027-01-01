// 離線時仍可開啟；有網路時一律拿最新版。
const SHELL = 'yb-shell-4';
const FILES = ['./', 'style.css', 'config.js', 'db.js', 'drive.js', 'samples.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('yb-shell-') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    try {
      const r = await fetch(u.href, { cache: 'no-cache' });
      if (r.ok) e.waitUntil(c.put(u.origin + u.pathname, r.clone()));
      return r;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('./'));
      if (hit) return hit;
      throw err;
    }
  })());
});
