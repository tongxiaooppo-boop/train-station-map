// 我附近（D17，介面與規則見 ./ui.ts 的 near.ts 段）。
// 隱私：位置只存在這裡的模組變數（記憶體），不寫網址、localStorage，也不送出；localStorage 只存家裡的車站 id。
import { DEFAULT_RADIUS_M, estimateMinutes } from '../shared/geo';
import { directionsUrl, nearMeSearchUrl } from '../shared/gmaps';
import { nearbyFor, nearestStations } from '../shared/nearby';
import type { LatLng, Poi } from '../shared/types';
import type { CoreData } from './data';
import { h, link, simpleHeader, stationById } from './dom';
import { isNoiseSpot } from './rank';
import { disposeListMap, foodCredit, foodEmpty, foodPaging, foodSubRow, renderPoiCard } from './list';
import { stationBrowser } from './search';
import type { Go } from './ui';
import { NEAR_ACTIONS, formatDistance, nearListTitle, poiInGroup, viewToHash } from './view';
import type { FoodSub, PoiGroup } from './view';
import type { View } from './view';

export const HOME_KEY = 'train.homeStationId' as const;

let cached: LatLng | null = null;
let cachedAt = 0;
/** C12：模組快取的時效，和瀏覽器 maximumAge 一致；過期就重新定位（搭車移動後按「最近車站」不會沿用舊位置）。 */
const POSITION_TTL_MS = 60_000;

export function getHome(data: CoreData): string | null {
  let id: string | null = null;
  try {
    id = localStorage.getItem(HOME_KEY);
  } catch {
    return null;
  }
  return id && data.stations.some((s) => s.id === id) ? id : null;
}

export function setHome(id: string): void {
  try {
    localStorage.setItem(HOME_KEY, id);
  } catch {
    // 無痕模式等無法寫入時忽略，下次再設定。
  }
}

export function getPosition(force?: boolean): Promise<LatLng> {
  if (cached && force !== true && Date.now() - cachedAt < POSITION_TTL_MS) return Promise.resolve(cached);
  return new Promise<LatLng>((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('這個瀏覽器不能定位'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        cached = { lat: p.coords.latitude, lng: p.coords.longitude };
        cachedAt = Date.now();
        resolve(cached);
      },
      (e) => {
        const msg = e.code === 1 ? '沒有定位權限，請到瀏覽器設定允許這個網站使用位置'
          : e.code === 2 ? '目前抓不到位置，請到室外或開啟 GPS 再試'
            : e.code === 3 ? '定位逾時，請再試一次'
              : '目前抓不到位置，請到室外或開啟 GPS 再試';
        reject(new Error(msg));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  });
}

function button(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function errorBody(message: string, retry: () => void): HTMLElement {
  return h('main', 'body', undefined,
    h('p', 'note warn', message),
    button('btn-primary', '再試一次', retry),
    h('p', 'note', '也可以回首頁用搜尋找車站'));
}

export async function renderNear(el: HTMLElement, data: CoreData, go: Go): Promise<void> {
  const hash = location.hash;
  const back = () => go({ kind: 'overview' });
  const redraw = (force: boolean) => {
    if (force) cached = null;
    void renderNear(el, data, go).catch(() => undefined);
  };
  const relocate = button('btn-small', '重新定位', () => {
    cached = null;
    el.replaceChildren(
      simpleHeader('我附近', back),
      h('main', 'body', undefined, h('p', 'note', '定位中…')));
    getPosition(true).then(
      () => { if (location.hash === hash) redraw(false); },
      (e: Error) => {
        if (location.hash !== hash) return;
        el.replaceChildren(simpleHeader('我附近', back, { right: relocate }), errorBody(e.message, () => redraw(true)));
      },
    );
  });
  const header = () => simpleHeader('我附近', back, { right: relocate });

  el.replaceChildren(header(), h('main', 'body', undefined, h('p', 'note', '定位中…')));
  let pos: LatLng;
  try {
    pos = await getPosition();
  } catch (e) {
    if (location.hash !== hash) return;
    el.replaceChildren(header(), errorBody((e as Error).message, () => redraw(true)));
    return;
  }
  if (location.hash !== hash) return;

  const [first, ...others] = nearestStations(data.stations, pos, 3);
  if (!first) {
    el.replaceChildren(header(), errorBody('找不到車站資料', () => redraw(true)));
    return;
  }
  const nearest = first.station;

  const stationCard = h('section', 'near-station', undefined,
    h('div', 'near-label', '最近的車站'),
    h('div', 'near-name', nearest.name),
    h('div', 'near-dist', `${formatDistance(first.m)}・步行 ${estimateMinutes(first.m, 'walk')} 分`),
    h('div', 'near-actions', undefined,
      button('btn-primary', '看車站周邊', () => go({ kind: 'station', stationId: nearest.id })),
      link('走到車站', directionsUrl(null, nearest, 'walking'))));
  if (others.length > 0) {
    stationCard.append(
      h('div', 'near-label', '其他附近車站'),
      h('div', 'chip-row', undefined, ...others.map(({ station, m }) => {
        const chip = button('chip', `${station.name}・${formatDistance(m)}`, () => go({ kind: 'station', stationId: station.id }));
        return chip;
      })));
  }

  const homeBox = h('section', 'sec', undefined, h('h2', 'sec-title', '回家'));
  const showPicker = () => {
    homeBox.replaceChildren(
      h('h2', 'sec-title', '回家'),
      h('p', 'note', '先設定家裡的車站（只存在這支手機）'),
      stationBrowser(data, '輸入家裡的車站', (st) => {
        setHome(st.id);
        go({ kind: 'train', stationId: nearest.id, toId: st.id });
      }));
  };
  const homeId = getHome(data);
  const homeSt = homeId ? stationById(data, homeId) : undefined;
  if (!homeId || !homeSt) {
    // 先收成一顆鈕，不然整排縣市會把「吃東西」擠到很下面
    homeBox.append(
      button('btn-primary btn-light', '設定家裡的車站', showPicker),
      h('p', 'note', '設一次就好，之後在這裡直接查回家的火車。'));
  } else if (homeId !== nearest.id) {
    homeBox.append(
      button('btn-primary', `${nearest.name} → ${homeSt.name} 的車次`, () => go({ kind: 'train', stationId: nearest.id, toId: homeId })),
      button('btn-small btn-light', '換家裡的車站', showPicker));
  } else {
    homeBox.append(
      h('p', 'note', '你就在家裡的車站附近'),
      button('btn-small btn-light', '換家裡的車站', showPicker));
  }

  const grid = h('div', 'near-grid near-grid-one', undefined, ...NEAR_ACTIONS.map((a) => {
    const tile = h('button', `near-tile g-${a.group}`, undefined,
      h('div', 'near-tile-label', a.label),
      h('div', 'near-tile-desc', a.desc));
    tile.type = 'button';
    tile.addEventListener('click', () => go({ kind: 'nearList', group: a.group, sub: a.sub }));
    return tile;
  }));

  el.replaceChildren(
    header(),
    h('main', 'body', undefined,
      stationCard,
      homeBox,
      grid,
      h('p', 'note', '位置只在這支手機上計算，不會傳出去。地點只收各車站 2 公里內的資料。')));
}

export function renderNearList(
  el: HTMLElement,
  data: CoreData,
  v: Extract<View, { kind: 'nearList' }>,
  go: Go,
): Promise<void> {
  const { group, sub } = v;
  return renderNearItems(el, data, go, {
    title: nearListTitle(group, sub),
    group,
    back: () => go({ kind: 'near' }),
    foodSub: group === 'food' ? (sub as FoodSub) : undefined,
    pick: (p) => poiInGroup(p, group, sub) && !isNoiseSpot(p, ''),
  });
}

/** 我附近的景點＋夜市（景點排除雜訊）。 */
export function renderNearStroll(el: HTMLElement, data: CoreData, go: Go): Promise<void> {
  return renderNearItems(el, data, go, {
    title: '附近的景點、夜市',
    group: 'spot',
    back: () => go({ kind: 'overview' }),
    pick: (p) => p.kind === 'nightmarket' || p.kind === 'temple' || (p.kind === 'spot' && !isNoiseSpot(p, '')), // 同出站就逛：含 R6 名單
  });
}

interface NearItemsOpts {
  title: string;
  group: PoiGroup;
  back: () => void;
  /** food 組才有：目前的次篩選（顯示次篩選列、看更多、出處行）。 */
  foodSub?: FoodSub;
  pick: (p: Poi) => boolean;
}

async function renderNearItems(el: HTMLElement, data: CoreData, go: Go, o: NearItemsOpts): Promise<void> {
  disposeListMap();
  const hash = location.hash;
  const { group } = o;
  const header = () => simpleHeader(o.title, o.back, { sub: '離你 2 公里內' });
  const retry = () => { void renderNearItems(el, data, go, o).catch(() => undefined); };

  el.replaceChildren(header(), h('main', 'body', undefined, h('p', 'note', '定位中…')));
  let pos: LatLng;
  try {
    pos = await getPosition();
  } catch (e) {
    if (location.hash !== hash) return;
    el.replaceChildren(header(), errorBody((e as Error).message, () => { cached = null; retry(); }));
    return;
  }
  if (location.hash !== hash) return;

  const candidates = [...data.pois.values()].filter(o.pick);
  const entries = nearbyFor(pos, candidates, { radiusM: DEFAULT_RADIUS_M, fallbackN: group === 'food' ? 0 : 5 });
  const items = entries.flatMap((entry) => {
    const poi = data.pois.get(entry.poiId);
    return poi ? [{ poi, entry }] : [];
  });
  const inside = items.filter((x) => !x.entry.outside).length;

  const notes: HTMLElement[] = [];
  if (items.length > 0 && inside === 0) notes.push(h('p', 'note warn', '2 公里內沒有，以下是最近的地點'));

  const summary = h('div', 'summary', inside > 0 || items.length === 0 ? `離你 2 公里內 ${inside} 處` : `最近的 ${items.length} 處`);
  let list: HTMLElement;
  const tail: HTMLElement[] = [];
  let subRow: HTMLElement | null = null;
  if (o.foodSub !== undefined) {
    const fs = o.foodSub;
    subRow = foodSubRow(fs, (s) => go({ kind: 'nearList', group: 'food', sub: s }));
    list = h('ul', 'poi-list');
    if (items.length === 0) list.append(foodEmpty(fs, nearMeSearchUrl('小吃')));
    else {
      const more = foodPaging(list, items, (n, entry) => renderPoiCard(n, 'here', entry, data), () => undefined);
      if (more) tail.push(more);
    }
    tail.push(foodCredit());
  } else {
    list = h('ul', 'poi-list', undefined, ...items.map(({ entry }, i) => renderPoiCard(i + 1, 'here', entry, data)));
    if (items.length === 0) list.append(h('li', 'empty', '附近沒有這類地點'));
  }

  // 不畫小地圖（使用者 12-10）：地圖圖磚要向 OSM 下載使用者附近的圖，會透露大略位置；要看路用每筆的「看地圖／步行導航」開 Google 地圖。
  el.replaceChildren(header(), h('main', `body g-${group}`, undefined, subRow, summary, ...notes, list, ...tail));
}

/** 回家：定位 → 最近站 → 家的車次；沒設家先設定。 */
export async function renderGoHome(el: HTMLElement, data: CoreData, go: Go): Promise<void> {
  const hash = location.hash;
  const header = () => simpleHeader('回家', () => go({ kind: 'overview' }));
  const retry = () => { void renderGoHome(el, data, go).catch(() => undefined); };

  el.replaceChildren(header(), h('main', 'body', undefined, h('p', 'note', '定位中…')));
  let pos: LatLng;
  try {
    pos = await getPosition();
  } catch (e) {
    if (location.hash !== hash) return;
    el.replaceChildren(header(), errorBody((e as Error).message, () => { cached = null; retry(); }));
    return;
  }
  if (location.hash !== hash) return;

  const first = nearestStations(data.stations, pos, 1)[0];
  if (!first) {
    el.replaceChildren(header(), errorBody('找不到車站資料', () => { cached = null; retry(); }));
    return;
  }
  const nearest = first.station;
  const toTrain = (homeId: string) => location.replace(viewToHash({ kind: 'train', stationId: nearest.id, toId: homeId }));

  const homeId = getHome(data);
  if (homeId && homeId !== nearest.id) {
    toTrain(homeId);
    return;
  }
  const showPicker = () => {
    el.replaceChildren(header(), h('main', 'body', undefined,
      h('p', 'note', '先設定家裡的車站（只存在這支手機）'),
      stationBrowser(data, '輸入家裡的車站', (st) => {
        setHome(st.id);
        if (st.id === nearest.id) retry();
        else toTrain(st.id);
      })));
  };
  if (!homeId) {
    showPicker();
    return;
  }
  el.replaceChildren(header(), h('main', 'body', undefined,
    h('p', 'note', '你就在家裡的車站附近'),
    button('btn-small btn-light', '換家裡的車站', showPicker)));
}
