/* Pelipajan etusivu. Vaihda versiotunnusta, kun julkaiset uuden ulkoasun. */
const base = new URL('./', self.location.href);
const prefix = 'pelipaja:' + base.pathname + ':';
const cacheName = prefix + '2';
const shell = ['./index.html', './manifest.webmanifest', './kuvakkeet/pelipaja-32.png',
  './kuvakkeet/pelipaja-180.png', './kuvakkeet/pelipaja-192.png',
  './kuvakkeet/pelipaja-512.png', './kuvakkeet/pelipaja-maskable-512.png'];
const assets = new Set(shell.map(path => new URL(path, base).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== base.origin) return;
  url.search = '';
  const key = url.href === base.href ? new URL('index.html', base).href : url.href;
  if (!assets.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(event.request);
      if (response.ok && response.type === 'basic') await cache.put(key, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(key);
      if (cached) return cached;
      throw error;
    }
  })());
});
