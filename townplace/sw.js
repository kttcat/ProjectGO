// Townplace offline shell. Network-first: online always gets the fresh
// build; the cache only serves when the network fails, so a stale shell
// can never pin players to an old version while online.
// SHELL precaches the entry AND every src submodule at the exact
// BUILD_VERSION (tools/check_wiring.mjs check 7): precaching only the
// entry left a first offline open missing all 39 submodules, and an
// ignore-search fallback could serve an old-version module into a new
// build (mixed versions, diagnostic version lying). Exact match only;
// navigation falls back to the cached index explicitly.
const CACHE = 'townplace-shell-2026-12-24-townplace-sw-update';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './src/00-util.js?v=2026-12-24-townplace-sw-update',
  './src/05-state.js?v=2026-12-24-townplace-sw-update',
  './src/10-island.js?v=2026-12-24-townplace-sw-update',
  './src/15-region.js?v=2026-12-24-townplace-sw-update',
  './src/20-econ.js?v=2026-12-24-townplace-sw-update',
  './src/25-health.js?v=2026-12-24-townplace-sw-update',
  './src/30-ai.js?v=2026-12-24-townplace-sw-update',
  './src/35-doll.js?v=2026-12-24-townplace-sw-update',
  './src/40-gfx.js?v=2026-12-24-townplace-sw-update',
  './src/41-buildings.js?v=2026-12-24-townplace-sw-update',
  './src/42-proof.js?v=2026-12-24-townplace-sw-update',
  './src/43-doves.js?v=2026-12-24-townplace-sw-update',
  './src/44-wfc.js?v=2026-12-24-townplace-sw-update',
  './src/45-post.js?v=2026-12-24-townplace-sw-update',
  './src/46-reef-cloud.js?v=2026-12-24-townplace-sw-update',
  './src/47-bridge-traffic.js?v=2026-12-24-townplace-sw-update',
  './src/48-night.js?v=2026-12-24-townplace-sw-update',
  './src/49-habitat.js?v=2026-12-24-townplace-sw-update',
  './src/50-input.js?v=2026-12-24-townplace-sw-update',
  './src/51-geo.js?v=2026-12-24-townplace-sw-update',
  './src/52-hydro.js?v=2026-12-24-townplace-sw-update',
  './src/53-mangrove.js?v=2026-12-24-townplace-sw-update',
  './src/54-landforms.js?v=2026-12-24-townplace-sw-update',
  './src/55-save.js?v=2026-12-24-townplace-sw-update',
  './src/56-fish.js?v=2026-12-24-townplace-sw-update',
  './src/57-humangeo.js?v=2026-12-24-townplace-sw-update',
  './src/58-sky.js?v=2026-12-24-townplace-sw-update',
  './src/59-wind.js?v=2026-12-24-townplace-sw-update',
  './src/60-ui.js?v=2026-12-24-townplace-sw-update',
  './src/61-sound.js?v=2026-12-24-townplace-sw-update',
  './src/62-diamond.js?v=2026-12-24-townplace-sw-update',
  './src/63-valley.js?v=2026-12-24-townplace-sw-update',
  './src/65-event-banner.js?v=2026-12-24-townplace-sw-update',
  './src/66-diag.js?v=2026-12-24-townplace-sw-update',
  './src/67-achievements.js?v=2026-12-24-townplace-sw-update',
  './src/68-journal.js?v=2026-12-24-townplace-sw-update',
  './src/69-daily.js?v=2026-12-24-townplace-sw-update',
  './src/70-crash-guard.js?v=2026-12-24-townplace-sw-update',
  './src/71-help.js?v=2026-12-24-townplace-sw-update',
  './src/90-main.js?v=2026-12-24-townplace-sw-update'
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
