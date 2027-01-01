/* =========================================================
   RIZO-X-AMAN MD Bot — Service Worker
   Version: bump CACHE_VERSION to force an update
   ========================================================= */

const CACHE_VERSION = 'rizo-x-aman-md-v2.0.0';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE  = `${CACHE_VERSION}-runtime`;

/* Files that make up the app shell (cached on install) */
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json'
];

/* External assets we want available offline (best-effort) */
const EXTERNAL_ASSETS = [
  'https://fonts.googleapis.com/css2?family=Audiowide&family=Poppins:wght@400;500;600;700;800;900&family=Inter:wght@400;500;600;700;800;900&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://i.postimg.cc/VkX2nF4j/IMG-20261027-WA0024.jpg',
  'https://i.postimg.cc/RhcbKSLB/logo.png'
];

/* =========================================================
   INSTALL — pre-cache the app shell
   ========================================================= */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(APP_SHELL_CACHE);

      // Cache core shell (must succeed)
      await shellCache.addAll(APP_SHELL).catch(() => {});

      // Cache external assets individually (best-effort, ignore failures)
      await Promise.all(
        EXTERNAL_ASSETS.map(async (url) => {
          try {
            const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
            if (res && (res.ok || res.type === 'opaque')) {
              await shellCache.put(url, res.clone());
            }
          } catch (_) { /* ignore */ }
        })
      );

      // Activate new SW immediately
      await self.skipWaiting();
    })()
  );
});

/* =========================================================
   ACTIVATE — clean up old caches
   ========================================================= */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== APP_SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      );

      // Take control of all open clients right away
      await self.clients.claim();
    })()
  );
});

/* =========================================================
   FETCH — routing strategy
   ========================================================= */
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only handle GET requests
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  /* ---- 1) NEVER cache the pair-code API ---- */
  // /code  (your pairing endpoint) must always hit the network
  if (url.pathname === '/code' || url.pathname.startsWith('/code?')) {
    event.respondWith(fetch(req));
    return;
  }

  /* ---- 2) Navigation requests → network-first, fallback to cached shell ---- */
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          // Update shell cache with latest HTML
          const cache = await caches.open(APP_SHELL_CACHE);
          cache.put('/index.html', fresh.clone()).catch(() => {});
          return fresh;
        } catch (_) {
          const cache = await caches.open(APP_SHELL_CACHE);
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            new Response(
              '<h1>Offline</h1><p>RIZO-X-AMAN MD Bot is offline. Please reconnect.</p>',
              { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            )
          );
        }
      })()
    );
    return;
  }

  /* ---- 3) Same-origin static assets → stale-while-revalidate ---- */
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE);
        const cached = await cache.match(req);

        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => null);

        return cached || (await networkPromise) || Response.error();
      })()
    );
    return;
  }

  /* ---- 4) Cross-origin assets (fonts, CDN, images) → cache-first ---- */
  event.respondWith(
    (async () => {
      const cache = await caches.open(APP_SHELL_CACHE);
      const cached = await cache.match(req);
      if (cached) return cached;

      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      } catch (_) {
        // Optional placeholder for images
        if (req.destination === 'image') {
          return new Response(
            '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
            { headers: { 'Content-Type': 'image/svg+xml' } }
          );
        }
        return Response.error();
      }
    })()
  );
});

/* =========================================================
   MESSAGE — allow the page to force an update
   Usage from page: navigator.serviceWorker.controller.postMessage({type:'SKIP_WAITING'})
   ========================================================= */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/* =========================================================
   OPTIONAL — lightweight offline analytics / debug
   ========================================================= */
self.addEventListener('error', (event) => {
  // Non-intrusive; prevents noisy console throws on unsupported ops
  console.warn('[SW] error:', event.message || event);
});