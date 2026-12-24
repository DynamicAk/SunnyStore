// Static owner shell only: no API, image, Firebase, or authenticated response caching.
const CACHE = 'sunny-owner-v1';
const SHELL = '/owner/';
const FILES = [SHELL, '/owner/manifest.webmanifest', '/icons/sunny-192.png', '/icons/sunny-512.png' /* PRECACHE */];
const ALLOWED = new Set(FILES);
self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(FILES.map(path => new Request(path, {cache:'reload', credentials:'omit'})))).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('sunny-owner-') && key !== CACHE).map(key => caches.delete(key))))
));
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Authorization')) return;
  if (request.mode === 'navigate' && (url.pathname === '/owner/' || url.pathname === '/owner/index.html')) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(CACHE)).match(SHELL)));
    return;
  }
  if (url.search || !ALLOWED.has(url.pathname) || url.pathname === SHELL) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(url.pathname)) || fetch(request)));
});


// FCM data-only push: keep lock-screen text free of customer/order details.
self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json()?.data; } catch { return; }
  if (!['sunny-order','sunny-test'].includes(payload?.kind) ||
      typeof payload.eventId !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(payload.eventId)) return;
  const test = payload.kind === 'sunny-test';
  event.waitUntil(self.registration.showNotification('Sunny Store', {
    body: test ? 'Test notification received.' : 'New order received. Open Sunny Store to view it.',
    icon: '/icons/sunny-192.png',
    tag: payload.kind + '-' + payload.eventId,
    data: { openOrders: !test },
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.openOrders ? '/owner/?orders=1' : '/owner/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    const owner = windows.find(client => new URL(client.url).origin === self.location.origin &&
      new URL(client.url).pathname.startsWith('/owner/'));
    if (owner) {
      const client = await owner.navigate(target).catch(() => null);
      if (client) return client.focus();
    }
    return self.clients.openWindow(target);
  })());
});
