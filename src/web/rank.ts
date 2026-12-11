// 菜市場／出站就逛的站卡排序、選車站的站名分線（框架 v2026-12-10h，依 D19）。
// 純函式，不碰 DOM、不碰 Leaflet。實作者只填函式本體，不得改簽名、常數與規則；有問題停下回報。測試在 tests/rank.test.ts。
import { regionOfStation } from '../shared/regions';
import type { RegionId } from '../shared/regions';
import type { NearbyIndex, Poi, PoiKind, RailLine, Station } from '../shared/types';
import type { StrollFilter } from './view';
import { NOISE_SPOT_EXTRA_RE, NOISE_SPOT_IDS } from './noise-spots';

/**
 * 景點雜訊（D19）：觀光署景點裡把車站本身、自行車道、租車行、觀光巴士、道路（環線）也列成景點，出站就逛不算這些。
 * 只對 kind 'spot' 生效。
 */
export const NOISE_SPOT_RE = /車站|火車站|高鐵|站前|月台|自行車道|單車道|腳踏車道|租車|出租|雙層巴士|環線/;

/**
 * 是不是雜訊景點：poi.kind 不是 'spot' 一律 false。
 * spot 時：名稱符合 NOISE_SPOT_RE，或名稱（去頭尾空白）等於 stationName、stationName+'站'、stationName+'車站' → true。
 * R6（2026-12-10）：另外名稱符合 NOISE_SPOT_EXTRA_RE、或 id 在 NOISE_SPOT_IDS（./noise-spots.ts）→ true。
 */
export function isNoiseSpot(poi: Poi, stationName: string): boolean {
  if (poi.kind !== 'spot') return false;
  const name = poi.name.trim();
  if (NOISE_SPOT_IDS.has(poi.id) || NOISE_SPOT_EXTRA_RE.test(name)) return true;
  return NOISE_SPOT_RE.test(name) || name === stationName || name === `${stationName}站` || name === `${stationName}車站`;
}

/** 主題與篩選 → 要算的 PoiKind（順序不重要）。market 主題忽略 filter，一律 ['market']。
 *  stroll：all → ['spot', 'temple', 'nightmarket']；spot → ['spot', 'temple']（D22：宮廟也算景點）；nightmarket → ['nightmarket']。 */
export function kindsOf(theme: 'market' | 'stroll', filter: StrollFilter): PoiKind[] {
  if (theme === 'market') return ['market'];
  if (filter === 'spot') return ['spot', 'temple'];
  if (filter === 'nightmarket') return ['nightmarket'];
  return ['spot', 'temple', 'nightmarket'];
}

/** 一個車站的站卡資料。items 依距離近到遠（沿用 nearby 的順序），只含合格的地點。 */
export interface RankedStation {
  stationId: string;
  stationName: string;
  items: { poi: Poi; m: number }[];
}

/**
 * 站卡排序（D19）：
 * 1. 只取 regionOfStation(st) === region 的車站。
 * 2. 每站從 nearby[st.id]（沒有就當空陣列）取：非 outside、pois 查得到、kinds 包含 poi.kind、且不是 isNoiseSpot(poi, st.name)。
 * 3. 沒有任何合格地點的車站不列。
 * 4. 排序：items[0].m 小的在前；相同時 items.length 多的在前；再相同時 stationId 字串小的在前。
 */
export function rankStations(
  stations: Station[],
  nearby: NearbyIndex,
  pois: Map<string, Poi>,
  region: RegionId,
  kinds: PoiKind[],
): RankedStation[] {
  const out: RankedStation[] = [];
  for (const st of stations) {
    if (regionOfStation(st) !== region) continue;
    const items: { poi: Poi; m: number }[] = [];
    for (const e of nearby[st.id] ?? []) {
      if (e.outside) continue;
      const poi = pois.get(e.poiId);
      if (!poi || !kinds.includes(poi.kind) || isNoiseSpot(poi, st.name)) continue;
      items.push({ poi, m: e.m });
    }
    if (items.length > 0) out.push({ stationId: st.id, stationName: st.name, items });
  }
  return out.sort((a, b) =>
    a.items[0].m - b.items[0].m
    || b.items.length - a.items.length
    || (a.stationId < b.stationId ? -1 : a.stationId > b.stationId ? 1 : 0));
}

/** 選車站頁的一組站名按鈕（一條路線一組）。 */
export interface LineGroup {
  lineId: string;
  lineName: string;
  stationIds: string[];
}

/**
 * 選車站頁的站名分線（D19）：
 * 路線順序：stationIds 多的在前（主線先於支線；lines.json 依代號字母排，不能直接用），站數相同維持原順序；
 * 每條線取 stationIds（原順序＝里程順序）中屬於該分區的站；
 * 同一站只出現在第一次出現的那條線（跨線站，例如八堵、竹南，後面的線不再列）；
 * stationIds 裡查不到的 id 略過；過濾後沒有站的線不列。
 */
export function stationsByLine(stations: Station[], lines: RailLine[], region: RegionId): LineGroup[] {
  const byId = new Map(stations.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const out: LineGroup[] = [];
  const ordered = lines.map((line, i) => ({ line, i }))
    .sort((a, b) => b.line.stationIds.length - a.line.stationIds.length || a.i - b.i)
    .map((x) => x.line);
  for (const line of ordered) {
    const ids: string[] = [];
    for (const id of line.stationIds) {
      const st = byId.get(id);
      if (!st || seen.has(id) || regionOfStation(st) !== region) continue;
      seen.add(id);
      ids.push(id);
    }
    if (ids.length > 0) out.push({ lineId: line.id, lineName: line.name, stationIds: ids });
  }
  return out;
}

/**
 * 依縣市選站（查火車、設定家裡車站用）：該縣市的站，順序同 stationsByLine（主線在前、里程順序、跨線站只列一次），
 * 不在任何路線上的站排最後（依站號）。縣市比對「台」視同「臺」。
 */
export function stationsInCounty(stations: Station[], lines: RailLine[], county: string): string[] {
  const norm = (c?: string) => c?.replace(/台/g, '臺');
  const target = norm(county);
  const inCounty = new Map(stations.filter((s) => norm(s.county) === target).map((s) => [s.id, s]));
  const out: string[] = [];
  const seen = new Set<string>();
  const ordered = lines.map((line, i) => ({ line, i }))
    .sort((a, b) => b.line.stationIds.length - a.line.stationIds.length || a.i - b.i)
    .map((x) => x.line);
  for (const line of ordered) {
    for (const id of line.stationIds) {
      if (!inCounty.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }
  const rest = [...inCounty.keys()].filter((id) => !seen.has(id)).sort();
  return [...out, ...rest];
}
