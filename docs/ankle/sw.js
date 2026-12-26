// 通信できるときは新しい版を、できないときは保存済みを使う。計測データは扱わない
const C = 'ankle-app', F = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith((async () => { const c = await caches.open(C); try { const r = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(4000) }); if (r.ok) { await c.put(key, r.clone()); return r; } throw 0; } catch (x) { return (await c.match(key)) || Response.error(); } })()); });
