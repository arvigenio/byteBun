// Service worker for the installable client apps (registered by /client/boot.js on the bookings,
// client portal and scanner hosts). Network first: nothing is cached except the offline page and
// the app icons, so people always see live bookings and check-ins.
const CACHE = 'bb-offline-v2';
const OFFLINE = '/client/offline.html';
const PRECACHE = [OFFLINE, '/client/bookings-icon.svg', '/client/portal-icon.svg', '/client/scanner-icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
  self.skipWaiting();
});

// Drop older caches (bb-offline-v1), then take over open pages.
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});

// A team chat notification was clicked (client/lib/chatAlerts.js): open that conversation in the
// app if it's open somewhere, else in a new window.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { room, url } = event.notification.data ?? {};
  if (!room || !url) return;
  const appPath = url.split('/').slice(0, 2).join('/'); // /app or /bookings
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (list) => {
      const open = list.find((c) => {
        const path = new URL(c.url).pathname;
        // Not the full-screen scanners: they have no menu or chat.
        return (path === appPath || path.startsWith(`${appPath}/`)) && !path.endsWith('/scan');
      });
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      open.postMessage({ type: 'chat-open', room });
    }),
  );
});
