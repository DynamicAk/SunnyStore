// Static owner shell only: no API, image, Firebase, or authenticated response caching.
const CACHE = 'sunny-owner-v1';
const SHELL = '/owner/';
const FILES = [SHELL, '/owner/manifest.webmanifest', '/icons/sunny-192.png', '/icons/sunny-512.png' /* PRECACHE */];
const ALLOWED = new Set(FILES);
self.addEventListener('install', event => event.waitUntil(
  caches.open(CACHE).then(cache => cache.addAll(FILES.map(path => new Request(path, {cache:'reload', credentials:'omit'}))))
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
