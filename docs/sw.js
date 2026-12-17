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
if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
if (url.origin !== self.location.origin) return;
const isHtmlNav =
req.mode === 'navigate' ||
url.pathname.endsWith('/') ||
url.pathname.endsWith('/index.html');
event.respondWith(
caches.open(CACHE_VERSION).then(async (cache) => {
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
