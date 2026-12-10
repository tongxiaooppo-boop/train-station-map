// 手機版畫面模組邊界（框架 v2026-12-10e，依 D14）。只做手機直式（寬 360–430px），不做桌機版面。
// 狀態與 hash 規則見 ./view.ts；配色與版面照 D14（docs/DECISIONS.md）與設計稿「A＋C E4」。
//
// 版面：
//   #map   全螢幕 Leaflet（overview／region 用）
//   #top   上方浮動列：返回鍵＋搜尋框（overview／region 顯示；搜尋選站 → station）
//   #page  全螢幕面板（station／list／train 時蓋在地圖上，overview／region 時隱藏）
// 返回：畫面上的返回鍵用 parentView；手機實體返回鍵走 history（每次切換 View 用 location.hash 設定）。
import type { Map as LeafletMap } from 'leaflet';
import type { CoreData } from './data';
import type { View } from './view';

/** 切換畫面：設定 location.hash（main.ts 監聽 hashchange 後呼叫 render）。 */
export type Go = (v: View) => void;

// ---- map.ts ----
/** 建立主地圖（OSM 圖磚、zoomControl 關閉、右下 © OpenStreetMap contributors）。 */
export declare function createMap(el: HTMLElement): LeafletMap;
/** 畫鐵道線（RailLine.color，線寬 3），overview 與 region 都顯示。 */
export declare function drawLines(map: LeafletMap, data: CoreData): void;
/**
 * overview：fitBounds 全台，清掉站點，顯示四個分區大按鈕（在 #top 下方或地圖上，熱區 >= 44px）。
 * region：fitBounds(regionBounds)，畫該區站點（CircleMarker 半徑 7，外加透明 22px 熱區），點站 → go(station)。
 * 其他 View：不動地圖（被 #page 蓋住）。
 */
export declare function applyViewToMap(map: LeafletMap, data: CoreData, v: View, go: Go): void;

// ---- search.ts ----
/** #top 的搜尋框：輸入即用 searchStations 列最多 8 筆，點選 → go(station)。 */
export declare function renderTop(el: HTMLElement, data: CoreData, v: View, go: Go): void;

// ---- station.ts（設計稿 C：車站首頁）----
/**
 * 標頭：返回鍵、站名（大字）、副標「{分區名}・{第一條路線名}」。
 * 三張大卡片（景點／餐飲／市場），副標分別「古蹟、博物館、公園」「觀光署推薦餐廳」「菜市場、夜市」，右側大字為 countByGroup 筆數；點卡片 → go(list, sub 'all')。
 * 「Google 找附近」：NEARBY_KEYWORDS 各一顆（nearbySearchUrl，新分頁開）。
 * 「查直達車次與票價」大按鈕 → go(train)。
 */
export declare function renderStation(el: HTMLElement, data: CoreData, stationId: string, go: Go): void;

// ---- list.ts（設計稿 A：清單頁）----
/**
 * 標頭同上，右上「查車次」→ go(train)。
 * 三格分段切換（景點／餐飲／市場）→ go(list, 換 group, sub 'all')。
 * 小地圖（高 230px，獨立 Leaflet 實例，離開頁面時 remove）：站點方塊、2 km 虛線圈、編號圓點（色＝該組主色）。
 * 市場組多一排次篩選「全部／菜市場／夜市」→ go(list, 換 sub)。
 * 「2 km 內 N 筆，近到遠」；清單卡片用 renderPoiCard，編號與地圖一致；全部 outside 時上方註明「2 km 內沒有，以下是最近的地點」。
 * 餐飲組頂端註明「觀光署推薦，各縣市收錄數量不一；熱門店請用車站首頁的 Google 按鈕」。
 */
export declare function renderList(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'list' }>, go: Go): void;

/**
 * 地點卡片：編號圓點、名稱、「{formatDistance}・步行 {estimateMinutes walk} 分」、營業時間（有才顯示，最多 2 行）、
 * 兩個連結「地圖」（placeUrl）與「走過去」（directionsUrl walking，起點＝車站），新分頁開。outside 時距離後加「（超過 2 公里）」。
 */
export declare function renderPoiCard(n: number, stationId: string, entry: { poiId: string; m: number; outside?: true }, data: CoreData): HTMLElement;

// ---- train.ts（直達車）----
/**
 * 標頭同上（標題「{站名} 出發」）。目的站搜尋框（searchStations）；選了 → go(train, toId)。
 * 有 toId：日期下拉（meta.timetableDates，預設今天，不在清單就用第一天）→ loadTimetable(date) → trainsBetween（今天預設從現在時間起，其他日期從 0 起；可切「全天」）。
 * 每班：車次、typeName、出發 → 抵達（formatMinutes）、行車時間、該 trainClass 的全票／孩童票（fareForClass，查不到顯示「—」）。
 * 頁尾：「資料日期 {date}，以台鐵官網為準」＋台鐵訂票連結 https://www.railway.gov.tw/tra-tip-web/tip
 */
export declare function renderTrain(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'train' }>, go: Go): Promise<void>;
