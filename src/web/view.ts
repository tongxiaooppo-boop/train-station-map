// 畫面狀態與純函式（框架 v2026-12-10g，依 D14、D17）。實作者不得改簽名與規則，有問題停下回報。
// 這裡只放不碰 DOM、不碰 Leaflet 的純函式，測試在 tests/web.test.ts。
import type { NearbyEntry, Poi } from '../shared/types';
import type { RegionId } from '../shared/regions';

const REGION_IDS: string[] = ['north', 'central', 'south', 'east'];

/** 地點分組（D14）：市場＝菜市場＋夜市。 */
export type PoiGroup = 'spot' | 'food' | 'market';
/** 市場分頁的次篩選：全部／菜市場／夜市。 */
export type MarketSub = 'all' | 'market' | 'nightmarket';

/**
 * 畫面狀態機（D14）：
 *   overview       全台總圖：鐵道線＋四個分區按鈕＋搜尋框
 *   region         分區：縮放到 regionBounds，畫站點（熱區 >= 44px）
 *   station        車站首頁（設計稿 C）：三張大卡片（景點／餐飲／市場，附 2 km 內筆數）＋ Google 找附近 ＋「查直達車次與票價」
 *   list           車站清單頁（設計稿 A）：上方三格切換 group、小地圖（2 km 圈＋編號標記）、市場多一排次篩選、近到遠清單
 *   train          直達車查詢：選目的站 → 列班次與票價
 *   near           我附近（D17）：定位 → 最近車站卡片＋「回家」＋ NEAR_ACTIONS 大按鈕
 *   nearList       我附近的某類地點：以目前位置為圓心 2 km，近到遠清單＋小地圖
 */
export type View =
  | { kind: 'overview' }
  | { kind: 'region'; region: RegionId }
  | { kind: 'station'; stationId: string }
  | { kind: 'list'; stationId: string; group: PoiGroup; sub: MarketSub }
  | { kind: 'train'; stationId: string; toId?: string }
  | { kind: 'near' }
  | { kind: 'nearList'; group: PoiGroup; sub: MarketSub };

/** 「我附近」的清單捷徑，依序顯示（D17）。「最近車站」「回家」另有專屬區塊，不在這裡。 */
export const NEAR_ACTIONS: { label: string; desc: string; group: PoiGroup; sub: MarketSub }[] = [
  { label: '買菜', desc: '附近的菜市場', group: 'market', sub: 'market' },
  { label: '逛夜市', desc: '附近的夜市', group: 'market', sub: 'nightmarket' },
  { label: '吃東西', desc: '觀光署推薦餐廳', group: 'food', sub: 'all' },
  { label: '出門走走', desc: '景點、公園、古蹟', group: 'spot', sub: 'all' },
];

/** nearList 的標題：NEAR_ACTIONS 有對應（group 與 sub 都相同）就用其 label，否則用分組名（景點／餐飲／市場）。 */
export function nearListTitle(group: PoiGroup, sub: MarketSub): string {
  const hit = NEAR_ACTIONS.find((a) => a.group === group && a.sub === sub);
  if (hit) return hit.label;
  return group === 'spot' ? '景點' : group === 'food' ? '餐飲' : '市場';
}

/**
 * View ↔ 網址 hash：
 *   overview            → '#/'
 *   region              → '#/r/{region}'
 *   station             → '#/s/{id}'
 *   list                → '#/s/{id}/{group}'；group 為 market 且 sub 不是 'all' 時 '#/s/{id}/market/{sub}'
 *   train               → '#/s/{id}/train'；有 toId 時 '#/s/{id}/train/{toId}'
 *   near                → '#/near'
 *   nearList            → '#/near/{group}'；group 為 market 且 sub 不是 'all' 時 '#/near/market/{sub}'（規則同 list）
 * hashToView：無法解析（空字串、未知 region、未知 group、未知 sub）一律回 { kind: 'overview' }；
 * list 的 sub 缺省為 'all'；spot／food 後面多帶的段落忽略。不檢查站 id 是否存在（交給呼叫端）。
 */
export function viewToHash(v: View): string {
  switch (v.kind) {
    case 'overview': return '#/';
    case 'region': return `#/r/${v.region}`;
    case 'station': return `#/s/${v.stationId}`;
    case 'list':
      return v.group === 'market' && v.sub !== 'all'
        ? `#/s/${v.stationId}/market/${v.sub}`
        : `#/s/${v.stationId}/${v.group}`;
    case 'train': return v.toId ? `#/s/${v.stationId}/train/${v.toId}` : `#/s/${v.stationId}/train`;
    case 'near': return '#/near';
    case 'nearList': return `#/near/${groupPath(v.group, v.sub)}`;
  }
}

function groupPath(group: PoiGroup, sub: MarketSub): string {
  return group === 'market' && sub !== 'all' ? `market/${sub}` : group;
}

/** 解析 group[/sub] 兩段；無法解析回 null。spot／food 後面多帶的段落忽略。 */
function parseGroup(seg: string | undefined, sub: string | undefined): { group: PoiGroup; sub: MarketSub } | null {
  if (seg === 'spot' || seg === 'food') return { group: seg, sub: 'all' };
  if (seg !== 'market') return null;
  if (sub === undefined) return { group: 'market', sub: 'all' };
  if (sub === 'all' || sub === 'market' || sub === 'nightmarket') return { group: 'market', sub };
  return null;
}
export function hashToView(hash: string): View {
  const overview: View = { kind: 'overview' };
  const parts = hash.replace(/^#\/?/, '').split('/').filter((x) => x !== '');
  if (parts.length === 0) return overview;
  if (parts[0] === 'r') {
    const region = parts[1];
    return REGION_IDS.includes(region) ? { kind: 'region', region: region as RegionId } : overview;
  }
  if (parts[0] === 'near') {
    if (parts[1] === undefined) return { kind: 'near' };
    const g = parseGroup(parts[1], parts[2]);
    return g ? { kind: 'nearList', ...g } : overview;
  }
  if (parts[0] !== 's' || !parts[1]) return overview;
  const stationId = parts[1];
  const seg = parts[2];
  if (seg === undefined) return { kind: 'station', stationId };
  if (seg === 'train') return parts[3] ? { kind: 'train', stationId, toId: parts[3] } : { kind: 'train', stationId };
  const g = parseGroup(seg, parts[3]);
  return g ? { kind: 'list', stationId, ...g } : overview;
}

/** 上一層：nearList → near；near → overview；list／train → station；station → 該站所屬分區的 region（regionOf 回 null 則 overview）；region → overview；overview → overview。 */
export function parentView(v: View, regionOf: (stationId: string) => RegionId | null): View {
  switch (v.kind) {
    case 'list':
    case 'train': return { kind: 'station', stationId: v.stationId };
    case 'nearList': return { kind: 'near' };
    case 'station': {
      const region = regionOf(v.stationId);
      return region ? { kind: 'region', region } : { kind: 'overview' };
    }
    default: return { kind: 'overview' };
  }
}

/** 距離顯示：< 1000 m 顯示 "850 m"（取整）；>= 1000 顯示一位小數 "1.3 km"（四捨五入，1000 → "1.0 km"）。 */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(Math.round(m / 100) / 10).toFixed(1)} km`;
}

/** kind → 分組。spot→spot、food→food、market／nightmarket→market。 */
export function groupOfKind(kind: Poi['kind']): PoiGroup {
  return kind === 'spot' || kind === 'food' ? kind : 'market';
}

/**
 * 從某站 nearby 取出某組的項目（保持原順序＝近到遠）。
 * sub 只在 group='market' 時有作用：'market' 只留 kind market、'nightmarket' 只留夜市。
 * pois 查不到的 poiId 略過。
 */
export function entriesOf(
  entries: NearbyEntry[],
  pois: Map<string, Poi>,
  group: PoiGroup,
  sub: MarketSub = 'all',
): { entry: NearbyEntry; poi: Poi }[] {
  const out: { entry: NearbyEntry; poi: Poi }[] = [];
  for (const entry of entries) {
    const poi = pois.get(entry.poiId);
    if (!poi || groupOfKind(poi.kind) !== group) continue;
    if (group === 'market' && sub !== 'all' && poi.kind !== sub) continue;
    out.push({ entry, poi });
  }
  return out;
}

/** 首頁卡片的筆數：各組 2 km 內（outside 不算）的數量。 */
export function countByGroup(entries: NearbyEntry[], pois: Map<string, Poi>): Record<PoiGroup, number> {
  const counts: Record<PoiGroup, number> = { spot: 0, food: 0, market: 0 };
  for (const entry of entries) {
    const poi = pois.get(entry.poiId);
    if (poi && !entry.outside) counts[groupOfKind(poi.kind)]++;
  }
  return counts;
}
