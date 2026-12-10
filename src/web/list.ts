// 車站清單頁（設計稿 A，介面見 ./ui.ts）。
import L from 'leaflet';
import { estimateMinutes, DEFAULT_RADIUS_M } from '../shared/geo';
import { directionsUrl, placeUrl } from '../shared/gmaps';
import type { LatLng, NearbyEntry, Poi } from '../shared/types';
import type { CoreData } from './data';
import { h, link, stationById, stationHeader } from './dom';
import { isNoiseSpot } from './rank';
import { GROUP_LABEL } from './station';
import type { Go } from './ui';
import { entriesOf, formatDistance } from './view';
import type { MarketSub, PoiGroup, View } from './view';

const GROUPS: PoiGroup[] = ['spot', 'food', 'market'];
const SUBS: { sub: MarketSub; label: string }[] = [
  { sub: 'all', label: '全部' },
  { sub: 'market', label: '菜市場' },
  { sub: 'nightmarket', label: '夜市' },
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
const GROUP_COLOR: Record<PoiGroup, string> = { spot: '#4f6d8a', food: '#a8552e', market: '#5e7a3a' };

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
  origin: LatLng | undefined,
  entry: { poiId: string; m: number; outside?: true },
  data: CoreData,
): HTMLElement {
  const poi = data.pois.get(entry.poiId);
  const li = h('li', 'poi-card');
  if (!poi) return li;
  const dist = `${formatDistance(entry.m)}${entry.outside ? '（超過 2 公里）' : ''}・步行 ${estimateMinutes(entry.m, 'walk')} 分`;
  // R7-U1：兩顆有框大按鈕（熱區 >= 48px、間距 12px），避免長輩點錯
  const links = h('div', 'poi-links', undefined, link('看地圖', placeUrl(poi), 'poi-btn'));
  if (origin) links.append(link('步行導航', directionsUrl(origin, poi, 'walking'), 'poi-btn poi-btn-go'));
  li.append(
    h('div', 'num-dot', String(n)),
    h('div', 'poi-main', undefined,
      h('div', 'poi-name', poi.name),
      h('div', 'poi-dist', dist),
      poi.hours ? h('div', 'poi-hours', poi.hours) : null,
      links),
  );
  return li;
}

const UNIT_NAME: Record<PoiGroup, string> = { spot: '處景點', food: '家餐廳', market: '處市場' };
const SUB_NAME: Record<MarketSub, string> = { all: '處市場', market: '處菜市場', nightmarket: '處夜市' };

/** 清單摘要（R7-U10）：「2 公里內有 102 處景點，從最近的開始」；全部超過 2 公里時「附近最近的 3 處景點，從最近的開始」。 */
export function summaryText(group: PoiGroup, sub: MarketSub, inside: number, total: number): string {
  const unit = group === 'market' ? SUB_NAME[sub] : UNIT_NAME[group];
  if (inside > 0 || total === 0) return `2 公里內有 ${inside} ${unit}，從最近的開始`;
  return `最近的 ${total} ${unit}，從最近的開始`;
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

  const subRow = group === 'market'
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
  if (group === 'food') notes.push(h('p', 'note', '觀光署推薦，各縣市收錄數量不一；熱門店請用車站首頁的 Google 按鈕'));
  if (items.length > 0 && inside === 0) notes.push(h('p', 'note warn', '2 公里內沒有，以下是最近的地點'));

  const summary = h('div', 'summary', summaryText(group, sub, inside, items.length));
  const list = h('ul', 'poi-list', undefined, ...items.map(({ entry }, i) => renderPoiCard(i + 1, st, entry, data)));
  if (items.length === 0) list.append(h('li', 'empty', '這個分類目前沒有資料'));

  el.replaceChildren(
    stationHeader(data, stationId, go, { right: trainBtn }),
    // R7-U10：摘要放地圖上方，進頁就知道清單從最近的排起
    h('main', `body g-${group}`, undefined, segment, subRow, summary, ...notes, mapDiv, list),
  );

  if (!st) return;
  buildMiniMap(mapDiv, st, 'station', items, group);
}
