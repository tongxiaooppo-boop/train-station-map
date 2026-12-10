// 桌面版＝模擬手機（使用者 2026-12-10：桌面進去也跟手機版一樣，模擬手機寬＋高）。
// 桌面瀏覽器（有滑鼠、視窗夠寬）打開時，頁面只放一個手機大小的框，用 iframe 載入同一網址加 ?app=1；
// 框裡的程式和在手機上完全相同（fixed 版面、100dvh、大字 zoom 都以框的尺寸計算）。外層網址的 # 跟著框裡同步，重新整理或分享連結會回到同一畫面。

export const PHONE_W = 390;
export const PHONE_H = 844;

/** 是否要套手機框：最上層視窗、沒有 ?app、有滑鼠（pointer: fine）、視窗寬度 ≥ 700。 */
export function shouldFrame(o: { isTop: boolean; search: string; finePointer: boolean; width: number }): boolean {
  if (!o.isTop) return false;
  if (new URLSearchParams(o.search).has('app')) return false;
  return o.finePointer && o.width >= 700;
}

/** 框內網址：保留原本的 query（加上 app=1）與 hash。 */
export function frameSrc(pathname: string, search: string, hash: string): string {
  const q = new URLSearchParams(search);
  q.set('app', '1');
  return `${pathname}?${q.toString()}${hash}`;
}

/** 套上手機框就回傳 true（呼叫端不要再啟動 App）。 */
export function mountDeskFrame(): boolean {
  const ok = shouldFrame({
    isTop: window.top === window,
    search: location.search,
    finePointer: matchMedia('(pointer: fine)').matches,
    width: window.innerWidth,
  });
  if (!ok) return false;
  document.documentElement.classList.add('desk');
  const frame = document.createElement('iframe');
  frame.className = 'desk-phone';
  frame.title = '坐火車逛逛';
  frame.allow = 'geolocation';
  frame.src = frameSrc(location.pathname, location.search, location.hash);
  const wrap = document.createElement('div');
  wrap.className = 'desk-wrap';
  wrap.append(frame);
  document.body.replaceChildren(wrap);
  // 框裡換頁 → 外層網址的 # 跟著換（replaceState，不另外增加上一頁紀錄；上一頁由框內歷史負責）
  frame.addEventListener('load', () => {
    try {
      const w = frame.contentWindow;
      if (!w) return;
      const sync = () => {
        if (w.location.pathname !== location.pathname) return;
        history.replaceState(null, '', location.pathname + location.search + w.location.hash);
      };
      w.addEventListener('hashchange', sync);
      sync();
    } catch {
      /* 跨來源（不應發生）就不同步 */
    }
  });
  return true;
}
