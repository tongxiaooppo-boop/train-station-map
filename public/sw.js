// 離線備援（D18）：同網域的 GET 一律「先連網、失敗才用快取」，所以平常永遠拿到最新資料；
// 沒網路時用上次看過的頁面與資料。地圖圖磚、字型、Google 連結（其他網域）不經手。
// C15：GitHub Pages 同網域可能有別的專案，快取名稱帶本站路徑（scope），啟用時只清本站自己的舊版。
const PREFIX = 'train-';
const CACHE = PREFIX + 'v1:' + new URL(self.registration.scope).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const scope = ':' + new URL(self.registration.scope).pathname;
    for (const key of await caches.keys()) {
      // 本站舊版：train- 開頭且同 scope；更早沒帶 scope 的 'train-v1' 也是本站的（舊版只會在本站路徑下註冊）。
      if (key !== CACHE && key.startsWith(PREFIX) && (key.endsWith(scope) || !key.includes(':'))) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  // no-store＝offline.ts 在下載，直接連網，斷網時不能拿舊的充數
  if (req.method !== 'GET' || req.cache === 'no-store' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cached = async () => (await caches.open(CACHE)).match(req, { ignoreSearch: true });
    try {
      const res = await fetch(req);
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
      } else if (res.status >= 500) {
        // C15：伺服器暫時故障（5xx）時，有快取就用快取。
        return (await cached()) ?? res;
      }
      return res;
    } catch {
      return (await cached()) ?? Response.error();
    }
  })());
});
