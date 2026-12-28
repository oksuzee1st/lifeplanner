const CACHE_NAME = 'life-planner-v4.1';
const BASE_URL = self.registration ? self.registration.scope : self.location.href;
const toUrl = (path) => new URL(path, BASE_URL).toString();

const APP_SHELL = [
  toUrl('./'),
  toUrl('./index.html'),
  toUrl('./manifest.webmanifest'),
  toUrl('./privacy-policy.html'),
  toUrl('./icons/icon-192.png'),
  toUrl('./icons/icon-512.png'),
  toUrl('./icons/apple-touch-icon.png')
  toUrl('./styles.css')
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        APP_SHELL.map((url) =>
          fetch(url, { cache: 'no-store' })
            .then((res) => (res.ok ? cache.put(url, res) : null))
            .catch(() => null)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('life-planner-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Jangan intersep OAuth, Google API, atau origin eksternal (CDN/fonts)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Navigasi halaman: network-first, fallback ke cache scope (./) atau index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy);
              cache.put(toUrl('./'), response.clone());
            });
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(request, { ignoreSearch: true })) ||
            (await caches.match(toUrl('./'))) ||
            (await caches.match(toUrl('./index.html')));
          return cached || new Response('Offline', { status: 503, statusText: 'Offline' });
        })
    );
    return;
  }

  // Aset same-origin: stale-while-revalidate agar update tidak nyangkut selamanya
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const networkPromise = fetch(request)
        .then((response) => {
          if (response.ok) {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const fresh = await networkPromise;
      return fresh || new Response('Not found', { status: 404 });
    })
  );
});
