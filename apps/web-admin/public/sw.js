// IRVITE Scanner Service Worker (PWA Offline Capability)
// Keep this name: activate deletes every other cache, including pages that
// scanner staff already saved for offline use.
const CACHE_NAME = 'irvite-scanner-v1';
const NETWORK_TIMEOUT_MS = 5000;

const STATIC_ASSETS = [
  '/',
  '/events',
  '/logo.png',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch(() => {
        // Fail open if some assets are dynamic
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

async function store(request, response) {
  if (response.status !== 200) return;
  const copy = response.clone();
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, copy);
}

// Hashed build files never change under the same URL, so the saved copy is always right.
async function cacheFirst(event) {
  const cached = await caches.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  event.waitUntil(store(event.request, response).catch(() => {}));
  return response;
}

async function savedCopy(request) {
  const cached = await caches.match(request);
  if (cached || request.mode !== 'navigate') return cached;
  return (await caches.match('/events')) || caches.match('/');
}

// Everything else comes from the server, so a release shows up on the first visit.
// The saved copy is only for being offline or on a very slow connection.
async function networkFirst(event) {
  const { request } = event;
  const network = fetch(request);
  event.waitUntil(network.then((response) => store(request, response)).catch(() => {}));

  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(resolve, NETWORK_TIMEOUT_MS);
  }).then(() => caches.match(request));

  try {
    return (await Promise.race([network, slow])) || (await network);
  } catch (error) {
    const saved = await savedCopy(request);
    if (saved) return saved;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never touch mutations, API calls or other origins
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  event.respondWith(
    url.pathname.startsWith('/_next/static/') ? cacheFirst(event) : networkFirst(event)
  );
});
