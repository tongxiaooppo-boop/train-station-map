// 首頁：6 張入口圖卡＋右上純文字「設定」（介面見 ./ui.ts）。圖示：public/illustrations/<id>.png 插圖，載入失敗退回行內 SVG 線條圖（dom.illustIcon）。
import type { CoreData } from './data';
import { h, illustIcon, signMark } from './dom';
import { homeTrain, isNoTrain, isPlainHome } from './prefs';
import type { Go } from './ui';
import { DEFAULT_REGION } from './view';
import type { View } from './view';

const SVG_OPEN = '<svg viewBox="0 0 24 24" width="52" height="52" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';


interface HomeCard {
  id: string;
  title: string;
  sub: string;
  view: View;
  icon: string;
}

// 順序（12-16 使用者定）：選車站在左上，靠近底圖的新竹；右邊是我附近、一日遊、出站就逛。
export const HOME_CARDS: HomeCard[] = [
  {
    id: 'pick', title: '選車站', sub: '北中南東、搜尋站名', view: { kind: 'pick', region: DEFAULT_REGION },
    // 地圖
    icon: `${SVG_OPEN}<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>`,
  },
  {
    id: 'near', title: '我附近', sub: '最近車站、回家、吃東西', view: { kind: 'near' },
    // 定位針
    icon: `${SVG_OPEN}<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>`,
  },
  {
    id: 'train', title: '查火車', sub: '下一班、票價', view: { kind: 'trainStart' },
    // 火車
    icon: `${SVG_OPEN}<rect x="5" y="3.5" width="14" height="13" rx="3"/><path d="M5 11h14"/><circle cx="9" cy="14" r="0.6"/><circle cx="15" cy="14" r="0.6"/><path d="m8 20 2-3.5M16 20l-2-3.5"/></svg>`,
  },
  {
    id: 'trip', title: '一日遊', sub: '排好行程，照著走', view: { kind: 'trips' },
    // 路線：起點、彎路、終點旗子
    icon: `${SVG_OPEN}<circle cx="5.5" cy="18.5" r="2"/><path d="M7.5 18.5h7a3.5 3.5 0 0 0 0-7h-5a3.2 3.2 0 0 1 0-6.4H15"/><path d="M17 10V3l4.5 2L17 7"/></svg>`,
  },
  {
    id: 'market', title: '菜市場', sub: '我附近，或下車走路就到', view: { kind: 'markets', region: DEFAULT_REGION },
    // 菜籃
    icon: `${SVG_OPEN}<path d="M3.5 10h17l-1.8 9.5H5.3z"/><path d="M8 10l3-6M16 10l-3-6"/><path d="M9.5 13.5v3M14.5 13.5v3"/></svg>`,
  },
  {
    id: 'stroll', title: '出站就逛', sub: '景點、老街、夜市', view: { kind: 'stroll', region: DEFAULT_REGION, filter: 'all' },
    // 老街屋頂
    icon: `${SVG_OPEN}<path d="M2.5 11 12 4.5 21.5 11"/><path d="M5 11v9h14v-9"/><path d="M9 20v-5h6v5"/><path d="M3 14.5h2M19 14.5h2"/></svg>`,
  },
];

export function renderHome(el: HTMLElement, _data: CoreData, go: Go): void {
  el.classList.add('home');
  // 12-16 使用者定：標題列只留純文字「設定」（大字、安裝、下載、家裡的車站在 ./settings.ts；回家在「我附近」）。
  const set = h('button', 'home-set', '設定');
  set.type = 'button';
  set.addEventListener('click', () => go({ kind: 'settings' }));
  const top = h('div', 'home-top', undefined, h('h1', 'home-title', '坐火車逛逛'), signMark('sign-home'), set);

  const cards = HOME_CARDS.map((card) => {
    const b = h('button', `home-card c-${card.id}`);
    b.type = 'button';
    const ic = illustIcon('hc-icon', card.id, card.icon);
    b.append(ic, h('span', 'hc-text', undefined, h('span', 'hc-title', card.title), h('span', 'hc-sub', card.sub)));
    b.addEventListener('click', () => go(card.view));
    return b;
  });
  const train = new Image(760, 365);
  train.className = 'home-train';
  train.alt = '';
  train.src = `${import.meta.env.BASE_URL}illustrations/train-${homeTrain(new Date())}.webp`; // 每天換一台或固定一台（設定頁，12-18）
  const body = h('div', isPlainHome() ? 'home-body plain' : 'home-body', undefined, top, train, h('div', 'home-grid', undefined, ...cards));
  el.replaceChildren(body);
  if (isNoTrain()) {
    fitNoTrain(body);
    bindResize();
  }
}

// 設定選「不顯示火車」（使用者 12-17 定）：最下排兩格位置、大小都不變，上面四格分掉火車空出來的高度。
// 先照有火車排一次，量最下排的高度，固定下來再拿掉火車（樣式 .notrain、--last）。
function fitNoTrain(body: HTMLElement): void {
  body.classList.remove('notrain');
  const last = body.querySelector<HTMLElement>('.home-card:last-child');
  const hgt = last?.getBoundingClientRect().height ?? 0;
  if (hgt <= 0) return; // 還沒顯示在畫面上：維持有火車
  body.style.setProperty('--last', `${hgt}px`);
  body.classList.add('notrain');
}

let resizeBound = false;
function bindResize(): void {
  if (resizeBound) return;
  resizeBound = true;
  addEventListener('resize', () => {
    const body = document.querySelector<HTMLElement>('.home-body.notrain');
    if (body) fitNoTrain(body);
  });
}
