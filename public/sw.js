// 離線備援（D18）：同網域的 GET 一律「先連網、失敗才用快取」，所以平常永遠拿到最新資料；
// 沒網路時用上次看過的頁面與資料。地圖圖磚、字型、Google 連結（其他網域）不經手。
const CACHE = 'train-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
      }
      return res;
    } catch {
      const hit = await caches.match(req, { ignoreSearch: true });
      return hit ?? Response.error();
    }
  })());
});
