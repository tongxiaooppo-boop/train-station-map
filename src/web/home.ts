// 首頁：6 張入口圖卡＋大字切換（介面見 ./ui.ts）。圖示：public/illustrations/<id>.png 插圖，載入失敗退回行內 SVG 線條圖（dom.illustIcon）。
import type { CoreData } from './data';
import { h, illustIcon } from './dom';
import { isBig, setBig } from './prefs';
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

export const HOME_CARDS: HomeCard[] = [
  {
    id: 'near', title: '我附近', sub: '最近車站、吃東西', view: { kind: 'near' },
    // 定位針
    icon: `${SVG_OPEN}<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>`,
  },
  {
    id: 'home', title: '回家', sub: '最近車站到家的班次', view: { kind: 'goHome' },
    // 房子
    icon: `${SVG_OPEN}<path d="M3.5 11.5 12 4l8.5 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/></svg>`,
  },
  {
    id: 'train', title: '查火車', sub: '下一班、票價', view: { kind: 'trainStart' },
    // 火車
    icon: `${SVG_OPEN}<rect x="5" y="3.5" width="14" height="13" rx="3"/><path d="M5 11h14"/><circle cx="9" cy="14" r="0.6"/><circle cx="15" cy="14" r="0.6"/><path d="m8 20 2-3.5M16 20l-2-3.5"/></svg>`,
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
  {
    id: 'pick', title: '選車站', sub: '北中南東、搜尋站名', view: { kind: 'pick', region: DEFAULT_REGION },
    // 地圖
    icon: `${SVG_OPEN}<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>`,
  },
];

export function renderHome(el: HTMLElement, _data: CoreData, go: Go): void {
  el.classList.add('home');
  // R7-U11：按鈕寫明作用（放大文字／恢復字級），熱區 48px、框線加深
  const big = h('button', 'big-toggle');
  big.type = 'button';
  const sync = () => {
    const on = isBig();
    big.textContent = on ? '恢復字級' : '放大文字';
    big.setAttribute('aria-pressed', String(on));
    big.classList.toggle('on', on);
  };
  sync();
  big.addEventListener('click', () => {
    setBig(!isBig());
    sync();
  });
  const top = h('div', 'home-top', undefined, h('h1', 'home-title', '坐火車逛逛'), big);

  const cards = HOME_CARDS.map((card) => {
    const b = h('button', `home-card c-${card.id}`);
    b.type = 'button';
    const ic = illustIcon('hc-icon', card.id, card.icon);
    b.append(ic, h('span', 'hc-text', undefined, h('span', 'hc-title', card.title), h('span', 'hc-sub', card.sub)));
    b.addEventListener('click', () => go(card.view));
    return b;
  });
  el.replaceChildren(top, h('div', 'home-grid', undefined, ...cards));
}
