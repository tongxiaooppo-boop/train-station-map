// 手機版畫面模組邊界（框架 v2026-12-10g，依 D14、D17）。只做手機直式（寬 360–430px），不做桌機版面。
// 狀態與 hash 規則見 ./view.ts；配色與版面照 D14（docs/DECISIONS.md）與設計稿「A＋C E4」。
//
// 版面：
//   #map   全螢幕 Leaflet（overview／region 用）
//   #top   上方浮動列：返回鍵＋搜尋框（overview／region 顯示；搜尋選站 → station）
//   #page  全螢幕面板（station／list／train 時蓋在地圖上，overview／region 時隱藏）
// 返回：畫面上的返回鍵用 parentView；手機實體返回鍵走 history（每次切換 View 用 location.hash 設定）。
import type { Map as LeafletMap } from 'leaflet';
import type { LatLng, NearbyEntry, Poi } from '../shared/types';
import type { CoreData } from './data';
import type { PoiGroup, View } from './view';

/** 切換畫面：設定 location.hash（main.ts 監聽 hashchange 後呼叫 render）。 */
export type Go = (v: View) => void;

// ---- map.ts ----
/** 建立主地圖（OSM 圖磚、zoomControl 關閉、右下 © OpenStreetMap contributors）。 */
export declare function createMap(el: HTMLElement): LeafletMap;
/** 畫鐵道線（RailLine.color，線寬 3），overview 與 region 都顯示。 */
export declare function drawLines(map: LeafletMap, data: CoreData): void;
/**
 * overview：fitBounds 全台，清掉站點，顯示四個分區大按鈕（在 #top 下方或地圖上，熱區 >= 44px）。
 *   D17：分區按鈕上方加一顆橫跨兩欄的大按鈕（class near-btn，高 >= 56px，深色 --btn 底）
 *   「📍 我附近：最近車站・回家・買菜」→ go({ kind: 'near' })。
 * region 站名標籤（D17）：每站加 permanent tooltip（className 'st-label'，direction 'right'，不可點），
 *   地圖 zoom >= LABEL_MIN_ZOOM（10）時才顯示：zoomend 時在地圖容器切換 class 'labels-on'，CSS 在沒有 labels-on 時隱藏 .st-label。
 *   原本 hover 才出現的 tooltip 改由這個標籤取代。
 * region：fitBounds(regionBounds)，畫該區站點（CircleMarker 半徑 7，外加透明 22px 熱區），點站 → go(station)。
 * 其他 View：不動地圖（被 #page 蓋住）。
 */
export declare function applyViewToMap(map: LeafletMap, data: CoreData, v: View, go: Go): void;

// ---- search.ts ----
/** #top 的搜尋框：輸入即用 searchStations 列最多 8 筆，點選 → go(station)。
 *  D17：region 畫面在搜尋框右邊加 btn-small「附近」（高 48px）→ go({ kind: 'near' })；overview 不加（已有 near-btn）。 */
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
export declare function renderPoiCard(n: number, origin: LatLng | undefined, entry: { poiId: string; m: number; outside?: true }, data: CoreData): HTMLElement;
// D17：第二個參數由 stationId 改成 origin（「走過去」的起點）。車站清單頁傳車站座標，我附近清單傳目前位置；undefined 時不顯示「走過去」。

/**
 * D17：清單頁小地圖抽成共用（list.ts 內實作並 export），由 disposeListMap 統一釋放。
 * center 是圓心（站點畫 st-dot 方塊，me 畫 me-dot 圓點）；其餘行為同原本 renderList 的小地圖（2 km 虛線圈、編號圓點、
 * 有半徑內項目就 fit 2 km 圈、全部 outside 時 fit 所有點、下一個 frame invalidateSize 再 fit）。
 */
export declare function buildMiniMap(
  div: HTMLElement, center: LatLng, centerKind: 'station' | 'me',
  items: { poi: Poi; entry: NearbyEntry }[], group: PoiGroup,
): void;

/** D17：一般標頭（返回鍵＋標題＋可選副標／右側元件），樣式同 stationHeader；我附近兩頁用。放 dom.ts。 */
export declare function simpleHeader(title: string, onBack: () => void, opts?: { sub?: string; right?: HTMLElement }): HTMLElement;

// ---- near.ts（我附近，D17）----
// 隱私：位置只存在 near.ts 的模組變數（記憶體），不寫進網址、localStorage、也不送到任何伺服器。
// 「回家」的車站 id 存在 localStorage（HOME_KEY），只有這個。
// 兩個 render 都是 async：每次 await 之後，若 location.hash 已不是進來時的 hash 就直接 return，不寫畫面（避免蓋掉別頁）。

/** localStorage key：家裡的車站 id。 */
export declare const HOME_KEY: 'train.homeStationId';
/** 讀家裡的車站；沒設定或 id 不在 data.stations 回 null。 */
export declare function getHome(data: CoreData): string | null;
export declare function setHome(id: string): void;

/**
 * 取得目前位置。有快取且 force 不是 true 就直接回快取。
 * navigator.geolocation.getCurrentPosition，選項 { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }。
 * 失敗時 reject Error，message 為給使用者看的中文：
 *   不支援 → '這個瀏覽器不能定位'；code 1 → '沒有定位權限，請到瀏覽器設定允許這個網站使用位置'；
 *   code 2 → '目前抓不到位置，請到室外或開啟 GPS 再試'；code 3 → '定位逾時，請再試一次'。
 */
export declare function getPosition(force?: boolean): Promise<LatLng>;

/**
 * 我附近首頁。標頭 simpleHeader('我附近', 回 overview, 右側 btn-small「重新定位」→ getPosition(true) 後重畫)。
 * 定位中：顯示「定位中…」。失敗：note warn 顯示錯誤訊息＋ btn-primary「再試一次」＋ note「也可以回首頁用搜尋找車站」。
 * 成功（nearestStations(data.stations, pos, 3)）依序：
 *   1. 最近車站卡片（class near-station）：小標「最近的車站」、站名大字、「{formatDistance}・步行 {estimateMinutes walk} 分」，
 *      兩顆按鈕：btn-primary「看車站周邊」→ go(station)；link「走到車站」＝ directionsUrl(pos, 車站, 'walking')。
 *      下面一行「其他附近車站」：第 2、3 近的站做成 chip 按鈕（站名＋距離）→ go(station)。
 *   2. 「回家」區塊（sec，標題「回家」）：
 *      - 沒設定：note「先設定家裡的車站（只存在這支手機）」＋ stationPicker('輸入家裡的車站') → setHome 後 go(train, 最近站 → 家)。
 *      - 已設定且家≠最近站：btn-primary「{最近站} → {家} 的車次」→ go({ kind: 'train', stationId: 最近站, toId: 家 })；
 *        下面 btn-small 淺色「換家裡的車站」→ 原地換成 stationPicker。
 *      - 家＝最近站：note「你就在家裡的車站附近」＋「換家裡的車站」。
 *   3. NEAR_ACTIONS 的 2×2 大方塊（class near-grid／near-tile g-{group}，高 >= 88px，label 大字＋desc 小字）→ go(nearList)。
 *   4. note「位置只在這支手機上計算，不會傳出去。地點只收各車站 2 公里內的資料。」
 */
export declare function renderNear(el: HTMLElement, data: CoreData, go: Go): Promise<void>;

/**
 * 我附近的某類清單。標頭 simpleHeader(nearListTitle(group, sub), 回 near, sub 為「離你 2 公里內」)。
 * getPosition()（有快取直接用；失敗顯示同 renderNear 的錯誤區塊）。
 * 候選＝data.pois 中 groupOfKind(kind)===group 且（group 不是 market 或 sub 為 all 或 kind===sub）；
 * nearbyFor(pos, 候選, { radiusM: DEFAULT_RADIUS_M, fallbackN: 5 }) → 轉成 { poi, entry }。
 * 版面同 renderList（不含分段切換與次篩選）：buildMiniMap(…, 'me', …)、summary、food 註記、全部 outside 的 warn、
 * renderPoiCard(i + 1, pos, entry, data)。沒資料顯示「附近沒有這類地點」。
 */
export declare function renderNearList(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'nearList' }>, go: Go): Promise<void>;

// ---- train.ts（直達車）----
/**
 * 標頭同上（標題「{站名} 出發」）。目的站搜尋框（searchStations）；選了 → go(train, toId)。
 * 有 toId：日期下拉（meta.timetableDates，預設今天，不在清單就用第一天）→ loadTimetable(date) → trainsBetween（今天預設從現在時間起，其他日期從 0 起；可切「全天」）。
 * 每班：車次、typeName、出發 → 抵達（formatMinutes）、行車時間、該 trainClass 的全票／孩童票（fareForClass，查不到顯示「—」）。
 * 頁尾：「資料日期 {date}，以台鐵官網為準」＋台鐵訂票連結 https://www.railway.gov.tw/tra-tip-web/tip
 */
export declare function renderTrain(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'train' }>, go: Go): Promise<void>;
