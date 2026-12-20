// Lets the page reopen with no network. Fresh copies are used whenever the network works.
const CACHE = 'fog-mode-v13';
const SHELL = ['/', '/style.css', '/app.js', '/card.js', '/settings.js', '/push.js', '/shared/core/i18n.js', '/live.js', '/phone.js', '/shared/core/tripService.js',
  '/shared/core/risk.js', '/shared/core/transfer.js', '/shared/core/alerts.js', '/shared/core/time.js', '/shared/core/ticket.js',
  '/shared/adapters/memoryRepo.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        if (response.ok) caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});

self.addEventListener('push', (event) => {
  const { title = 'Fog Mode', body = '', tag } = event.data?.json() ?? {};
  event.waitUntil(self.registration.showNotification(title, { body, tag, renotify: Boolean(tag), vibrate: [200, 100, 200] }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow('/'))));
});
