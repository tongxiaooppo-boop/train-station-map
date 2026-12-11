// 車站清單頁（設計稿 A，介面見 ./ui.ts）。
import L from 'leaflet';
import { estimateMinutes, DEFAULT_RADIUS_M } from '../shared/geo';
import { directionsUrl, nearbySearchUrl, placeUrl } from '../shared/gmaps';
import type { LatLng, NearbyEntry, Poi } from '../shared/types';
import type { CoreData } from './data';
import { h, link, stationById, stationHeader } from './dom';
import { isNoiseSpot } from './rank';
import { GROUP_LABEL } from './station';
import type { Go } from './ui';
import { FOOD_PAGE_SIZE, entriesOf, foodTag, formatDistance, templeTag } from './view';
import type { FoodSub, ListSub, MarketSub, PoiGroup, View } from './view';

const GROUPS: PoiGroup[] = ['spot', 'temple', 'food', 'market'];
const SUBS: { sub: MarketSub; label: string }[] = [
  { sub: 'all', label: '全部' },
  { sub: 'market', label: '菜市場' },
  { sub: 'nightmarket', label: '夜市' },
];

const FOOD_SUBS: { sub: FoodSub; label: string }[] = [
  { sub: 'all', label: '全部' },
  { sub: 'snack', label: '傳統小吃' },
  { sub: 'tourism', label: '觀光署推薦' },
  { sub: 'famous', label: '名店' },
];

let miniMap: L.Map | null = null;

/** 離開清單頁時由 main.ts 呼叫，釋放小地圖。 */
export function disposeListMap(): void {
  miniMap?.remove();
  miniMap = null;
}

/** 地圖上大號碼只標最近幾筆，其餘畫小點（全部標會擠成一團）；一開始也只框住這幾筆。 */
const NUMBERED_ON_MAP = 10;
/** 一開始至少看到車站周邊這個半徑（公尺），避免最近幾筆都貼著車站時放太大。 */
const MIN_VIEW_RADIUS_M = 600;
const GROUP_COLOR: Record<PoiGroup, string> = { spot: '#4f6d8a', temple: '#7a4e6e', food: '#a8552e', market: '#5e7a3a' };

function numberIcon(n: number, group: PoiGroup): L.DivIcon {
  const dot = h('div', `num-dot g-${group}`, String(n));
  return L.divIcon({ html: dot, className: 'num-icon', iconSize: [26, 26], iconAnchor: [13, 13] });
}

/** 清單小地圖（車站清單與我附近共用）：圓心、2 km 虛線圈、編號圓點；由 disposeListMap 釋放。 */
export function buildMiniMap(
  div: HTMLElement,
  center: LatLng,
  centerKind: 'station' | 'me',
  items: { poi: Poi; entry: NearbyEntry }[],
  group: PoiGroup,
): void {
  disposeListMap(); // 同一頁重畫（重試、同網址再進）時，舊的 Leaflet 實例先釋放
  const map = L.map(div, { zoomControl: false, attributionControl: false, zoomSnap: 0.25 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  L.control.attribution({ position: 'bottomright', prefix: false }).addAttribution('© OpenStreetMap contributors').addTo(map);
  const centerIcon = L.divIcon({
    html: h('div', centerKind === 'me' ? 'me-dot' : 'st-dot'),
    className: 'num-icon',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
  L.marker([center.lat, center.lng], { icon: centerIcon, interactive: false }).addTo(map);
  L.circle([center.lat, center.lng], {
    radius: DEFAULT_RADIUS_M, color: '#6e645a', weight: 1.5, dashArray: '6 6', fill: false, interactive: false,
  }).addTo(map);
  // circle.getBounds() 需要地圖已有視角，第一次 fitBounds 前不能用；直接由座標算 2 km 圈外框。
  const circleBounds = L.latLng(center.lat, center.lng).toBounds(DEFAULT_RADIUS_M * 2);
  const points: L.LatLngTuple[] = [[center.lat, center.lng]];
  // 先畫小點（第 11 筆以後），再畫大號碼，號碼才會蓋在上面
  items.forEach(({ poi }, i) => {
    if (i < NUMBERED_ON_MAP) return;
    L.circleMarker([poi.lat, poi.lng], {
      radius: 5, color: '#fffdf9', weight: 1.5, fillColor: GROUP_COLOR[group], fillOpacity: 0.9, interactive: false,
    }).addTo(map);
  });
  items.forEach(({ poi }, i) => {
    if (i >= NUMBERED_ON_MAP) return;
    L.marker([poi.lat, poi.lng], { icon: numberIcon(i + 1, group), interactive: false }).addTo(map);
    points.push([poi.lat, poi.lng]);
  });
  // 一開始框住車站＋最近 10 筆（至少 600 m 範圍）；2 km 圈仍畫著，想看全部用手指縮小
  const nearBounds = L.latLngBounds(points).extend(L.latLng(center.lat, center.lng).toBounds(MIN_VIEW_RADIUS_M * 2));
  const bounds = items.length === 0 ? circleBounds : nearBounds;
  map.fitBounds(bounds, { padding: [16, 16] });
  miniMap = map;
  // 面板剛顯示時尺寸可能還沒定，下一個 frame 再校正一次。
  requestAnimationFrame(() => { if (miniMap === map) { map.invalidateSize(); map.fitBounds(bounds, { padding: [16, 16] }); } });
}

export function renderPoiCard(
  n: number,
  origin: LatLng | 'here' | undefined,
  entry: { poiId: string; m: number; outside?: true },
  data: CoreData,
): HTMLElement {
  const poi = data.pois.get(entry.poiId);
  const li = h('li', 'poi-card');
  if (!poi) return li;
  const dist = `${formatDistance(entry.m)}${entry.outside ? '（超過 2 公里）' : ''}・步行 ${estimateMinutes(entry.m, 'walk')} 分`;
  // R7-U1：兩顆有框大按鈕（熱區 >= 48px、間距 12px），避免長輩點錯
  const tag = foodTag(poi) ?? templeTag(poi);
  const links = h('div', 'poi-links', undefined, link('看地圖', placeUrl(poi), 'poi-btn'));
  if (origin) links.append(link('步行導航', directionsUrl(origin === 'here' ? null : origin, poi, 'walking'), 'poi-btn poi-btn-go'));
  li.append(
    h('div', 'num-dot', String(n)),
    h('div', 'poi-main', undefined,
      h('div', 'poi-name', poi.name),
      tag ? h('div', 'poi-tag' + (poi.awards ? ' famous' : ''), tag) : null,
      h('div', 'poi-dist', dist),
      poi.hours ? h('div', 'poi-hours', poi.hours) : null,
      links),
  );
  return li;
}

const UNIT_NAME: Record<PoiGroup, string> = { spot: '處景點', temple: '座宮廟', food: '家店', market: '處市場' };
const FOOD_UNIT: Record<FoodSub, string> = { all: '家店', snack: '家傳統小吃', tourism: '家觀光署推薦餐廳', famous: '家名店' };
const SUB_NAME: Record<MarketSub, string> = { all: '處市場', market: '處菜市場', nightmarket: '處夜市' };

/**
 * 清單摘要（R7-U10）：「2 公里內有 102 處景點，從最近的開始」；全部超過 2 公里時「附近最近的 3 處景點，從最近的開始」。
 * food 組單位依 sub：all '家店'、snack '家傳統小吃'、tourism '家觀光署推薦餐廳'、famous '家名店'（例「2 公里內有 85 家店，從最近的開始」）。
 */
export function summaryText(group: PoiGroup, sub: ListSub, inside: number, total: number): string {
  const unit = group === 'market' ? SUB_NAME[sub as MarketSub]
    : group === 'food' ? (FOOD_UNIT[sub as FoodSub] ?? FOOD_UNIT.all)
      : UNIT_NAME[group];
  if (total === 0) return `2 公里內沒有${unit.slice(1)}`; // 例「2 公里內沒有店」「2 公里內沒有名店」
  if (inside > 0) return `2 公里內有 ${inside} ${unit}，從最近的開始`;
  return `最近的 ${total} ${unit}，從最近的開始`;
}

/** 吃東西次篩選一排（清單頁與我附近共用）：全部／傳統小吃／觀光署推薦／名店；4 顆排 2×2。 */
export function foodSubRow(current: FoodSub, onPick: (s: FoodSub) => void): HTMLElement {
  return h('div', 'subrow subrow-2', undefined, ...FOOD_SUBS.map(({ sub: s, label }) => {
    const b = h('button', `sub-btn${s === current ? ' on' : ''}`, label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(s === current));
    b.addEventListener('click', () => onPick(s));
    return b;
  }));
}

/**
 * 吃東西清單分頁（清單頁與我附近共用）：先顯示前 FOOD_PAGE_SIZE 筆卡片到 list，
 * 回傳「看更多（還有 N 家）」按鈕（沒有剩下就回 null）；每按一次多顯示一頁並呼叫 onShown（重畫小地圖）。
 */
export function foodPaging(
  list: HTMLElement,
  items: { poi: Poi; entry: NearbyEntry }[],
  makeCard: (n: number, entry: NearbyEntry) => HTMLElement,
  onShown: (shown: { poi: Poi; entry: NearbyEntry }[]) => void,
): HTMLElement | null {
  let shown = 0;
  const wrap = h('div', 'more-wrap');
  const show = () => {
    const next = Math.min(shown + FOOD_PAGE_SIZE, items.length);
    for (let i = shown; i < next; i++) list.append(makeCard(i + 1, items[i].entry));
    shown = next;
  };
  show();
  if (shown >= items.length) return null;
  const btn = h('button', 'btn-primary more-btn', '');
  btn.type = 'button';
  const label = () => { btn.textContent = `看更多（還有 ${items.length - shown} 家）`; };
  label();
  btn.addEventListener('click', () => {
    show();
    if (shown >= items.length) btn.remove();
    else label();
    onShown(items.slice(0, shown));
  });
  wrap.append(btn);
  return wrap;
}
/** 吃東西清單最下方出處行。 */
export function foodCredit(): HTMLElement {
  return h('p', 'note credit', '小吃資料 © OpenStreetMap 貢獻者（ODbL）；名店認證：500碗、500盤、500甜、米其林必比登推介得獎店');
}

/** 宮廟清單最下方：收錄範圍與出處（D22）。 */
export function templeCredit(): HTMLElement {
  return h('p', 'note credit', '只列比較有名的大廟。資料：內政部全國宗教資訊網、交通部觀光署、文化部文化資產局、© OpenStreetMap 貢獻者（ODbL）');
}

/** 吃東西 0 筆時的空白項目：all → 附近尚未收錄傳統小吃＋ Google 按鈕；其他 sub → 這一類 2 公里內沒有。 */
export function foodEmpty(sub: FoodSub, googleUrl: string): HTMLElement {
  if (sub !== 'all') return h('li', 'empty', '這一類 2 公里內沒有');
  return h('li', 'empty', undefined,
    h('p', undefined, '附近尚未收錄傳統小吃'),
    link('Google 找附近小吃', googleUrl, 'poi-btn'));
}

export function renderList(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'list' }>, go: Go): void {
  disposeListMap();
  const { stationId, group, sub } = v;
  const st = stationById(data, stationId);

  const trainBtn = h('button', 'btn-small', '查車次');
  trainBtn.type = 'button';
  trainBtn.addEventListener('click', () => go({ kind: 'train', stationId }));

  const segment = h('div', 'segment', undefined, ...GROUPS.map((g) => {
    const b = h('button', `seg-btn g-${g}${g === group ? ' on' : ''}`, GROUP_LABEL[g]);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(g === group));
    b.addEventListener('click', () => go({ kind: 'list', stationId, group: g, sub: 'all' }));
    return b;
  }));

  const subRow = group === 'food'
    ? foodSubRow(sub as FoodSub, (s) => go({ kind: 'list', stationId, group, sub: s }))
    : group === 'market'
    ? h('div', 'subrow', undefined, ...SUBS.map(({ sub: s, label }) => {
      const b = h('button', `sub-btn${s === sub ? ' on' : ''}`, label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(s === sub));
      b.addEventListener('click', () => go({ kind: 'list', stationId, group, sub: s }));
      return b;
    }))
    : null;

  const items = entriesOf(data.nearby[stationId] ?? [], data.pois, group, sub)
    .filter(({ poi }) => !isNoiseSpot(poi, st?.name ?? '')); // 車站本身、自行車道等不算景點（同出站就逛）
  const inside = items.filter((x) => !x.entry.outside).length;
  const mapDiv = h('div', 'mini-map');

  const notes: HTMLElement[] = [];
  if (items.length > 0 && inside === 0) notes.push(h('p', 'note warn', '2 公里內沒有，以下是最近的地點'));

  const summary = h('div', 'summary', summaryText(group, sub, inside, items.length));
  let list: HTMLElement;
  let more: HTMLElement | null = null;
  const tail: HTMLElement[] = [];
  let shownItems = items;
  if (group === 'food') {
    list = h('ul', 'poi-list');
    if (items.length === 0) list.append(foodEmpty(sub as FoodSub, nearbySearchUrl(st?.name ?? stationId, '小吃')));
    else {
      shownItems = items.slice(0, FOOD_PAGE_SIZE);
      more = foodPaging(list, items, (n, entry) => renderPoiCard(n, st, entry, data),
        (shown) => { if (st) buildMiniMap(mapDiv, st, 'station', shown, group); });
    }
    if (more) tail.push(more);
    tail.push(foodCredit());
  } else {
    list = h('ul', 'poi-list', undefined, ...items.map(({ entry }, i) => renderPoiCard(i + 1, st, entry, data)));
    if (items.length === 0) list.append(h('li', 'empty', '這個分類目前沒有資料'));
    if (group === 'temple') tail.push(templeCredit());
  }

  el.replaceChildren(
    stationHeader(data, stationId, go, { right: trainBtn }),
    // R7-U10：摘要放地圖上方，進頁就知道清單從最近的排起
    h('main', `body g-${group}`, undefined, segment, subRow, summary, ...notes, mapDiv, list, ...tail),
  );

  if (!st) return;
  buildMiniMap(mapDiv, st, 'station', shownItems, group);
}
