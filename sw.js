// sw.js
const CACHE_NAME = 'life-planner-v6';
const toUrl = (p) => new URL(p, self.registration.scope).toString();
const SHELL = [
  toUrl('./'), toUrl('./index.html'), toUrl('./styles.css'), toUrl('./manifest.webmanifest'), toUrl('./privacy-policy.html'),
  toUrl('./js/config.js'), toUrl('./js/google.js'), toUrl('./js/ui.js'), toUrl('./js/app.js')
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request).then((cached) => {
    const net = fetch(e.request).then((res) => {
      if (res && res.ok) caches.open(CACHE_NAME).then((c) => c.put(e.request, res.clone()));
      return res;
    }).catch(() => cached);
    return cached || net;
  }));
});
