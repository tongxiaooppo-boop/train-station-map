// 畫面狀態與純函式（框架 v2026-12-11a：D20 吃東西分段＋名店；前版 v2026-12-10h 依 D14、D17、D19）。實作者不得改簽名與規則，有問題停下回報。
// 這裡只放不碰 DOM、不碰 Leaflet 的純函式，測試在 tests/web.test.ts。
import type { DataMeta, NearbyEntry, Poi } from '../shared/types';
import type { RegionId } from '../shared/regions';

const REGION_IDS: string[] = ['north', 'central', 'south', 'east'];

/** 地點分組（D14）：市場＝菜市場＋夜市。 */
export type PoiGroup = 'spot' | 'temple' | 'food' | 'market';
/** 市場分頁的次篩選：全部／菜市場／夜市。 */
export type MarketSub = 'all' | 'market' | 'nightmarket';
/** 吃東西分頁的次篩選（D20）：全部／傳統小吃（kind snack）／觀光署推薦（kind food）／名店（有 awards，不分來源）。 */
export type FoodSub = 'all' | 'snack' | 'tourism' | 'famous';
/** 清單次篩選：market 組只用 MarketSub、food 組只用 FoodSub、spot 組只有 'all'。 */
export type ListSub = MarketSub | FoodSub;

/** 吃東西清單一次顯示幾筆，按「看更多」再加這麼多（D20）；地圖只標目前顯示的項目。 */
export const FOOD_PAGE_SIZE = 30;

/** 出站就逛的篩選（D19）：全部＝景點＋夜市。 */
export type StrollFilter = 'all' | 'spot' | 'nightmarket';

/** 觀光巴士的分區：北中南東再加離島（離島沒有車站，其他頁用不到）。 */
export type ShuttleRegion = RegionId | 'island';

/** 沒指定分區時的預設分區（D19）。 */
export const DEFAULT_REGION: RegionId = 'north';

/**
 * 畫面狀態機（D14、D17、D19）：
 *   overview       首頁（D19）：6 張入口圖卡＋「大字」切換；不顯示地圖
 *   pick           選車站（D19）：搜尋＋北中南東分頁＋站名大按鈕（依路線順序）＋下方全台小地圖（不能拖）
 *   region         分區地圖（全螢幕，可拖曳縮放）：從選車站的「放大地圖」進來，畫站點（熱區 >= 44px）
 *   markets        菜市場（D19）：「我附近的菜市場」＋分區站卡（依最近菜市場距離排）
 *   stroll         出站就逛（D19）：「我附近的景點、夜市」＋分區站卡＋篩選 全部／景點／夜市
 *   shuttles       觀光巴士全台一頁：北中南東＋離島分頁，按縣市列（從出站就逛進來）
 *   shuttle        在某站上車的觀光巴士（從車站首頁進來）
 *   nearStroll     我附近的景點＋夜市清單（D19）
 *   goHome         回家（D19）：定位 → 最近站 → 家的車次（沒設家先設定）；12-16 起首頁不放入口，留給舊書籤
 *   settings       設定（12-16）：大字、安裝、下載、家裡的車站
 *   trainStart     查火車起點（D19）：選從／到 → train；from 有值＝從車站頁按「查車次」帶來的出發站（C13：不靠 localStorage）；to 有值＝從一日遊帶來的目的站
 *   trips          一日遊路線清單（D21）
 *   trip           一條一日遊路線（D21）；tripId 見 ./trips.ts，不存在時 main.ts 導回 trips
 *   station        車站首頁（設計稿 C）：三張大卡片（景點／餐飲／市場，附 2 km 內筆數）＋ Google 找附近 ＋「查直達車次與票價」
 *   list           車站清單頁（設計稿 A）：上方三格切換 group、小地圖（2 km 圈＋編號標記）、市場多一排次篩選、近到遠清單
 *   train          直達車查詢：選目的站 → 列班次與票價
 *   near           我附近（D17）：定位 → 最近車站卡片＋「回家」＋ NEAR_ACTIONS 大按鈕
 *   nearList       我附近的某類地點：以目前位置為圓心 2 km，近到遠清單＋小地圖
 */
export type View =
  | { kind: 'overview' }
  | { kind: 'pick'; region: RegionId }
  | { kind: 'region'; region: RegionId }
  | { kind: 'markets'; region: RegionId }
  | { kind: 'stroll'; region: RegionId; filter: StrollFilter }
  | { kind: 'shuttles'; region: ShuttleRegion }
  | { kind: 'shuttle'; stationId: string }
  | { kind: 'nearStroll' }
  | { kind: 'goHome' }
  | { kind: 'settings' }
  | { kind: 'trainStart'; from?: string; to?: string }
  | { kind: 'metro'; from?: string; to?: string }
  | { kind: 'trips'; region?: RegionId | 'season' }
  | { kind: 'calendar' }
  | { kind: 'trip'; tripId: string }
  | { kind: 'station'; stationId: string }
  | { kind: 'list'; stationId: string; group: PoiGroup; sub: ListSub }
  | { kind: 'train'; stationId: string; toId?: string }
  | { kind: 'near' }
  | { kind: 'nearList'; group: PoiGroup; sub: ListSub };

/**
 * 「我附近」頁的清單捷徑（D19 起只剩吃東西：買菜在「菜市場」頁、景點與夜市在「出站就逛」頁，首頁不重複）。
 */
export const NEAR_ACTIONS: { label: string; desc: string; group: PoiGroup; sub: ListSub }[] = [
  { label: '吃東西', desc: '傳統小吃、名店、觀光署推薦', group: 'food', sub: 'all' },
];

/**
 * nearList 的標題（D19、D20）：菜市場／夜市／景點／市場；
 * food：all → '吃東西'、snack → '附近的傳統小吃'、tourism → '附近的觀光署推薦餐廳'、famous → '附近的名店'。
 */
export function nearListTitle(group: PoiGroup, sub: ListSub): string {
  if (group === 'food') {
    return sub === 'snack' ? '附近的傳統小吃' : sub === 'tourism' ? '附近的觀光署推薦餐廳' : sub === 'famous' ? '附近的名店' : '吃東西';
  }
  if (group === 'spot') return '附近的景點';
  if (group === 'temple') return '附近的宮廟';
  return sub === 'market' ? '附近的菜市場' : sub === 'nightmarket' ? '附近的夜市' : '附近的市場';
}

/**
 * View ↔ 網址 hash：
 *   overview            → '#/'
 *   region              → '#/r/{region}'
 *   station             → '#/s/{id}'
 *   list                → '#/s/{id}/{group}'；group 為 market 或 food 且 sub 不是 'all' 時 '#/s/{id}/{group}/{sub}'（D20：例 '#/s/1000/food/famous'）
 *   train               → '#/s/{id}/train'；有 toId 時 '#/s/{id}/train/{toId}'
 *   near                → '#/near'
 *   nearList            → '#/near/{group}'；group 為 market 且 sub 不是 'all' 時 '#/near/market/{sub}'（規則同 list）
 *   pick                → '#/pick/{region}'；markets → '#/markets/{region}'
 *   stroll              → '#/stroll/{region}'；filter 不是 'all' 時 '#/stroll/{region}/{filter}'
 *   shuttles            → '#/shuttles/{region}'（region 可為 island）；shuttle → '#/s/{id}/shuttle'
 *   nearStroll          → '#/near/stroll'；goHome → '#/gohome'；settings → '#/settings'；trainStart → '#/train'
 *   trainStart 有 from → '#/train/{from}'；有 to → '#/train/{from 或 -}/{to}'；trips → '#/trips'，有 region 時 '#/trips/{region}'；trip → '#/trip/{id}'
 * hashToView：無法解析（空字串、未知 region、未知 group、未知 sub、未知 filter）一律回 { kind: 'overview' }；
 * pick／markets／stroll 缺 region 時用 DEFAULT_REGION；stroll 缺 filter 為 'all'；
 * list 的 sub 缺省為 'all'；spot 後面多帶的段落忽略；market 帶 FoodSub、food 帶 MarketSub 或其他未知 sub → overview（D20）。
 * 不檢查站 id 是否存在（交給呼叫端）。
 */
export function viewToHash(v: View): string {
  switch (v.kind) {
    case 'overview': return '#/';
    case 'region': return `#/r/${v.region}`;
    case 'pick': return `#/pick/${v.region}`;
    case 'markets': return `#/markets/${v.region}`;
    case 'stroll': return v.filter === 'all' ? `#/stroll/${v.region}` : `#/stroll/${v.region}/${v.filter}`;
    case 'shuttles': return `#/shuttles/${v.region}`;
    case 'shuttle': return `#/s/${v.stationId}/shuttle`;
    case 'nearStroll': return '#/near/stroll';
    case 'goHome': return '#/gohome';
    case 'settings': return '#/settings';
    case 'trainStart': return v.to ? `#/train/${v.from ?? '-'}/${v.to}` : v.from ? `#/train/${v.from}` : '#/train';
    case 'metro': return v.to ? `#/metro/${v.from ?? '-'}/${v.to}` : v.from ? `#/metro/${v.from}` : '#/metro';
    case 'trips': return v.region ? `#/trips/${v.region}` : '#/trips';
    case 'calendar': return '#/calendar';
    case 'trip': return `#/trip/${v.tripId}`;
    case 'station': return `#/s/${v.stationId}`;
    case 'list':
      return `#/s/${v.stationId}/${groupPath(v.group, v.sub)}`;
    case 'train': return v.toId ? `#/s/${v.stationId}/train/${v.toId}` : `#/s/${v.stationId}/train`;
    case 'near': return '#/near';
    case 'nearList': return `#/near/${groupPath(v.group, v.sub)}`;
  }
}

function groupPath(group: PoiGroup, sub: ListSub): string {
  return (group === 'market' || group === 'food') && sub !== 'all' ? `${group}/${sub}` : group;
}

/** 解析 group[/sub] 兩段；無法解析回 null。spot 後面多帶的段落忽略；food 的 sub 只接受 FoodSub（D20 TODO）。 */
function parseGroup(seg: string | undefined, sub: string | undefined): { group: PoiGroup; sub: ListSub } | null {
  if (seg === 'spot' || seg === 'temple') return { group: seg, sub: 'all' };
  if (seg === 'food') {
    if (sub === undefined) return { group: 'food', sub: 'all' };
    if (sub === 'all' || sub === 'snack' || sub === 'tourism' || sub === 'famous') return { group: 'food', sub };
    return null;
  }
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
  const isRegion = (x: string | undefined): x is RegionId => x !== undefined && REGION_IDS.includes(x);
  if (parts[0] === 'pick' || parts[0] === 'markets' || parts[0] === 'stroll') {
    if (parts[1] !== undefined && !isRegion(parts[1])) return overview;
    const region = parts[1] === undefined ? DEFAULT_REGION : parts[1];
    if (parts[0] === 'pick') return { kind: 'pick', region };
    if (parts[0] === 'markets') return { kind: 'markets', region };
    const f = parts[2] ?? 'all';
    return f === 'all' || f === 'spot' || f === 'nightmarket' ? { kind: 'stroll', region, filter: f } : overview;
  }
  if (parts[0] === 'shuttles') {
    const r = parts[1] ?? DEFAULT_REGION;
    return isRegion(r) || r === 'island' ? { kind: 'shuttles', region: r } : overview;
  }
  if (parts[0] === 'gohome') return { kind: 'goHome' };
  if (parts[0] === 'settings') return { kind: 'settings' };
  if (parts[0] === 'trips') return isRegion(parts[1]) || parts[1] === 'season' ? { kind: 'trips', region: parts[1] } : { kind: 'trips' };
  if (parts[0] === 'calendar') return { kind: 'calendar' };
  if (parts[0] === 'trip') return parts[1] ? { kind: 'trip', tripId: parts[1] } : { kind: 'trips' };
  if (parts[0] === 'train') {
    const v: View = { kind: 'trainStart' };
    if (parts[1] && parts[1] !== '-') v.from = parts[1];
    if (parts[2]) v.to = parts[2];
    return v;
  }
  if (parts[0] === 'metro') {
    const v: View = { kind: 'metro' };
    if (parts[1] && parts[1] !== '-') v.from = parts[1];
    if (parts[2]) v.to = parts[2];
    return v;
  }
  if (parts[0] === 'near') {
    if (parts[1] === undefined) return { kind: 'near' };
    if (parts[1] === 'stroll') return { kind: 'nearStroll' };
    const g = parseGroup(parts[1], parts[2]);
    return g ? { kind: 'nearList', ...g } : overview;
  }
  if (parts[0] !== 's' || !parts[1]) return overview;
  const stationId = parts[1];
  const seg = parts[2];
  if (seg === undefined) return { kind: 'station', stationId };
  if (seg === 'shuttle') return { kind: 'shuttle', stationId };
  if (seg === 'train') return parts[3] ? { kind: 'train', stationId, toId: parts[3] } : { kind: 'train', stationId };
  const g = parseGroup(seg, parts[3]);
  return g ? { kind: 'list', stationId, ...g } : overview;
}

/**
 * 上一層（D19）：
 *   list、shuttle → station；shuttles → stroll（同區；離島回北部）；train → trainStart；
 *   nearList：group 為 food（任何 sub）、spot 或 sub 為 all → near；group 為 market 且 sub 為 market／nightmarket（從菜市場頁進來）→ overview；
 *   nearStroll → overview；region → pick(同區)；station → 該站所屬分區的 pick（regionOf 回 null 則 overview）；
 *   trip → trips（該路線車站所屬分區；路線編號＝車站 id＋一個字母）；
 *   其餘（pick、markets、stroll、near、goHome、trainStart、overview）→ overview。
 */
export function parentView(v: View, regionOf: (stationId: string) => RegionId | null): View {
  switch (v.kind) {
    case 'list':
    case 'shuttle': return { kind: 'station', stationId: v.stationId };
    case 'shuttles': return { kind: 'stroll', region: v.region === 'island' ? DEFAULT_REGION : v.region, filter: 'all' };
    case 'train': return { kind: 'trainStart' };
    case 'calendar': return { kind: 'trips' };
    case 'trip': {
      const region = regionOf(v.tripId.slice(0, -1));
      return region ? { kind: 'trips', region } : { kind: 'trips' };
    }
    case 'nearList':
      return v.group === 'market' && v.sub !== 'all' ? { kind: 'overview' } : { kind: 'near' };
    case 'region': return { kind: 'pick', region: v.region };
    case 'station': {
      const region = regionOf(v.stationId);
      return region ? { kind: 'pick', region } : { kind: 'overview' };
    }
    default: return { kind: 'overview' };
  }
}

/** 距離顯示（R7 改中文單位）：< 1000 m 顯示 "850 公尺"（取整）；>= 1000 顯示一位小數 "1.3 公里"（四捨五入，1000 → "1.0 公里"）。 */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} 公尺`;
  return `${(Math.round(m / 100) / 10).toFixed(1)} 公里`;
}

/** kind → 分組。spot→spot、food／snack→food（D20）、market／nightmarket→market。 */
export function groupOfKind(kind: Poi['kind']): PoiGroup {
  if (kind === 'spot' || kind === 'temple') return kind;
  if (kind === 'food' || kind === 'snack') return 'food';
  return 'market';
}

/**
 * 地點是否屬於某組＋次篩選（D20 抽出，entriesOf 與我附近清單共用）：groupOfKind(kind) === group，
 * 再套 sub：market 組 'market'／'nightmarket' 比 kind；food 組 'snack' → kind snack、'tourism' → kind food、'famous' → awards 非空；'all' 不篩。
 * sub 與 group 不搭（例 spot 帶 'nightmarket'）時當成 'all'。
 */
export function poiInGroup(poi: Poi, group: PoiGroup, sub: ListSub = 'all'): boolean {
  if (groupOfKind(poi.kind) !== group) return false;
  if (group === 'market') return sub !== 'market' && sub !== 'nightmarket' ? true : poi.kind === sub;
  if (group === 'food') {
    if (sub === 'snack') return poi.kind === 'snack';
    if (sub === 'tourism') return poi.kind === 'food';
    if (sub === 'famous') return !!poi.awards && poi.awards.length > 0;
  }
  return true;
}

/**
 * 從某站 nearby 取出某組的項目（保持原順序＝近到遠），每筆用 poiInGroup 判斷（D20）。
 * sub：group='market' 時 'market' 只留 kind market、'nightmarket' 只留夜市；
 *      group='food' 時（D20）'snack' 只留 kind snack、'tourism' 只留 kind food、'famous' 只留 awards 非空的（不分 kind）。
 * pois 查不到的 poiId 略過。
 */
export function entriesOf(
  entries: NearbyEntry[],
  pois: Map<string, Poi>,
  group: PoiGroup,
  sub: ListSub = 'all',
): { entry: NearbyEntry; poi: Poi }[] {
  const out: { entry: NearbyEntry; poi: Poi }[] = [];
  for (const entry of entries) {
    const poi = pois.get(entry.poiId);
    if (!poi || !poiInGroup(poi, group, sub)) continue;
    out.push({ entry, poi });
  }
  return out;
}

/** 首頁卡片的筆數：各組 2 km 內（outside 不算）的數量。 */
export function countByGroup(entries: NearbyEntry[], pois: Map<string, Poi>): Record<PoiGroup, number> {
  const counts: Record<PoiGroup, number> = { spot: 0, temple: 0, food: 0, market: 0 };
  for (const entry of entries) {
    const poi = pois.get(entry.poiId);
    if (poi && !entry.outside) counts[groupOfKind(poi.kind)]++;
  }
  return counts;
}

/**
 * 吃東西清單卡片上的小標（D20）：有 awards → '名店認證・' + awards 以「、」連接（例 '名店認證・500碗、必比登'）；
 * 否則 kind food → '觀光署推薦'；其他 → null。
 */
export function foodTag(poi: Poi): string | null {
  if (poi.awards && poi.awards.length > 0) return '名店認證・' + poi.awards.join('、');
  return poi.kind === 'food' ? '觀光署推薦' : null;
}

/** 宮廟卡片上的小標（D22）：'主祀 媽祖・古蹟'，缺哪個就省略；都沒有或不是宮廟 → null。 */
export function templeTag(poi: Poi): string | null {
  if (poi.kind !== 'temple') return null;
  return [poi.deity ? `主祀 ${poi.deity}` : '', poi.heritage ? '古蹟' : ''].filter(Boolean).join('・') || null;
}

/**
 * 查火車「下一班」倒數（D19）。diffMin＝發車分鐘 − 現在分鐘（呼叫端保證 >= 0）。
 * 0 → '即將開車'；1–59 → 'N 分鐘後開車'；>= 60 → 'H 小時 M 分後開車'（M 為 0 時 'H 小時後開車'）。R7：長輩一看就知道是開車時間。
 */
export function countdownText(diffMin: number): string {
  if (diffMin <= 0) return '即將開車';
  if (diffMin < 60) return `${diffMin} 分鐘後開車`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m === 0 ? `${h} 小時後開車` : `${h} 小時 ${m} 分後開車`;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/**
 * 日期按鈕標籤（D19）。date、today 都是 'YYYY-MM-DD'（本地日期）。
 * 同一天 → '今天'；隔天 → '明天'；其他 → 'M/D（週X）'，例 '12/13（週日）'。
 * 日期用 new Date(y, m-1, d) 本地時間計算，不用 Date.parse（會當 UTC）。
 */
/** C02：班表是台灣時間，日期與「現在幾分」一律用台灣時區算，不看手機時區設定。 */
const TAIPEI = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function taipeiNow(d = new Date()): { date: string; min: number } {
  const part = Object.fromEntries(TAIPEI.formatToParts(d).map((p) => [p.type, p.value]));
  return { date: `${part.year}-${part.month}-${part.day}`, min: Number(part.hour) * 60 + Number(part.minute) };
}

export function dayLabel(date: string, today: string): string {
  const toDate = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const a = toDate(date);
  const diff = Math.round((a.getTime() - toDate(today).getTime()) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  return `${a.getMonth() + 1}/${a.getDate()}（週${WEEKDAYS[a.getDay()]}）`;
}

/**
 * 查火車標題下的副標（使用者 2026-12-11）：meta.sources 裡「逐日班表」最新的 fetchedAt，台灣時間
 * 「時刻表 M/D HH:mm 更新」；沒有班表來源時用 builtAt；時間無法解析回 ''。
 */
export function timetableUpdatedText(meta: Pick<DataMeta, 'builtAt' | 'sources'>): string {
  const times = meta.sources.filter((s) => s.name.includes('逐日班表')).map((s) => Date.parse(s.fetchedAt)).filter((t) => !Number.isNaN(t));
  const t = times.length ? Math.max(...times) : Date.parse(meta.builtAt);
  if (Number.isNaN(t)) return '';
  const d = new Date(t + 8 * 3600000); // 台灣 UTC+8，無夏令時間
  const p = (n: number) => String(n).padStart(2, '0');
  return `時刻表 ${d.getUTCMonth() + 1}/${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} 更新`;
}
