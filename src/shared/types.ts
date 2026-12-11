// 資料型別（框架 v2026-12-11a：傳統小吃＋名店認證 D20；前版 v2026-12-10b 依 R0 交叉查證修訂）。實作者不得修改，有問題停下回報。
// 這些型別同時是 public/data/*.json 的格式契約：腳本產出、網頁讀取都以此為準。

export interface LatLng {
  lat: number;
  lng: number;
}

export type Operator = 'TRA' | 'THSR';

/** 車站。id 用 TDX StationID（台鐵 4 碼，例 "1000" 臺北）。 */
export interface Station extends LatLng {
  id: string;
  operator: Operator;
  name: string; // 中文站名，用 TDX 原字（「臺」不轉「台」），搜尋時另做正規化
  nameEn?: string;
  county?: string; // 縣市
  lineIds: string[]; // 所屬路線 RailLine.id
  /** 大站：縣市政府所在站、山海線交會站，或自強號一天停靠 >= 40 班（pipeline markMajorStations）。選站按鈕上色用。 */
  major?: true;
}

/** 路線，用來在地圖上畫鐵道。 */
export interface RailLine {
  id: string; // TDX LineID
  operator: Operator;
  name: string; // 例「西部幹線」「平溪線」
  color: string; // CSS 色碼
  stationIds: string[]; // 依里程順序
  /** 線形：多段折線，每段為 [lat, lng] 陣列（Leaflet 順序）。 */
  paths: [number, number][][];
}

/**
 * food＝觀光署餐飲（官方推薦，各縣市收錄數量不一，沒有評分）。
 * snack＝傳統小吃（D20）：OpenStreetMap 快照 data/curated/osm-snacks.json，或只在名店認證名單、OSM 沒有的店。
 * temple＝大廟（D22）：data/curated/temples.json，人工挑過，不收小福德祠、宗祠、忠烈祠。
 */
export type PoiKind = 'spot' | 'market' | 'nightmarket' | 'food' | 'snack' | 'temple';

/** 名店認證的獎項（D20），顯示順序即此順序。 */
export const AWARD_NAMES = ['500碗', '500盤', '500甜', '必比登'] as const;
export type AwardName = (typeof AWARD_NAMES)[number];

/** 周邊地點：景點或菜市場。 */
export interface Poi extends LatLng {
  id: string; // 來源前綴＋原始 id，例 "tour:C1_315080500H_000001"、"mkt:TPE-012"、"osm:node/123"
  kind: PoiKind;
  name: string;
  address?: string;
  hours?: string; // 原文營業／開放時間
  desc?: string; // 簡介，最多 200 字
  source: string; // 顯示用出處，例「交通部觀光署」「臺北市市場處」「OpenStreetMap」
  sourceUrl?: string;
  placeId?: string; // Google place id（有才填，不另外查）
  /** 名店認證（D20）：得過的獎項，依 AWARD_NAMES 順序、不重複；沒得過就不填。畫面統一標「名店認證」並附獎項名。 */
  awards?: AwardName[];
  /** 主祀神（D22，只有 temple 有；不確定就不填），例「媽祖」。 */
  deity?: string;
  /** 文化資產登錄為古蹟（D22，只有 temple 有）。 */
  heritage?: true;
  /** Google 地圖查詢字串（D20、D22 宮廟為「廟名 縣市鄉鎮」）：名店為「店名 地址」，給 placeUrl／directionsUrl 用；畫面不顯示，其他地點不填。 */
  q?: string;
}

/** 某站周邊的一筆地點。 */
export interface NearbyEntry {
  poiId: string;
  m: number; // 直線距離，公尺，四捨五入成整數
  /** true 表示超出半徑，是「最近的 N 個」補位結果。 */
  outside?: true;
}

/** stationId → 依距離由近到遠排序的地點。 */
export type NearbyIndex = Record<string, NearbyEntry[]>;

/**
 * 票價車種分級（台鐵 ODS 官方碼表 v1.6，R0 查證）：
 * tze＝自強級：CarClass 110x 全系列（含太魯閣 1101、普悠瑪 1107、EMU3000 110G/110H、碼表外的 110K）；票價碼 1、2、3、11
 * chu＝莒光級：CarClass 111x；票價碼 4
 * local＝區間級：復興 112x、電車／區間／區間快 113x、普通車 115x；票價碼 5、6、10
 * ordinary＝普快級：普快 1140、柴快 1141；票價碼 7（比區間低一檔）
 * 碼表外的未知 CarClass：名稱含「自強」→ tze，否則 local，並在建置 log 警告。
 */
export type TrainClass = 'tze' | 'chu' | 'local' | 'ordinary';

/** 一級票價（新台幣元），直接取 ODS adultTktPrice／childTktPrice，不自行計算孩童票（R0：約 6% 不等於半價）。 */
export interface FarePair {
  adult: number;
  child: number;
}

/** 某起訖站各級票價。某級沒有就省略。 */
export type FareByClass = Partial<Record<TrainClass, FarePair>>;

/** 單一起站的票價表：目的站 id → 各級票價。存成 public/data/fares/{起站id}.json。 */
export type FareTable = Record<string, FareByClass>;

export interface TrainStop {
  stationId: string;
  /** 自當天 00:00 起算的分鐘數；跨午夜大於 1440。起站 arr = dep。 */
  arr: number;
  dep: number;
}

export interface Train {
  no: string; // 車次，例 "123"
  trainClass: TrainClass;
  typeName: string; // 顯示用車種，例「普悠瑪」「區間快」
  direction: 0 | 1; // ODS LineDir 1（順行）→ 0；2（逆行）→ 1
  stops: TrainStop[]; // 依停靠順序
  note?: string; // 例「每日行駛」「週五、日行駛」
}

export interface Timetable {
  /** 當日時刻表日期 YYYY-MM-DD（ODS 只有逐日班表，沒有定期版）。存成 public/data/timetable/{date}.json，保留今天起 7 天。 */
  date: string;
  updatedAt: string; // ISO 時間
  trains: Train[];
}

/** 兩站間的一班直達車（查詢結果）。 */
export interface Journey {
  trainNo: string;
  trainClass: TrainClass;
  typeName: string;
  depMin: number;
  arrMin: number;
  durationMin: number;
}

/** public/data/meta.json：資料版本與出處。 */
export interface DataMeta {
  builtAt: string;
  sources: { name: string; url: string; license: string; fetchedAt: string }[];
  counts: { stations: number; lines: number; spots: number; markets: number; nightmarkets: number; foods: number; snacks: number; famous: number; temples: number };
  timetableDates: string[]; // 已產出的時刻表日期，升冪
}
