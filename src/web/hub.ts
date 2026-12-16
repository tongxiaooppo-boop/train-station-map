// 菜市場／出站就逛：分區站卡清單（介面見 ./ui.ts 的 hub.ts 段）。圖示：插圖 market／stroll.png，載入失敗退回行內 SVG 線條圖（dom.illustIcon）。
import { estimateMinutes } from '../shared/geo';
import { REGIONS } from '../shared/regions';
import type { RegionId } from '../shared/regions';
import type { CoreData } from './data';
import { countLine, h, illustIcon, simpleHeader } from './dom';
import { kindsOf, rankStations } from './rank';
import { shuttleCard, visibleShuttles } from './shuttle';
import type { Go } from './ui';
import { formatDistance, viewToHash } from './view';
import type { StrollFilter, View } from './view';

const SVG_OPEN = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const MARKET_ICON = `${SVG_OPEN}<path d="M3.5 10h17l-1.8 9.5H5.3z"/><path d="M8 10l3-6M16 10l-3-6"/><path d="M9.5 13.5v3M14.5 13.5v3"/></svg>`;
const STROLL_ICON = `${SVG_OPEN}<path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>`;

const FILTERS: { id: StrollFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'spot', label: '景點' },
  { id: 'nightmarket', label: '夜市' },
];

function button(cls: string, text: string | undefined, onClick: () => void, ...children: (Node | null)[]): HTMLButtonElement {
  const b = h('button', cls, text, ...children);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

export function renderHub(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'markets' | 'stroll' }>, go: Go): void {
  const isMarket = v.kind === 'markets';
  const filter: StrollFilter = v.kind === 'stroll' ? v.filter : 'all';
  const region = v.region;
  const theme = isMarket ? 'market' : 'stroll';
  const viewFor = (r: RegionId, f: StrollFilter): View =>
    isMarket ? { kind: 'markets', region: r } : { kind: 'stroll', region: r, filter: f };

  // 說明卡
  const icon = illustIcon('hub-intro-icon', theme, isMarket ? MARKET_ICON : STROLL_ICON);
  const intro = h('section', 'hub-intro', undefined,
    h('div', 'hub-intro-text', undefined,
      h('h2', 'hub-intro-title', isMarket ? '菜市場' : '出站就逛'),
      h('p', 'hub-intro-desc', isMarket ? '找我附近的，或挑一個下車走路就到的車站' : '景點、老街、夜市，出了車站走幾步就到')),
    icon);

  const nearBtn = button('hub-near', isMarket ? '我附近的菜市場' : '我附近的景點、夜市',
    () => go(isMarket ? { kind: 'nearList', group: 'market', sub: 'market' } : { kind: 'nearStroll' }));

  // 分區分頁
  const seg = h('div', 'seg4', undefined, ...REGIONS.map((r) =>
    button(r.id === region ? 'seg-btn on' : 'seg-btn', r.name, () => {
      if (r.id !== region) location.replace(viewToHash(viewFor(r.id, filter)));
    })));

  const ranked = rankStations(data.stations, data.nearby, data.pois, region, kindsOf(theme, filter));
  const total = REGIONS.reduce((n, r) => n + (r.id === region ? ranked : rankStations(data.stations, data.nearby, data.pois, r.id, kindsOf(theme, filter))).length, 0);

  const body = h('div', 'body hub-body', undefined,
    intro, nearBtn,
    isMarket ? null : shuttleCard('從車站搭車去山上、海邊', visibleShuttles().length, () => go({ kind: 'shuttles', region }), true),
    countLine('h2', 'sec-title', isMarket ? '下車走路就到的車站' : '出站就到的車站', ranked.length, total),
    seg);

  if (!isMarket) {
    body.append(h('div', 'chip-row', undefined, ...FILTERS.map((f) =>
      button(f.id === filter ? 'chip-btn on' : 'chip-btn', f.label, () => {
        if (f.id !== filter) location.replace(viewToHash(viewFor(region, f.id)));
      }))));
  }

  if (ranked.length === 0) {
    body.append(h('p', 'note', '這一區目前沒有資料'));
  } else {
    const list = h('ul', 'hub-list');
    for (const r of ranked) {
      const first = r.items[0];
      // 兩個主題同一種卡：左邊站名與地點，右邊大字距離＋走路分鐘（300 m 內深色）
      const walk = h('div', first.m < 300 ? 'hub-dist hub-dist-near' : 'hub-dist', undefined,
        h('div', 'hub-dist-m', formatDistance(first.m)),
        h('div', 'hub-dist-t', `走 ${estimateMinutes(first.m, 'walk')} 分鐘`));
      let main: HTMLElement;
      let target: View;
      if (isMarket) {
        main = h('div', 'hub-card-main', undefined,
          h('div', 'hub-st', `${r.stationName}站`),
          h('div', 'hub-line', `最近：${first.poi.name}`),
          h('div', 'hub-line', `2 公里內 ${r.items.length} 個菜市場`),
          h('div', 'hub-go', '看菜市場 ›'));
        target = { kind: 'list', stationId: r.stationId, group: 'market', sub: 'market' };
      } else {
        const tag = (kind: string) => h('span', kind === 'nightmarket' ? 'hub-tag night' : 'hub-tag', kind === 'nightmarket' ? '夜市' : kind === 'temple' ? '宮廟' : '景點');
        const second = r.items[1];
        // C14：「全部」篩選時依卡片主地點決定點進去哪個清單——最近的是夜市就開夜市清單，卡片上寫的夜市才看得到。
        const night = filter === 'nightmarket' || (filter === 'all' && first.poi.kind === 'nightmarket');
        const temple = !night && first.poi.kind === 'temple'; // D22：最近的是宮廟就開宮廟清單
        main = h('div', 'hub-card-main', undefined,
          h('div', 'hub-st', `${r.stationName}站`),
          h('div', 'hub-line', undefined, tag(first.poi.kind), document.createTextNode(`最近：${first.poi.name}`)),
          second ? h('div', 'hub-line', undefined, tag(second.poi.kind), document.createTextNode(`還有：${second.poi.name}`)) : null,
          h('div', 'hub-line', `2 公里內 ${r.items.length} 處`),
          h('div', 'hub-go', night ? '看附近夜市 ›' : temple ? '看附近宮廟 ›' : '看附近景點 ›'));
        target = {
          kind: 'list', stationId: r.stationId,
          group: night ? 'market' : temple ? 'temple' : 'spot',
          sub: night ? 'nightmarket' : 'all',
        };
      }
      const card = button('hub-card', undefined, () => go(target), main, walk);
      list.append(h('li', undefined, undefined, card));
    }
    body.append(list);
  }
  if (!isMarket) body.append(h('p', 'note', '車站本身、自行車道、租車行、道路不算。距離為直線距離。'));

  el.replaceChildren(
    simpleHeader(isMarket ? '菜市場' : '出站就逛', () => go({ kind: 'overview' })),
    h('div', isMarket ? 'hub g-market' : 'hub g-spot', undefined, body));
}
