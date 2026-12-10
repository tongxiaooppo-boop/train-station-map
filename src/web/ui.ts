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

// D20（2026-12-11）：「餐飲」改名「吃東西」（傳統小吃＋觀光署＋名店），清單次篩選、看更多、0 家畫面見 collab/to-sonnet-d20-2.md 與 docs/DECISIONS.md D20；下方舊文字以 D20 為準。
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
export declare function renderPoiCard(n: number, origin: LatLng | 'here' | undefined, entry: { poiId: string; m: number; outside?: true }, data: CoreData): HTMLElement;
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
 *      兩顆按鈕：btn-primary「看車站周邊」→ go(station)；link「走到車站」＝ directionsUrl(null, 車站, 'walking')（C08：不帶使用者座標）。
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
 * 版面同 renderList（不含分段切換與次篩選）：不畫小地圖（12-10：圖磚會透露使用者大略位置）、summary、food 註記、全部 outside 的 warn、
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

// =====================================================================================
// D19 首頁改版（框架 v2026-12-10h）。設計稿 https://claude.ai/artifact/GqkpKfbV7PdnmZRxBJNdgz
// 以下取代上面 overview／region／renderTop／near 中與 D19 衝突的描述（衝突時以本段為準）。
// 圖示一律用固定字串的行內 SVG（線條圖示，stroke="currentColor"、aria-hidden），不用 emoji；sol 插圖之後再換。
// =====================================================================================

// ---- 版面改變（main.ts、map.ts、search.ts）----
// - overview 不再顯示地圖：#page 顯示 renderHome。只有 region 顯示 #map 與 #top。
// - applyViewToMap：只有 region 做事（同現行 region 行為）；其他 View 一律隱藏 region-box（overview 的分區按鈕與 near-btn 拿掉）。
// - renderTop：只在 region 顯示；返回鍵 → go(pick, 同區)，aria-label「返回選車站」；保留搜尋框與「附近」。
// - main.ts render()：region 以外 page.hidden = false；離開頁面時呼叫 disposeListMap() 與 disposePickMap()。
// - 尚未做的畫面（markets、stroll、nearStroll、goHome、trainStart）先用 renderTodo 佔位，之後輪次替換。

// ---- prefs.ts（新檔）大字 ----
/** localStorage key：'1' 表示開啟大字。 */
export declare const BIG_KEY: 'train.bigText';
/** 讀設定（localStorage 例外時回 false）。 */
export declare function isBig(): boolean;
/** 存設定並 applyBig()。localStorage 例外忽略。 */
export declare function setBig(on: boolean): void;
/** document.documentElement.classList.toggle('big', isBig())。main.ts 啟動時呼叫一次。
 *  CSS：html.big #page { zoom: 1.15; }（只放大 #page，不動地圖）。 */
export declare function applyBig(): void;

// ---- home.ts（新檔）首頁 ----
/**
 * 版面（class home）：上方一列 h1「坐火車逛逛」＋右側 button「大字」（aria-pressed＝isBig()，點了 setBig 反轉並更新 aria-pressed 與樣式）。
 * 下方 HOME_CARDS 的 2 欄 × 3 列大圖卡（class home-grid；min-height: calc(100dvh - 120px)，每格 min-height 150px），
 * 每張卡是 <button class="home-card c-{id}">：右上圓形底的線條圖示（約 88px 圓、52px 圖示）、左下 title 大字（1.45em、900）＋ sub 小字。
 * 點卡 → go(card.view)。不放「最近看過」。
 */
export declare function renderHome(el: HTMLElement, data: CoreData, go: Go): void;
/**
 * 首頁卡片（順序固定）：
 *   near    我附近       最近車站、吃東西        → { kind: 'near' }                底 #2b2520 字 #fffdf9 圓 #4a3f36
 *   home    回家         最近車站到家的班次      → { kind: 'goHome' }              底 #f2c879 字 #2b2520 圓 #f7dba6
 *   train   查火車       下一班、票價            → { kind: 'trainStart' }          底 #3d566e 字 #fffdf9 圓 #4f6d8a
 *   market  菜市場       我附近，或下車走路就到  → { kind: 'markets', region: DEFAULT_REGION }        底 #5e7a3a 字 #fffdf9 圓 #738f4c
 *   stroll  出站就逛     景點、老街、夜市        → { kind: 'stroll', region: DEFAULT_REGION, filter: 'all' } 底 #4f6d8a 字 #fffdf9 圓 #6583a0
 *   pick    選車站       北中南東、搜尋站名      → { kind: 'pick', region: DEFAULT_REGION }           底 #fffdf9（框線 #e8dfd2）字 #2b2520 圓 #efe8dc
 * 實作放 home.ts 的 const HOME_CARDS（id、title、sub、view、圖示 SVG 字串），顏色寫在 style.css 的 .c-{id}。
 */

// ---- pick.ts（新檔）選車站 ----
/**
 * 標頭 simpleHeader('選車站', 回 overview)。
 * 1. stationPicker(data, '輸入站名，例：花蓮') → go(station)。
 * 2. 分區分頁（class seg4，4 格，熱區 >= 48px，選中深色）：REGIONS 順序 → go(pick, 該區)（用 location.replace 換 hash，不留歷史，避免返回鍵要按很多次）。
 * 3. stationsByLine(data.stations, data.lines, v.region)：每組小標 lineName，下面 3 欄站名大按鈕（class st-btn，高 >= 56px，20px 粗體）→ go(station)。
 * 4. 「在地圖上找」區：小標＋右側 btn-small「放大地圖」→ go(region, 同區)。
 *    下方 div.pick-map（高 360px，圓角）放一個獨立 Leaflet 地圖：dragging、touchZoom、scrollWheelZoom、doubleClickZoom、boxZoom、keyboard 全關，zoomControl 關，
 *    OSM 圖磚＋© 標示（同 createMap）；fitBounds 全台所有車站（padding 12）；畫 data.lines 線形（細線 2、opacity 0.5）；
 *    目前分區的車站畫 CircleMarker（半徑 4，深色，interactive false）。
 *    地圖上疊 4 顆分區按鈕（absolute，class map-region，熱區 >= 44px；位置：北部右上、中部左中、南部左下、東部右中；選中的深色），點了同第 2 點換區。
 *    下一個 frame invalidateSize 再 fitBounds。
 * 5. note「小地圖不能拖，避免捲頁面時卡住；要拖曳縮放請按「放大地圖」。」
 */
export declare function renderPick(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'pick' }>, go: Go): void;
/** 移除 pick 的 Leaflet 實例（沒有就不動）。main.ts 每次 render 前呼叫。 */
export declare function disposePickMap(): void;

// ---- hub.ts（新檔，第 2 輪）菜市場／出站就逛 ----
/**
 * markets：標頭 simpleHeader('菜市場', 回 overview)；說明卡（淡綠 #eef2e6，標題「菜市場」＋「找我附近的，或挑一個下車走路就到的車站」＋圖示）；
 *   大按鈕「我附近的菜市場」（深綠，高 >= 64px）→ go(nearList, market, market)；小標「下車走路就到的車站」；分區分頁（同 pick，location.replace）；
 *   摘要「{分區名} {N} 站・走 500 公尺內就到的有 {M} 站」；
 *   rankStations(…, kindsOf('market','all')) 每站一張卡（button.hub-card）→ go(list, 站, 'market', 'market')：
 *     左：「{站名}站」22px 粗、「最近：{items[0].poi.name}」、「2 公里內 {items.length} 個菜市場」；
 *     右：距離方塊（formatDistance(items[0].m)＋「走 {estimateMinutes(m,'walk')} 分鐘」；m < 300 深綠底白字，否則淡綠底）。
 *   沒有站：note「這一區目前沒有資料」。
 * stroll：同上結構，藍色系（#edf1f5／#3d566e）；標題「出站就逛」、說明「景點、老街、夜市，出了車站走幾步就到」；
 *   大按鈕「我附近的景點、夜市」→ go(nearStroll)；小標「出站就到的車站」；分區分頁；篩選 chip「全部／景點／夜市」→ go(stroll, 同區, filter)（location.replace）；
 *   rankStations(…, kindsOf('stroll', filter))；卡片：「{站名}站」＋右側「2 公里內 {N} 處」，下面 items 前 2 筆做成 chip（「{距離} {名稱}」，景點藍底、夜市橘底）；
 *   點卡 → go(list, 站, filter 為 nightmarket ? 'market' : 'spot', filter 為 nightmarket ? 'nightmarket' : 'all')。
 *   頁尾 note「車站本身、自行車道、租車行不算。距離為直線距離。」
 */
export declare function renderHub(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'markets' | 'stroll' }>, go: Go): void;

// ---- near.ts 追加（第 2 輪）----
/** 我附近首頁：NEAR_ACTIONS 只剩「吃東西」，改成橫跨整列的一張大方塊；其餘不變。 */
/**
 * 我附近的景點＋夜市：同 renderNearList，候選＝kind 為 spot（且不是 isNoiseSpot 雜訊）或 nightmarket；
 * 標題「附近的景點、夜市」、sub「離你 2 公里內」、返回 → overview；小地圖 group 用 'spot'。
 */
export declare function renderNearStroll(el: HTMLElement, data: CoreData, go: Go): Promise<void>;
/**
 * 回家：getPosition → nearestStations(…, 1)。
 *   家已設定且≠最近站 → location.replace(viewToHash({ kind: 'train', stationId: 最近站, toId: 家 }))（不留歷史，避免返回又被導回來）。
 *   家未設定 → 標頭 simpleHeader('回家', 回 overview)，note「先設定家裡的車站（只存在這支手機）」＋ stationPicker → setHome 後同上 replace。
 *   家＝最近站 → note「你就在家裡的車站附近」＋ btn-small「換家裡的車站」。定位失敗 → 同 renderNear 的錯誤區塊。
 */
export declare function renderGoHome(el: HTMLElement, data: CoreData, go: Go): Promise<void>;

// ---- train.ts 改版（第 3 輪，長輩版）----
/** localStorage key：上次查的路線 JSON {"from":"1000","to":"4220"}。renderTrain 有 toId 時寫入。 */
export declare const LAST_ROUTE_KEY: 'train.lastRoute';
/**
 * 查火車起點：標頭 simpleHeader('查火車', 回 overview)。兩列大欄位「從」「到」（顯示已選站名，空的顯示提示；點了展開 stationPicker），
 * 右側對調鈕（aria-label「起訖對調」）；預填上次路線（站不存在就忽略）。兩站都選了且不同 → btn-primary「查車次」→ go(train, from, to)。
 */
export declare function renderTrainStart(el: HTMLElement, data: CoreData, go: Go): void;
/**
 * renderTrain 長輩版（取代原版面，資料邏輯不變）：
 *   標頭 simpleHeader('查火車', 回 trainStart)；起訖大字（30px）＋對調鈕 → go(train, to, from)；
 *   日期：今天、明天兩顆大按鈕（dayLabel；只列在 timetableDates 裡的）＋其他日期放一個小 select「其他日期」；
 *   今天：從現在起；第一班做成「下一班」大卡（深藍 #3d566e）：countdownText(depMin − 現在分鐘)、44px 時間「出發 → 抵達」、車種車次與行車時間、
 *     兩格票價「全票」「敬老、愛心、孩童」（child 價）；其餘「再來的班次」大字卡（時間 28px、車種、全／敬老票價）。其他日期沒有下一班大卡，只列班次。
 *   保留「看全天」切換（今天才有）、資料日期註記、去台鐵訂票（btn-primary）、note「敬老、愛心票請帶證件，以台鐵官網為準」。
 */
