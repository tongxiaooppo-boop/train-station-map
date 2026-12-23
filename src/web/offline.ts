// 「下載到手機」：把 offline.json 列的檔案（vite.config.ts 產生，不含火車時刻表）全部存進 sw.js 用的快取。
// 有網路時 sw.js 照樣先抓最新的，存下來的只在沒網路時用。
// 更新：offline.json 的 ver 和上次下載的不同就提醒；按了逐檔比雜湊，只抓有變的。旅遊地圖的 web/save.js 是同一套，兩邊一起改。
import { h } from './dom';

/** 要和 public/sw.js 的 CACHE 相同（測試會核對）。 */
export const CACHE_PREFIX = 'train-v1:';
/** 不能用 train- 開頭，sw.js 啟用時會清掉。 */
const STAGE = `next-${CACHE_PREFIX}`;
const DONE_KEY = 'train.offlineAt';
const VER_KEY = 'train.offlineVer';
const PARALLEL = 8;
const LABEL = '下載到手機';

// 下載途中換頁再回來，接著顯示同一次的進度。
let running: Promise<number> | null = null;
let latest: List | null = null;
let percent = 0;
let onProgress: () => void = () => {};

function saved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

interface List { ver: string; files: string[]; hash: string[] }

/** 網站現在的清單，一定連網拿；沒網路就丟錯。 */
async function getList(): Promise<List> {
  const r = await fetch(new URL('offline.json', new URL(import.meta.env.BASE_URL, location.href)), { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as List;
}

/** 存著的檔案是不是這個雜湊（和 vite.config.ts 一樣取 SHA-256 前 12 碼）。 */
async function same(res: Response | undefined, hash: string | undefined): Promise<boolean> {
  if (!res || !hash || !globalThis.crypto?.subtle) return false;
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await res.arrayBuffer()));
  return [...d.slice(0, 6)].map((x) => x.toString(16).padStart(2, '0')).join('') === hash;
}

const pathOf = (url: string | URL) => decodeURIComponent(new URL(url).pathname);

/** 下載沒有的、有變的，回傳沒存到的檔案數。要換掉的先放 STAGE，全部到齊才一起換，中斷時舊的還能用。 */
async function downloadAll(): Promise<number> {
  const root = new URL(import.meta.env.BASE_URL, location.href);
  const list = await getList();
  const { files, hash } = list;
  const cache = await caches.open(CACHE_PREFIX + root.pathname);
  const stage = await caches.open(STAGE + root.pathname);
  const ready: string[] = [];
  await navigator.storage?.persist?.().catch(() => false);
  let next = 0;
  let done = 0;
  let failed = 0;
  const get = async (url: string, h: string | undefined) => {
    const old = await cache.match(url);
    if (await same(old, h)) return; // 沒變
    if (!url.endsWith('.html') && await same(await stage.match(url), h)) { // 上次中斷前抓好的
      ready.push(url);
      return;
    }
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const put = async (u: string, x: Response) => {
      await (old ? stage : cache).put(u, x);
      if (old) ready.push(u);
    };
    // 轉過址的（Cloudflare 把 guide.html 轉到 /guide）：回應不能直接拿來開頁面，重包一份，兩個網址都存。
    if (r.redirected) {
      const body = await r.blob();
      const copy = () => new Response(body, { headers: { 'content-type': r.headers.get('content-type') ?? '' } });
      await put(url, copy());
      await put(r.url, copy());
    } else await put(url, r);
  };
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      try {
        await get(new URL(files[i], root).href, hash[i]);
      } catch {
        failed++;
      }
      percent = Math.floor((++done / files.length) * 100);
      onProgress();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  if (failed) return failed;
  for (const u of ready) {
    const r = await stage.match(u);
    if (r) await cache.put(u, r);
  }
  await caches.delete(STAGE + root.pathname);
  // 網站已經沒有的刪掉；看過的時刻表不在清單上，要留著
  const keep = new Set([...files, 'index.html', 'offline.json'].map((f) => pathOf(new URL(f, root))));
  for (const k of [...keep]) keep.add(k.replace(/\.html$/, ''));
  const timetable = pathOf(new URL('data/timetable/', root));
  for (const k of await cache.keys()) {
    const path = pathOf(k.url);
    if (!keep.has(path) && !path.startsWith(timetable)) await cache.delete(k);
  }
  latest = list;
  const now = new Date();
  try {
    localStorage.setItem(DONE_KEY, `${now.getMonth() + 1}/${now.getDate()}`);
    localStorage.setItem(VER_KEY, list.ver);
  } catch {
    // 忽略
  }
  return 0;
}

/** 是不是從桌面圖示打開的。 */
export function isInstalled(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone 的 Safari 和主畫面 App 各存各的，要從主畫面打開再下載。 */
function needsHomeScreen(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ios && !isInstalled();
}

/** 一日遊頁最下面的按鈕；瀏覽器不支援就不放。 */
export function offlineBlock(): HTMLElement | null {
  if (!('caches' in window) || !('serviceWorker' in navigator)) return null;
  const btn = h('button', 'btn-primary btn-light', LABEL);
  btn.type = 'button';
  const note = h('p', 'note');
  note.setAttribute('role', 'status');
  // 沒記版本的（12-23 以前下載的）也算有新內容
  const stale = () => !!saved(DONE_KEY) && !!latest && latest.ver !== saved(VER_KEY);
  const label = () => (stale() ? '有新內容，更新' : saved(DONE_KEY) ? '重新下載' : LABEL);
  const idle = () => {
    const day = saved(DONE_KEY);
    btn.disabled = false;
    btn.textContent = label();
    note.textContent = stale()
      ? `${day} 下載過，後來網站有更新。按一下只下載有變的；沒更新的話，沒網路時看到的是舊的。`
      : day
      ? `${day} 已下載，沒網路也能看；火車時刻和地圖還是要有網路。網站有新內容時，這裡會提醒。`
      : '約 13 MB，建議用 Wi-Fi。下載後沒網路也能看一日遊、車站和票價；火車時刻和地圖還是要有網路。';
    if (!day && needsHomeScreen()) note.textContent += 'iPhone 請先把網站加入主畫面，從主畫面打開再下載。';
  };
  const follow = async (job: Promise<number>) => {
    btn.disabled = true;
    note.textContent = '下載中，請不要關掉這個畫面。';
    onProgress = () => { btn.textContent = `下載中 ${percent}%`; };
    onProgress();
    try {
      const failed = await job;
      if (failed === 0) {
        idle();
        return;
      }
      note.textContent = `有 ${failed} 個檔案沒下載到，請再按一次。`;
    } catch {
      note.textContent = '下載不了，請確認有網路，或手機空間夠不夠，再按一次。';
    }
    btn.disabled = false;
    btn.textContent = label();
  };
  btn.addEventListener('click', () => {
    percent = 0;
    running = downloadAll().finally(() => { running = null; });
    void follow(running);
  });
  if (running) void follow(running);
  else idle();
  getList().then((d) => { latest = d; if (!running) idle(); }).catch(() => {});
  return h('section', 'sec', undefined, btn, note);
}
