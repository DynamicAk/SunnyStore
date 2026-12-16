const CACHE = 'sunny-shop-v1';
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll([
          '/',
          '/manifest.webmanifest',
          '/icons/sunny-192.png',
          '/icons/sunny-512.png' /* PRECACHE */,
        ]),
      ),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('sunny-shop-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  ),
);
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || event.request.headers.has('Authorization')) return;
  const local = url.origin === self.location.origin;
  if (local && url.pathname.startsWith('/owner/')) return;
  const shopPage = local && event.request.mode === 'navigate' && url.pathname === '/';
  const asset = local && url.pathname.startsWith('/assets/');
  const image = url.origin === 'https://res.cloudinary.com' && event.request.destination === 'image';
  if (!shopPage && !asset && !image) return;
  event.respondWith(
    (async () => {
      // The root worker may control the first owner visit before its scoped worker installs.
      const client = event.clientId ? await self.clients.get(event.clientId) : null;
      if (client && new URL(client.url).pathname.startsWith('/owner/')) return fetch(event.request);
      const cache = await caches.open(CACHE);
      if (!shopPage) {
        const hit = await cache.match(event.request);
        if (hit) return hit;
      }
      try {
        const response = await fetch(event.request);
        if (response.ok || (image && response.type === 'opaque')) {
          await cache.put(event.request, response.clone());
          if (image) {
            const images = (await cache.keys()).filter(
              (request) => new URL(request.url).origin === 'https://res.cloudinary.com',
            );
            if (images.length > 80) await cache.delete(images[0]);
          }
        }
        return response;
      } catch (error) {
        const hit = (await cache.match(event.request)) || (shopPage && (await cache.match('/')));
        if (hit) return hit;
        throw error;
      }
    })(),
  );
});
