// sw.js
const CACHE_PREFIX = 'life-planner-';
const CACHE_NAME = `${CACHE_PREFIX}v29`;
const toUrl = (p) => new URL(p, self.registration.scope).toString();
const SHELL = [
  './', './index.html', './styles.css', './manifest.webmanifest', './privacy-policy.html',
  './js/config.js', './js/google.js', './js/ui.js', './js/features.js', './js/custom.js', './js/mobile.js', './js/finance.js', './js/app.js', './js/i18n.js', './js/album.js', './js/welcome.js', './terms.html',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
].map(toUrl);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // allSettled: aset yang hilang tidak menggagalkan instalasi.
      .then((cache) => Promise.allSettled(SHELL.map(async (url) => {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res.ok) await cache.put(url, res);
      })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Origin github.io dipakai bersama: hanya hapus cache milik aplikasi ini.
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) event.waitUntil(cache.put(req, res.clone()));
      return res;
    } catch {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === 'navigate') return (await cache.match(toUrl('./index.html'))) || Response.error();
      return Response.error();
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      return open ? open.focus() : self.clients.openWindow(self.registration.scope);
    })
  );
});
