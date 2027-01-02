// Townplace offline shell. Network-first: online always gets the fresh
// build; the cache only serves when the network fails, so a stale shell
// can never pin players to an old version while online.
// SHELL precaches the entry AND every src submodule at the exact
// BUILD_VERSION (tools/check_wiring.mjs check 7): precaching only the
// entry left a first offline open missing all 39 submodules, and an
// ignore-search fallback could serve an old-version module into a new
// build (mixed versions, diagnostic version lying). Exact match only;
// navigation falls back to the cached index explicitly.
const CACHE = 'townplace-shell-2027-01-02-townplace-six-stories';
const SHELL = [
  './index.html',
  './manifest.webmanifest',
  './src/00-util.js?v=2027-01-02-townplace-six-stories',
  './src/05-state.js?v=2027-01-02-townplace-six-stories',
  './src/10-island.js?v=2027-01-02-townplace-six-stories',
  './src/15-region.js?v=2027-01-02-townplace-six-stories',
  './src/20-econ.js?v=2027-01-02-townplace-six-stories',
  './src/25-health.js?v=2027-01-02-townplace-six-stories',
  './src/30-ai.js?v=2027-01-02-townplace-six-stories',
  './src/35-doll.js?v=2027-01-02-townplace-six-stories',
  './src/40-gfx.js?v=2027-01-02-townplace-six-stories',
  './src/41-buildings.js?v=2027-01-02-townplace-six-stories',
  './src/42-proof.js?v=2027-01-02-townplace-six-stories',
  './src/43-doves.js?v=2027-01-02-townplace-six-stories',
  './src/44-wfc.js?v=2027-01-02-townplace-six-stories',
  './src/45-post.js?v=2027-01-02-townplace-six-stories',
  './src/46-reef-cloud.js?v=2027-01-02-townplace-six-stories',
  './src/47-bridge-traffic.js?v=2027-01-02-townplace-six-stories',
  './src/48-night.js?v=2027-01-02-townplace-six-stories',
  './src/49-habitat.js?v=2027-01-02-townplace-six-stories',
  './src/50-input.js?v=2027-01-02-townplace-six-stories',
  './src/51-geo.js?v=2027-01-02-townplace-six-stories',
  './src/52-hydro.js?v=2027-01-02-townplace-six-stories',
  './src/53-mangrove.js?v=2027-01-02-townplace-six-stories',
  './src/54-landforms.js?v=2027-01-02-townplace-six-stories',
  './src/55-save.js?v=2027-01-02-townplace-six-stories',
  './src/56-fish.js?v=2027-01-02-townplace-six-stories',
  './src/57-humangeo.js?v=2027-01-02-townplace-six-stories',
  './src/58-sky.js?v=2027-01-02-townplace-six-stories',
  './src/59-wind.js?v=2027-01-02-townplace-six-stories',
  './src/60-ui.js?v=2027-01-02-townplace-six-stories',
  './src/61-sound.js?v=2027-01-02-townplace-six-stories',
  './src/62-diamond.js?v=2027-01-02-townplace-six-stories',
  './src/63-valley.js?v=2027-01-02-townplace-six-stories',
  './src/65-event-banner.js?v=2027-01-02-townplace-six-stories',
  './src/66-diag.js?v=2027-01-02-townplace-six-stories',
  './src/66-funnel.js?v=2027-01-02-townplace-six-stories',
  './src/67-achievements.js?v=2027-01-02-townplace-six-stories',
  './src/68-journal.js?v=2027-01-02-townplace-six-stories',
  './src/69-daily.js?v=2027-01-02-townplace-six-stories',
  './src/70-crash-guard.js?v=2027-01-02-townplace-six-stories',
  './src/71-help.js?v=2027-01-02-townplace-six-stories',
  './src/72-crew-net.js?v=2027-01-02-townplace-six-stories',
  './src/73-crew-portrait.js?v=2027-01-02-townplace-six-stories',
  './src/74-crew-figure.js?v=2027-01-02-townplace-six-stories',
  './src/75-crew-ui.js?v=2027-01-02-townplace-six-stories',
  './src/76-crew.js?v=2027-01-02-townplace-six-stories',
  './src/77-finish.js?v=2027-01-02-townplace-six-stories',
  './src/77-pbr-look.js?v=2027-01-02-townplace-six-stories',
  './src/78-crew-dress.js?v=2027-01-02-townplace-six-stories',
  './src/79-material-colors.js?v=2027-01-02-townplace-six-stories',
  './src/80-shared-materials.js?v=2027-01-02-townplace-six-stories',
  './src/81-ship-log.js?v=2027-01-02-townplace-six-stories',
  './src/82-ship-paint.js?v=2027-01-02-townplace-six-stories',
  './src/83-ship-models.js?v=2027-01-02-townplace-six-stories',
  './src/84-ship-sea.js?v=2027-01-02-townplace-six-stories',
  './src/85-ship-ui.js?v=2027-01-02-townplace-six-stories',
  './src/86-ship-sound.js?v=2027-01-02-townplace-six-stories',
  './src/87-ship.js?v=2027-01-02-townplace-six-stories',
  './src/88-ship-errand.js?v=2027-01-02-townplace-six-stories',
  './src/89-ship-bottle.js?v=2027-01-02-townplace-six-stories',
  './src/90-main.js?v=2027-01-02-townplace-six-stories',
  './src/91-ship-recipes.js?v=2027-01-02-townplace-six-stories',
  './src/92-ship-radio.js?v=2027-01-02-townplace-six-stories',
  './src/93-ship-skin.js?v=2027-01-02-townplace-six-stories',
  './src/94-ship-shell.js?v=2027-01-02-townplace-six-stories',
  './src/95-ship-portrait.js?v=2027-01-02-townplace-six-stories',
  './src/96-ship-coast.js?v=2027-01-02-townplace-six-stories',
  './src/97-ship-story.js?v=2027-01-02-townplace-six-stories',
  './src/98-ship-tale.js?v=2027-01-02-townplace-six-stories',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // cache:'reload' bypasses the HTTP cache: Safari can otherwise
      // hand the new worker a heuristically-cached OLD index.html
      // (unversioned URL) and precache a mixed-version shell.
      .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
      .catch(async (err) => {
        // Precache failed: do NOT skipWaiting with a partial shell —
        // activate would delete the old (complete) cache and offline
        // opens could miss modules. Drop the partial new cache and
        // fail install; the old SW keeps serving and the next update
        // check retries.
        console.warn('[townplace-sw] precache failed; keeping previous shell', err);
        await caches.delete(CACHE).catch(() => {});
        throw err;
      })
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
          caches.open(CACHE).then((cache) => cache.put(request, copy))
            .catch((err) => console.warn('[townplace-sw] cache put failed', request.url, err));
        }
        return response;
      })
      .catch(() => caches.match(request)
        .then((hit) => hit || (request.mode === 'navigate'
          ? caches.match('./index.html')
          : Response.error())))
  );
});
