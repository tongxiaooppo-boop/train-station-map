// 「下載到手機」：把 offline.json 列的檔案（vite.config.ts 產生，不含火車時刻表）全部存進 sw.js 用的快取。
// 有網路時 sw.js 照樣先抓最新的，存下來的只在沒網路時用。
import { h } from './dom';

/** 要和 public/sw.js 的 CACHE 相同（測試會核對）。 */
export const CACHE_PREFIX = 'train-v1:';
const DONE_KEY = 'train.offlineAt';
const PARALLEL = 8;
const LABEL = '下載到手機';

// 下載途中換頁再回來，接著顯示同一次的進度。
let running: Promise<number> | null = null;
let percent = 0;
let onProgress: () => void = () => {};

function savedDay(): string | null {
  try {
    return localStorage.getItem(DONE_KEY);
  } catch {
    return null;
  }
}

/** 全部下載，回傳沒存到的檔案數。 */
async function downloadAll(): Promise<number> {
  const root = new URL(import.meta.env.BASE_URL, location.href);
  const res = await fetch(new URL('offline.json', root));
  if (!res.ok) throw new Error(String(res.status));
  const files = (await res.json()) as string[];
  const cache = await caches.open(CACHE_PREFIX + root.pathname);
  await navigator.storage?.persist?.().catch(() => false);
  let next = 0;
  let done = 0;
  let failed = 0;
  const worker = async () => {
    while (next < files.length) {
      const url = new URL(files[next++], root);
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error(String(r.status));
        // 轉過址的（Cloudflare 把 guide.html 轉到 /guide）：回應不能直接拿來開頁面，重包一份，兩個網址都存。
        if (r.redirected) {
          const body = await r.blob();
          const copy = () => new Response(body, { headers: { 'content-type': r.headers.get('content-type') ?? '' } });
          await cache.put(url, copy());
          await cache.put(r.url, copy());
        } else await cache.put(url, r);
      } catch {
        failed++;
      }
      percent = Math.floor((++done / files.length) * 100);
      onProgress();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return failed;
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
  const idle = () => {
    const day = savedDay();
    btn.disabled = false;
    btn.textContent = day ? '重新下載' : LABEL;
    note.textContent = day
      ? `${day} 已下載，沒網路也能看。火車時刻和地圖還是要有網路。`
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
        const now = new Date();
        try {
          localStorage.setItem(DONE_KEY, `${now.getMonth() + 1}/${now.getDate()}`);
        } catch {
          // 忽略
        }
        idle();
        return;
      }
      note.textContent = `有 ${failed} 個檔案沒下載到，請再按一次。`;
    } catch {
      note.textContent = '下載不了，請確認有網路，或手機空間夠不夠，再按一次。';
    }
    btn.disabled = false;
    btn.textContent = LABEL;
  };
  btn.addEventListener('click', () => {
    percent = 0;
    running = downloadAll().finally(() => { running = null; });
    void follow(running);
  });
  if (running) void follow(running);
  else idle();
  return h('section', 'sec', undefined, btn, note);
}
