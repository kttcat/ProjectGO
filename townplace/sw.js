// Townplace offline shell. Network-first: online always gets the fresh
// build; the cache only serves when the network fails, so a stale shell
// can never pin players to an old version while online.
const CACHE = 'townplace-shell-2026-12-23-townplace-cache-bust';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './src/90-main.js?v=2026-12-23-townplace-cache-bust'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Only same-origin shell traffic; CDN three.js and R2 assets go direct.
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })
        .then((hit) => hit || (request.mode === 'navigate'
          ? caches.match('./index.html')
          : Response.error())))
  );
});
