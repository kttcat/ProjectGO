// Townplace offline shell. Network-first: online always gets the fresh
// build; the cache only serves when the network fails, so a stale shell
// can never pin players to an old version while online.
// SHELL precaches the entry AND every src submodule at the exact
// BUILD_VERSION (tools/check_wiring.mjs check 7): precaching only the
// entry left a first offline open missing all 39 submodules, and an
// ignore-search fallback could serve an old-version module into a new
// build (mixed versions, diagnostic version lying). Exact match only;
// navigation falls back to the cached index explicitly.
const CACHE = 'townplace-shell-2026-12-23-townplace-sw-precache';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './src/00-util.js?v=2026-12-23-townplace-sw-precache',
  './src/05-state.js?v=2026-12-23-townplace-sw-precache',
  './src/10-island.js?v=2026-12-23-townplace-sw-precache',
  './src/15-region.js?v=2026-12-23-townplace-sw-precache',
  './src/20-econ.js?v=2026-12-23-townplace-sw-precache',
  './src/25-health.js?v=2026-12-23-townplace-sw-precache',
  './src/30-ai.js?v=2026-12-23-townplace-sw-precache',
  './src/35-doll.js?v=2026-12-23-townplace-sw-precache',
  './src/40-gfx.js?v=2026-12-23-townplace-sw-precache',
  './src/41-buildings.js?v=2026-12-23-townplace-sw-precache',
  './src/42-proof.js?v=2026-12-23-townplace-sw-precache',
  './src/43-doves.js?v=2026-12-23-townplace-sw-precache',
  './src/44-wfc.js?v=2026-12-23-townplace-sw-precache',
  './src/45-post.js?v=2026-12-23-townplace-sw-precache',
  './src/46-reef-cloud.js?v=2026-12-23-townplace-sw-precache',
  './src/47-bridge-traffic.js?v=2026-12-23-townplace-sw-precache',
  './src/48-night.js?v=2026-12-23-townplace-sw-precache',
  './src/49-habitat.js?v=2026-12-23-townplace-sw-precache',
  './src/50-input.js?v=2026-12-23-townplace-sw-precache',
  './src/51-geo.js?v=2026-12-23-townplace-sw-precache',
  './src/52-hydro.js?v=2026-12-23-townplace-sw-precache',
  './src/53-mangrove.js?v=2026-12-23-townplace-sw-precache',
  './src/54-landforms.js?v=2026-12-23-townplace-sw-precache',
  './src/55-save.js?v=2026-12-23-townplace-sw-precache',
  './src/56-fish.js?v=2026-12-23-townplace-sw-precache',
  './src/57-humangeo.js?v=2026-12-23-townplace-sw-precache',
  './src/58-sky.js?v=2026-12-23-townplace-sw-precache',
  './src/59-wind.js?v=2026-12-23-townplace-sw-precache',
  './src/60-ui.js?v=2026-12-23-townplace-sw-precache',
  './src/61-sound.js?v=2026-12-23-townplace-sw-precache',
  './src/62-diamond.js?v=2026-12-23-townplace-sw-precache',
  './src/63-valley.js?v=2026-12-23-townplace-sw-precache',
  './src/65-event-banner.js?v=2026-12-23-townplace-sw-precache',
  './src/66-diag.js?v=2026-12-23-townplace-sw-precache',
  './src/67-achievements.js?v=2026-12-23-townplace-sw-precache',
  './src/68-journal.js?v=2026-12-23-townplace-sw-precache',
  './src/69-daily.js?v=2026-12-23-townplace-sw-precache',
  './src/70-crash-guard.js?v=2026-12-23-townplace-sw-precache',
  './src/71-help.js?v=2026-12-23-townplace-sw-precache',
  './src/90-main.js?v=2026-12-23-townplace-sw-precache'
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
      .catch(() => caches.match(request)
        .then((hit) => hit || (request.mode === 'navigate'
          ? caches.match('./index.html')
          : Response.error())))
  );
});
