/*
 * Hasta Studio service worker: makes Studio work offline after the first visit.
 *
 * It only caches files from Studio's own origin (the app, the hand model, the wasm
 * runtime, and the manifest and icons that make Studio installable). Network first, cache as fallback, so updates arrive when online. It never
 * sees camera frames: those never leave the page.
 */
const CACHE = 'hasta-studio-v1';

// Files the browser fetches on its own (the manifest and icons, for installing Studio as
// an app), so they are not in the list the page sends below. Relative to this worker.
const PRECACHE = [
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  // Best effort: a missing icon must not stop offline support.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all(PRECACHE.map((u) => cache.add(u).catch(() => undefined)))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

// The page sends the files it loaded, so they are cached even though they were
// fetched before this worker took control.
self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'cache' || !Array.isArray(event.data.urls)) return;
  const urls = event.data.urls.filter(
    (u) => typeof u === 'string' && u.startsWith(self.location.origin),
  );
  // Only files not cached yet: the page may send the same file more than once. Files
  // fetched while this worker is in control are refreshed by the fetch handler below.
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        urls.map(async (u) => {
          if (await cache.match(u, { ignoreVary: true })) return;
          await cache.add(u).catch(() => undefined);
        }),
      ),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.location.origin)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        // Keep the worker alive until the copy is stored; a failed copy keeps the old one.
        if (response.ok && response.type === 'basic') {
          event.waitUntil(cache.put(request, response.clone()).catch(() => undefined));
        }
        return response;
      } catch (error) {
        // ignoreVary: servers such as `vite preview` send "Vary: Origin", and module
        // scripts are requested with an Origin header that the cached copy lacks.
        // Everything here is from Studio's own origin, so that difference never matters.
        const cached =
          (await cache.match(request, { ignoreVary: true })) ??
          (request.mode === 'navigate' ? await cache.match('./', { ignoreVary: true }) : undefined);
        if (cached) return cached;
        throw error;
      }
    })(),
  );
});
