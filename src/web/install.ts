// 「安裝到手機」說明頁（install.html，網址 /install 可以直接貼給網友）：分頁切換、自動選手機和瀏覽器、下載到手機。
// 步驟依 Apple、Google 官方說明（2026-12-16 核對），改文字在 install.html。
import { offlineBlock } from './offline';

type Tab = 'ios' | 'and' | 'off';
const TABS: Tab[] = ['ios', 'and', 'off'];
const ua = navigator.userAgent;
const $ = (id: string) => document.getElementById(id)!;
const all = (sel: string) => document.querySelectorAll<HTMLElement>(sel);

function show(tab: Tab): void {
  for (const t of TABS) {
    $(t).hidden = t !== tab;
    $(`t-${t}`).setAttribute('aria-selected', String(t === tab));
  }
  $('tips').hidden = tab === 'off';
  all('.i').forEach((e) => { e.hidden = tab !== 'ios'; });
}

function browser(chrome: boolean): void {
  all('.saf').forEach((e) => { e.hidden = chrome; });
  all('.chr').forEach((e) => { e.hidden = !chrome; });
  $('t-saf').setAttribute('aria-selected', String(!chrome));
  $('t-chr').setAttribute('aria-selected', String(chrome));
}

for (const t of TABS) $(`t-${t}`).addEventListener('click', () => show(t));
$('t-saf').addEventListener('click', () => browser(false));
$('t-chr').addEventListener('click', () => browser(true));
browser(/CriOS/.test(ua)); // iPhone 的 Chrome
// 用 #save：和區塊 id（off）同名的話，瀏覽器會自己往下捲到那一區。
show(location.hash === '#save' ? 'off' : /Android/i.test(ua) ? 'and' : 'ios');
$('inapp').hidden = !/\bLine\/|FBAN|FBAV|FB_IAB|Instagram/.test(ua);
$('download').append(offlineBlock() ?? '這個瀏覽器不能下載，請改用 Safari 或 Chrome 打開。');

// 安卓 Chrome 支援時，給一顆直接安裝的按鈕（型別不在 TypeScript 內建的 DOM 裡）
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  const btn = $('install');
  btn.hidden = false;
  btn.onclick = () => {
    btn.hidden = true;
    void (e as Event & { prompt(): Promise<unknown> }).prompt();
  };
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
