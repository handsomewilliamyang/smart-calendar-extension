/* ==========================================================================
   Smart Calendar v4.0.0 — Lightweight Stale-While-Revalidate Service Worker
   秒開本機快取＋背景靜默檢查更新，絕不攔截外部 API（GAS／氣象）
   ========================================================================== */

const CACHE_VERSION = 'smartcal-v4.0.1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('smartcal-v') && key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 僅快取同網域 http/https 靜態資源，不攔截 about:srcdoc / blob / 外部 API
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;

  const isHtmlNav =
    req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');

  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      // 對 HTML 入口忽略 ?b= / ?shellMode= 查詢參數，確保舊版外殼也能 0ms 秒開快取
      const cacheKey = isHtmlNav ? new Request(url.origin + url.pathname) : req;
      const cached = await cache.match(cacheKey, { ignoreSearch: isHtmlNav });

      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            cache.put(cacheKey, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkFetch);
        return cached;
      }

      const fresh = await networkFetch;
      if (fresh) return fresh;
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    })
  );
});
