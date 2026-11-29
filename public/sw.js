/* ============================================================
   iSusuPro Ghana — Service Worker (PWA v4)
   Offline-first shell for Android/iOS (via PWA or Capacitor),
   Windows/macOS (via Tauri webview or browser install), and web.
   Strategy:
     - App shell: network-first, offline fallback
     - Next.js static chunks (content-hashed URLs): stale-while-revalidate
     - Images & other assets: network-first with cache fallback —
       a URL like /manual/foo.jpg is NOT content-hashed, so serving it
       cache-first would show outdated screenshots after every re-capture
     - API calls: network-only (financial data must be live)
     - Offline fallback: /offline.html
   v4: bumped from v3 so every asset cache from any earlier SW build is
   dropped on activate — manual screenshots must never be served stale.
   ============================================================ */

const VERSION = 'isusupro-v4';
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
const OFFLINE_URL = '/offline.html';

const SHELL_ASSETS = [
  '/',
  OFFLINE_URL,
  '/manifest.json',
  '/logo.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))
      ).then(() => self.clients.claim())
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never cache financial APIs or auth
  if (url.pathname.startsWith('/api/')) return;

  // Navigations: network-first, offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match(OFFLINE_URL))
        )
    );
    return;
  }

  // Content-hashed Next.js chunks (URL changes when bytes change):
  // stale-while-revalidate is safe and instant.
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response.ok) cache.put(request, response.clone()).catch(() => {});
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // Everything else (images, fonts, the manual screenshots, /_next/image
  // variants): network-first — the reader always sees current bytes, and the
  // cached copy is only the offline fallback.
  if (
    url.pathname.startsWith('/_next/image') ||
    /\.(css|js|woff2?|png|jpg|jpeg|svg|webp|ico)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        try {
          const response = await fetch(request);
          if (response.ok) cache.put(request, response.clone()).catch(() => {});
          return response;
        } catch {
          if (cached) return cached;
          return Response.error();
        }
      })
    );
  }
});
