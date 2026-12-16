// 資料管線介面（框架 v2026-12-11a：D20 傳統小吃＋名店認證；前版 v2026-12-10d 依 D1–D14 與 R1/R2 結果修訂）。實作者不得改簽名、常數與規則，有問題停下回報。
// 來源：車站／逐日時刻表／票價＝台鐵 ODS（免金鑰，D1、D2）；路線、站序、線形＝data/curated/tdx/（D3，已存好，不再下載）；
// 景點＝觀光署 Attraction ZIP（D8）；餐飲＝觀光署 Restaurant ZIP（D12）；市場與夜市＝data/curated/markets-geo.json（R1＋R2 產出，D9、D10）＋ markets-extra.json（R4，D16）；
// 傳統小吃＝data/curated/osm-snacks.json（OSM 每月快照，scripts/osm/snacks-snapshot.mjs 產生，D20）；名店認證＝data/curated/famous.json（D20）。
// 流程：fetch*（下載到 data/raw/）→ normalize*（純函式，轉成 src/shared/types）→ buildAll（寫 public/data/）
// 規則：raw 檔不進版控；normalize* 是純函式，必須在 tests/pipeline.test.ts 有單元測試。
import { mkdir, mkdtemp, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { DEFAULT_RADIUS_M, haversineMeters } from '../src/shared/geo';
import { buildNearbyIndex } from '../src/shared/nearby';
import { parseHHMM } from '../src/shared/timetable';
import { AWARD_NAMES } from '../src/shared/types';
import type { AwardName, DataMeta, FareByClass, FareTable, NearbyIndex, Poi, RailLine, Station, Timetable, TrainClass } from '../src/shared/types';
import { download, extractLists, isFresh, readJson } from './lib/data-io';
import { compareText, records, roundCoord } from './lib/records';
import { normalizeTourism } from './lib/tourism';

const stationsPath = 'data/raw/ods-stations.json';
const faresPath = 'data/raw/ods-fares.json';
function schedulePath(date: string): string {
  return 'data/raw/ods-schedule/' + date + '.json';
}

// ---- 下載（有網路、有副作用）----
export const ODS = 'https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource';
export const ODS_STATIONS_URL = `${ODS}/0518b833e8964d53bfea3f7691aea0ee`;
export const ODS_FARES_URL = `${ODS}/b9acae0f5fbf4e689e6aaff2109241b0`; // 約 171 MB JSON
/** 逐日班表清單頁（HTML），列出 yyyyMMdd.json 與各自的下載連結；檔案 id 不能從日期推算，要解析清單。 */
export const ODS_SCHEDULE_LIST_URL = `${ODS}/railway_schedule/JSON/list`;
export const ATTRACTION_ZIP_URL = 'https://media.taiwan.net.tw/XMLReleaseALL_public/v2.0/Zh_tw/Attraction-json.zip';
export const RESTAURANT_ZIP_URL = 'https://media.taiwan.net.tw/XMLReleaseALL_public/v2.0/Zh_tw/Restaurant-json.zip';

const tourism = [
  { dir: 'attraction', prefix: 'Attraction', url: ATTRACTION_ZIP_URL },
  { dir: 'restaurant', prefix: 'Restaurant', url: RESTAURANT_ZIP_URL },
] as const;

/** 下載存成 data/raw/ 底下的檔案，回傳路徑。檔案已存在且未滿 maxAgeH 小時就不重抓（預設 20：Actions 每天同時間跑，24 會隔天才更新）。 */
export function fetchTraStations(maxAgeH?: number): Promise<string> { // data/raw/ods-stations.json
  return download(ODS_STATIONS_URL, stationsPath, maxAgeH ?? 20);
}
export function fetchTraFares(maxAgeH?: number): Promise<string> { // data/raw/ods-fares.json
  // D23：票價很少變，檔案大小沒變就不重抓；最多 7 天強制重抓一次
  return download(ODS_FARES_URL, faresPath, maxAgeH ?? 20, 7 * 24);
}
/** 清單頁 HTML → yyyyMMdd → { 下載連結, 台鐵放檔時間（毫秒；清單沒寫就是 null） }。只收 ODS 網域的連結。 */
export function parseScheduleList(html: string): Map<string, { url: string; postedAt: number | null }> {
  const out = new Map<string, { url: string; postedAt: number | null }>();
  for (const row of html.split(/<tr\b/i)) {
    const time = row.match(/(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})/);
    for (const [, href, date] of row.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>\s*(\d{8})\.json\s*<\/a>/gi)) {
      const url = new URL(href, ODS_SCHEDULE_LIST_URL).href;
      if (url.startsWith(ODS + '/')) out.set(date, { url, postedAt: time ? Date.parse(time[1] + 'T' + time[2] + '+08:00') : null });
    }
  }
  return out;
}

/**
 * 解析清單頁，下載 dates 每一天，存 data/raw/ods-schedule/{yyyyMMdd}.json。
 * D23：手上的檔比清單的放檔時間新就不重抓；清單抓不到時沿用手上有的。清單和手上都沒有的日期略過並在 log 警告。
 */
export async function fetchTraTimetables(dates: string[]): Promise<string[]> {
  if (dates.some((date) => !/^\d{8}$/.test(date))) throw new Error('班表日期須為 yyyyMMdd');
  const requested = [...new Set(dates)];
  let links = new Map<string, { url: string; postedAt: number | null }>();
  for (let attempt = 1; attempt <= 3 && links.size === 0; attempt++) {
    try {
      const response = await fetch(ODS_SCHEDULE_LIST_URL, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      links = parseScheduleList(await response.text());
      if (links.size === 0) throw new Error('清單是空的');
    } catch (error) {
      console.warn('班表清單下載失敗（第 ' + attempt + ' 次）：' + String(error));
    }
  }
  const paths: string[] = [];
  for (const date of requested) {
    const path = schedulePath(date);
    const link = links.get(date);
    if (link) paths.push(await download(link.url, path, link.postedAt === null ? 20 : (Date.now() - link.postedAt) / 3_600_000));
    else if (await isFresh(path, Infinity)) paths.push(path);
    else console.warn('ODS 班表清單缺少日期 ' + date);
  }
  return paths;
}
/** 下載並解壓到 data/raw/attraction/、data/raw/restaurant/（用 Node 內建或已裝套件解壓；不准新增套件，做不到就停下回報）。 */
export async function fetchTourism(maxAgeH?: number): Promise<void> {
  const age = maxAgeH ?? 20;
  for (const { dir, prefix, url } of tourism) {
    const target = 'data/raw/' + dir;
    const names = [prefix + 'List.json', prefix + 'ServiceTimeList.json'];
    const cached = await Promise.all(names.map((name) => isFresh(target + '/' + name, age)));
    if (cached.every(Boolean)) continue;
    const zip = await download(url, target + '.zip', age);
    // 下載失敗沿用舊 ZIP：已解過就不重解，免得檔案時間變新、下次誤判不用抓
    if (!(await isFresh(zip, age)) && (await Promise.all(names.map((name) => isFresh(target + '/' + name, Infinity)))).every(Boolean)) continue;
    await extractLists(zip, target, names);
  }
}

// ---- 轉換（純函式）----
/** 不載客的站：調車場、基地，地圖上不顯示。 */
export const EXCLUDED_STATIONS = ['1998', '5998', '5999'] as const; // 樹林調車場、南方小站、潮州基地

/** 虛擬站併入實體站：時刻表與票價遇到左邊的 id 一律換成右邊的。 */
export const STATION_ALIAS: Record<string, string> = { '1001': '1000' }; // 臺北-環島（與臺北同座標）→ 臺北

/**
 * ODS 車站 JSON → Station[]。
 * - id＝stationCode；name＝stationName；nameEn＝stationEName；gps "緯度 經度" → lat/lng。
 * - county＝stationAddrTw 去空白後前 3 字，「台」→「臺」；地址空的不填。
 * - 去掉 EXCLUDED_STATIONS 與 STATION_ALIAS 的左邊。operator 'TRA'。
 * - lineIds 依 TDX StationOfLine 填（stationOfLine 參數）；不在任何路線的站 lineIds 為 []。
 * - 依 id 升冪。
 */
export function normalizeStations(raw: unknown, rawStationOfLine: unknown): Station[] {
  interface StationRow {
    stationCode: string;
    stationName: string;
    stationEName?: string;
    stationAddrTw?: string;
    gps: string;
  }
  const lineIds = new Map<string, string[]>();
  for (const [line, stations] of lineStationIds(rawStationOfLine)) {
    for (const id of new Set(stations)) {
      const ids = lineIds.get(id) ?? [];
      ids.push(line);
      lineIds.set(id, ids);
    }
  }
  return records<StationRow>(raw, 'Stations')
    .filter(({ stationCode: id }) => !excluded(id) && !Object.hasOwn(STATION_ALIAS, id))
    .map(({ stationCode: id, stationName: name, stationEName: nameEn, stationAddrTw, gps }): Station => {
      const coords = gps.trim().split(/\s+/).map(Number);
      if (coords.length !== 2 || !coords.every(Number.isFinite)) throw new Error('車站座標無效 ' + id);
      const county = stationAddrTw?.replace(/\s/g, '').slice(0, 3).replaceAll('台', '臺');
      return {
        id, name, operator: 'TRA', lat: roundCoord(coords[0]), lng: roundCoord(coords[1]),
        ...(nameEn && { nameEn }), ...(county && { county }), lineIds: lineIds.get(id) ?? [],
      };
    })
    .sort((a, b) => compareText(a.id, b.id));
}

/**
 * TDX Line.LineID → 線形來源（D3 查證：Shape 的代碼和 Line 不一致）。
 * 'SL#0' 表示 Shape SL 的 MULTILINESTRING 第 0 段；'stations' 表示沒有線形，用站序座標連直線。
 */
export const SHAPE_MAP: Record<string, string[]> = {
  WL: ['WL'], 'WL-C': ['WL-C'], EL: ['EL'],
  SL: ['SL#1'], // 南迴線＝Shape SL 第 1 段（枋寮→臺東）
  SH: ['SL#0'], // 沙崙線＝Shape SL 第 0 段
  PX: ['PX'], SA: ['SA'], NW: ['NW'], LJ: ['LJ'], JJ: ['JJ'], CZ: ['CZ'],
  SU: ['stations'], // 蘇澳線沒有線形
};

/** 路線顏色（手機地圖用，幹線深、支線亮）。 */
export const LINE_COLORS: Record<string, string> = {
  WL: '#1f4e9c', 'WL-C': '#2f7fd1', EL: '#0b7a52', SL: '#c2410c',
  SH: '#a855f7', PX: '#db2777', SA: '#0891b2', NW: '#65a30d', LJ: '#ca8a04', JJ: '#dc2626', CZ: '#64748b', SU: '#0d9488',
};

/** 讀 data/curated/tdx/ 的三個檔，依 SHAPE_MAP 與 LINE_COLORS 組出 12 條 RailLine。對照表裡找不到的 LineID 直接丟 Error。站序裡的 STATION_ALIAS 左邊換成右邊，EXCLUDED 去掉。 */
export function normalizeLines(rawLines: unknown, rawStationOfLine: unknown, rawShapes: unknown, stations: Station[]): RailLine[] {
  interface LineRow { LineID: string; LineName: { Zh_tw: string } }
  interface ShapeRow { LineID: string; Geometry: string }
  const stationIdsByLine = lineStationIds(rawStationOfLine);
  const stationById = new Map(stations.map((station) => [station.id, station]));
  const shapes = new Map(records<ShapeRow>(rawShapes, 'Shapes').map((shape) => [shape.LineID, shape.Geometry]));
  return records<LineRow>(rawLines, 'Lines').map(({ LineID: id, LineName }): RailLine => {
    if (!Object.hasOwn(SHAPE_MAP, id) || !Object.hasOwn(LINE_COLORS, id)) throw new Error('路線缺少對照 ' + id);
    const stationIds = stationIdsByLine.get(id);
    if (!stationIds) throw new Error('路線缺少站序 ' + id);
    const paths = SHAPE_MAP[id].flatMap((ref): [number, number][][] => {
      if (ref === 'stations') {
        return [stationIds.map((stationId) => {
          const station = stationById.get(stationId);
          if (!station) throw new Error('線形缺少車站 ' + stationId);
          return [roundCoord(station.lat, 5), roundCoord(station.lng, 5)];
        })];
      }
      const [shape, segment] = ref.split('#');
      const geometry = shapes.get(shape);
      if (!geometry) throw new Error('找不到線形 ' + ref);
      const paths = wktToPaths(geometry);
      if (segment === undefined) return paths;
      const path = paths[Number(segment)];
      if (!path) throw new Error('找不到線形區段 ' + ref);
      return [path];
    });
    return { id, name: LineName.Zh_tw, operator: 'TRA', color: LINE_COLORS[id], stationIds, paths };
  });
}

function excluded(id: string): boolean {
  return (EXCLUDED_STATIONS as readonly string[]).includes(id);
}

function stationId(id: string): string {
  return Object.hasOwn(STATION_ALIAS, id) ? STATION_ALIAS[id] : id;
}

function lineStationIds(raw: unknown): Map<string, string[]> {
  interface LineStations { LineID: string; Stations: { Sequence: number; StationID: string }[] }
  return new Map(records<LineStations>(raw, 'StationOfLines').map(({ LineID, Stations }) => [
    LineID,
    [...Stations].sort((a, b) => a.Sequence - b.Sequence).map((stop) => stationId(stop.StationID))
      .filter((id) => !excluded(id)),
  ]));
}

/** WKT LINESTRING / MULTILINESTRING → [lat,lng][][]（WKT 是 "lng lat" 順序）。座標四捨五入到 5 位小數。 */
export function wktToPaths(wkt: string): [number, number][][] {
  const match = /^\s*(LINESTRING|MULTILINESTRING)\s*\(([\s\S]*)\)\s*$/i.exec(wkt);
  if (!match) throw new Error('不支援的 WKT 線形');
  const body = match[2].trim();
  const segments = match[1].toUpperCase() === 'LINESTRING'
    ? [body]
    : body.replace(/^\(\s*|\s*\)$/g, '').split(/\)\s*,\s*\(/);
  return segments.map((segment) => segment.split(',').map((point) => {
    const coords = point.trim().split(/\s+/).map(Number);
    if (coords.length !== 2 || !coords.every(Number.isFinite)) throw new Error('無效的 WKT 座標 ' + point);
    return [roundCoord(coords[1], 5), roundCoord(coords[0], 5)];
  }));
}

/**
 * ODS CarClass → 票價分級（types.ts TrainClass 註解，官方碼表 v1.6）。
 * 110x 全系列（含 110A–110K）→ tze；111x → chu；1140、1141 → ordinary；112x、113x、115x → local。
 * 不載客碼（12xx、4200、5230）回 null（該班不收）。其他未知碼 → local 並 console.warn。
 */
export function classOfCarClass(code: string): TrainClass | null {
  if (/^110[A-Z0-9]$/.test(code)) return 'tze';
  if (/^111\d$/.test(code)) return 'chu';
  if (/^114[01]$/.test(code)) return 'ordinary';
  if (/^11[235]\d$/.test(code)) return 'local';
  if (/^12\d\d$/.test(code) || code === '4200' || code === '5230') return null;
  console.warn('未知 CarClass ' + code);
  return 'local';
}

/** 顯示用車種名。1101 太魯閣、1107 普悠瑪、110G/110H/110K 新自強（EMU3000）、其餘 110x 自強；111x 莒光；112x 復興；1131、1135 區間；1132 區間快；1130 電車；1140 普快；1141 柴快；115x 普通車；未知碼回 '列車'。 */
export function typeNameOfCarClass(code: string): string {
  switch (code) {
    case '1101': return '太魯閣';
    case '1107': return '普悠瑪';
    case '110G':
    case '110H':
    case '110K': return '新自強';
    case '1131':
    case '1135': return '區間';
    case '1132': return '區間快';
    case '1130': return '電車';
    case '1140': return '普快';
    case '1141': return '柴快';
  }
  if (/^110[A-Z0-9]$/.test(code)) return '自強';
  if (/^111\d$/.test(code)) return '莒光';
  if (/^112\d$/.test(code)) return '復興';
  if (/^115\d$/.test(code)) return '普通車';
  return '列車';
}

/**
 * ODS 單日班表 → Timetable。
 * - 每班：no＝Train；trainClass／typeName 用上面兩個函式（classOfCarClass 回 null 的整班略過）；direction：LineDir "1"→0、"2"→1；note＝Note（空字串不填）。
 * - stops 依 Order 數字升冪；Station 套 STATION_ALIAS；EXCLUDED 站略過該停靠。
 * - "HH:MM:SS" 用 parseHHMM 轉分鐘；跨午夜處理：沿停靠順序，若某個時刻小於前一個時刻（含同站 arr→dep），之後全部加 1440（可能不只一次）。
 * - updatedAt＝外層 UpdateTime 轉 ISO（缺或無法解析就用 builtAt 參數；無法解析時 console.warn 日期與原值，C11）。trains 依 no 字串升冪。
 */
export function normalizeTimetable(raw: unknown, date: string, builtAt: string): Timetable {
  interface TimetableRow {
    Train: string;
    CarClass: string;
    LineDir: string;
    Note?: string;
    TimeInfos: { Station: string; Order: string; ARRTime: string; DEPTime: string }[];
  }
  const updated = (raw as { UpdateTime?: unknown }).UpdateTime;
  const text = typeof updated === 'string' ? updated.trim() : '';
  const parsed = text ? new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text)
    ? text.replace(' ', 'T') + '+08:00' : text) : null;
  const valid = parsed !== null && !Number.isNaN(parsed.getTime());
  if (updated !== undefined && !valid) console.warn('班表 ' + date + ' 的 UpdateTime 無法解析：' + JSON.stringify(updated) + '，改用建置時間');
  const updatedAt = valid ? parsed.toISOString() : builtAt;
  const trains: Timetable['trains'] = [];
  for (const row of records<TimetableRow>(raw, 'TrainInfos')) {
    const trainClass = classOfCarClass(row.CarClass);
    if (trainClass === null) continue;
    let dayOffset = 0;
    let previous = 0;
    const minute = (time: string): number => {
      const value = parseHHMM(time);
      if (value < previous) dayOffset += 1440;
      previous = value;
      return value + dayOffset;
    };
    const stops = [...row.TimeInfos].sort((a, b) => Number(a.Order) - Number(b.Order))
      .filter((stop) => !excluded(stationId(stop.Station)))
      .map((stop) => ({ stationId: stationId(stop.Station), arr: minute(stop.ARRTime), dep: minute(stop.DEPTime) }));
    trains.push({
      no: row.Train, trainClass, typeName: typeNameOfCarClass(row.CarClass),
      direction: row.LineDir === '2' ? 1 : 0, stops, ...(row.Note && { note: row.Note }),
    });
  }
  return { date, updatedAt, trains: trains.sort((a, b) => compareText(a.no, b.no)) };
}

/**
 * 前一日開出、過午夜才停靠的班次（C07）：prev 中有停靠時刻 >= 1440 的車，所有時刻減 1440，只留 dep >= 0 的停靠
 * （arr 小於 0 的改成 0）；留下不到 2 站的略過。回傳的車接在當日 trains 後面，查當日 00:xx 才找得到。
 */
export function carryOverTrains(prev: Timetable): Timetable['trains'] {
  const out: Timetable['trains'] = [];
  for (const train of prev.trains) {
    if (!train.stops.some((stop) => stop.dep >= 1440 || stop.arr >= 1440)) continue;
    const stops = train.stops.filter((stop) => stop.dep >= 1440)
      .map((stop) => ({ ...stop, arr: Math.max(stop.arr - 1440, 0), dep: stop.dep - 1440 }));
    if (stops.length >= 2) out.push({ ...train, stops });
  }
  return out;
}

/** 線上建置的班表最低門檻（C03）：今天的班表要在，且車次 >= 這個數（平日約 900 班）；不到就丟錯，讓 Actions 改用備份。 */
export const MIN_TODAY_TRAINS = 300;

/**
 * ODS 票價 JSON → 起站id → FareTable。
 * - 起訖套 STATION_ALIAS、去掉 EXCLUDED；套完起訖相同的略過。
 * - 同一起訖有兩列（環島兩方向）：取 mileage 較小那列（D6）。
 * - details 依 trnclassCode：1、2、3、11 → tze；4 → chu；5、6、10 → local；7 → ordinary；其他碼略過。
 * - 同級多個碼取 adultTktPrice 最低的那組（adult、child 同一組），價格不一致時 console.warn（每種起訖最多一行，總數超過 20 行只印總數）。
 * - adultTktPrice 或 childTktPrice 是 null 的該碼略過。
 */
export function normalizeFares(raw: unknown): Record<string, FareTable> {
  interface FareRow {
    startStaCode: string;
    endStaCode: string;
    mileage: number;
    details: { trnclassCode: number; adultTktPrice: number | null; childTktPrice: number | null }[];
  }
  const fareClass: Partial<Record<number, TrainClass>> = {
    1: 'tze', 2: 'tze', 3: 'tze', 11: 'tze', 4: 'chu', 5: 'local', 6: 'local', 10: 'local', 7: 'ordinary',
  };
  const chosen = new Map<string, Map<string, FareRow>>();
  for (const row of records<FareRow>(raw, 'Fares')) {
    const from = stationId(row.startStaCode);
    const to = stationId(row.endStaCode);
    if (from === to || excluded(from) || excluded(to)) continue;
    const destinations = chosen.get(from) ?? new Map<string, FareRow>();
    const previous = destinations.get(to);
    if (!previous || row.mileage < previous.mileage) destinations.set(to, row);
    chosen.set(from, destinations);
  }
  const conflicts: string[] = [];
  const fares: Record<string, FareTable> = Object.fromEntries([...chosen].map(([from, destinations]) => [
    from,
    Object.fromEntries([...destinations].map(([to, row]) => {
      const prices: FareByClass = {};
      let conflict = false;
      for (const { trnclassCode, adultTktPrice: adult, childTktPrice: child } of row.details) {
        const grade = fareClass[trnclassCode];
        if (!grade || adult == null || child == null) continue;
        const previous = prices[grade];
        if (previous && (previous.adult !== adult || previous.child !== child)) conflict = true;
        if (!previous || adult < previous.adult) prices[grade] = { adult, child };
      }
      if (conflict) conflicts.push(from + '→' + to);
      return [to, prices];
    })),
  ]));
  if (conflicts.length > 20) console.warn('票價價格不一致：' + conflicts.length + ' 筆起訖');
  else for (const pair of conflicts) console.warn('票價價格不一致：' + pair);
  return fares;
}

/**
 * 觀光署 AttractionList.json（Opus 2026-12-10 實測：5,944 筆，全部有座標）→ kind='spot'，id "tour:" + AttractionID，source「交通部觀光署」。
 * - 名稱去掉「宜蘭：」這種「縣市名＋全形或半形冒號」前綴。
 * - 去重：去前綴後同名，且相距 < 100 m → 保留 Description 較長的那筆。不同名、同座標的不合併。
 * - address＝PostalAddress.City＋Town＋StreetAddress（缺的略過）。
 * - hours 取 ServiceTimeInfo；空字串時改用 AttractionServiceTimeList.json（同 AttractionID）的 ServiceTimes 組成一行文字，格式自訂但要寫在測試裡。
 * - desc 取 Description 前 200 字（以 Array.from 算字，不切斷代理字元）。
 * - sourceUrl＝WebsiteURL（有才填）。座標四捨五入到 6 位小數。
 */
export function normalizeSpots(raw: unknown, rawServiceTime?: unknown): Poi[] {
  return normalizeTourism(raw, rawServiceTime, 'Attraction');
}

/**
 * 觀光署 RestaurantList.json → kind='food'（Opus 實測：4,644 筆，2 筆沒座標）。id "food:" + RestaurantID。
 * - 排除名稱符合 RESTAURANT_EXCLUDE 的；沒座標的略過。
 * - 其餘規則與 normalizeSpots 相同（ServiceTime 對應 RestaurantServiceTimeList.json）。
 */
export const RESTAURANT_EXCLUDE = /飯店|酒店|渡假|度假|會館|旅館|旅店|民宿|villa|resort|hotel/i;
export function normalizeRestaurants(raw: unknown, rawServiceTime?: unknown): Poi[] {
  return normalizeTourism(raw, rawServiceTime, 'Restaurant', RESTAURANT_EXCLUDE);
}

/**
 * data/curated/markets-geo.json → Poi[]。
 * - method 'none' 或 lat/lng 為 null 的略過。
 * - id、kind（market／nightmarket）沿用；name、address、hours 沿用（空字串不填）。
 * - source「經濟部商業發展署（2024-11 名冊）」；不填 desc。
 */
export function normalizeMarkets(rawGeo: unknown): Poi[] {
  type MarketRow = Pick<Poi, 'id' | 'kind' | 'name' | 'address' | 'hours'>
    & { method: string; lat: number | null; lng: number | null };
  const markets: Poi[] = [];
  for (const { method, id, kind, name, address, hours, lat, lng } of records<MarketRow>(rawGeo, 'Markets')) {
    if (method === 'none' || lat == null || lng == null) continue;
    markets.push({
      id, kind, name, lat: roundCoord(lat), lng: roundCoord(lng),
      source: '經濟部商業發展署（2024-11 名冊）', ...(address && { address }), ...(hours && { hours }),
    });
  }
  return markets;
}

/**
 * data/curated/markets-extra.json（D16，R4 查證的名冊漏收市場）→ Poi[]。
 * 只輸出 id、kind、name、lat、lng、source（資料檔 source 為「實地定位」時輸出「自行查證（地圖定位）」，其餘一律「OpenStreetMap（自行查證）」）；station、query 兩欄是對帳用，不進網站。address、hours 選填，有寫才輸出。
 * id 必須以 extra: 開頭、kind 必須是 market／nightmarket、座標必須是數字，不符就丟 Error（資料檔是人工維護的，錯了要擋下來）。
 */
export function normalizeExtraMarkets(raw: unknown): Poi[] {
  if (!Array.isArray(raw)) throw new Error('markets-extra.json 必須是陣列');
  return raw.map((row: Record<string, unknown>) => {
    const { id, kind, name, lat, lng, source, address, hours } = row;
    if (typeof id !== 'string' || !id.startsWith('extra:') || (kind !== 'market' && kind !== 'nightmarket')
      || typeof name !== 'string' || !name || typeof lat !== 'number' || typeof lng !== 'number') {
      throw new Error(`markets-extra.json 格式錯誤：${JSON.stringify(row)}`);
    }
    return { id, kind, name, lat: roundCoord(lat), lng: roundCoord(lng), source: source === '實地定位' ? '自行查證（地圖定位）' : 'OpenStreetMap（自行查證）',
      ...(typeof address === 'string' && address ? { address } : {}), ...(typeof hours === 'string' && hours ? { hours } : {}) };
  });
}

// ---- 傳統小吃與名店認證（D20，規格 collab/discuss-food/DECISION.md）----
export const SNACK_SOURCE = 'OpenStreetMap';
/** 只在名店名單、OSM 與觀光署都沒有的店：座標由地址推估。 */
export const FAMOUS_SOURCE = '名店認證名單（依地址推估位置）';
/** 同一家店跨來源合併的距離上限（公尺）。 */
export const FOOD_MERGE_M = 150;
/** 門牌鍵比對（applyFamous ①'）的距離上限（C09）：addressKey 不含縣市，跨縣市同路名同門牌不可併；同縣市地址推估最遠見過 8.5 km。 */
export const ADDRESS_MATCH_MAX_M = 20_000;

/**
 * 比對同名店用的鍵：
 * 1. 去掉全形或半形括號及其內容（「阿婆麵（總店）」→「阿婆麵」）；2. 去掉所有空白；3. 英文轉小寫；
 * 4. 結尾若是「總店」「本店」「小吃店」「小吃」「店」其中之一（依此順序比對，只去一次），去掉後至少剩 2 個字才去。
 */
export function foodNameKey(name: string): string {
  let key = name.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, '').toLowerCase();
  const suffix = ['總店', '本店', '小吃店', '小吃', '店'].find((item) => key.endsWith(item));
  if (suffix && [...key].length - [...suffix].length >= 2) key = key.slice(0, key.length - suffix.length);
  return key;
}

/**
 * 比對同門牌用的鍵（2026-12-11）：去空白、全形數字轉半形、「之」換成「-」、去掉樓層（「1樓」「4F」以後），
 * 再取「路名（可含段、巷、弄）＋門牌號」：最後一個符合 /[^\d市區鎮鄉里村縣]*?(路|街|大道)([一二三四五六七八九十]段)?(\d+巷)?(\d+弄)?\d+(-\d+)?號/ 的片段；沒有就回 null。
 * 例「苗栗縣通霄鎮中山路 127 號」與「苗栗縣通霄鎮內島里中山路127號」→ 都是「中山路127號」；「開山路 151 巷 7 之 1 號」→「開山路151巷7-1號」。
 */
export function addressKey(addr: string): string | null {
  const t = addr.replace(/\s+/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/之/g, '-');
  const all = [...t.matchAll(/[^\d市區鎮鄉里村縣]*?(?:路|街|大道)(?:[一二三四五六七八九十]段)?(?:\d+巷)?(?:\d+弄)?\d+(?:-\d+)?號/g)];
  return all.length ? all[all.length - 1][0] : null;
}

/**
 * data/curated/osm-snacks.json（{ fetchedAt: string, items: { id, name, lat, lng }[] }）→ Poi[]。
 * - 輸出 { id: 'osm:' + id, kind: 'snack', name, lat, lng（roundCoord）, source: SNACK_SOURCE }，其他欄位不填。
 * - 格式檢查：raw 不是物件、items 不是陣列、id 不符 /^[nwr]\d+$/、name 空字串、座標不是數字 → 丟 Error（訊息含該列 JSON）。
 * - 輸出順序同輸入。
 */
export function normalizeOsmSnacks(raw: unknown): Poi[] {
  const items = (raw as { items?: unknown } | null)?.items;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || !Array.isArray(items)) throw new Error('OSM 小吃快照格式錯誤');
  return items.map((item: { id?: unknown; name?: unknown; lat?: unknown; lng?: unknown }) => {
    const bad = typeof item !== 'object' || item === null || typeof item.id !== 'string' || !/^[nwr]\d+$/.test(item.id)
      || typeof item.name !== 'string' || item.name === '' || typeof item.lat !== 'number' || typeof item.lng !== 'number';
    if (bad) throw new Error('OSM 小吃格式錯誤 ' + JSON.stringify(item));
    const ok = item as { id: string; name: string; lat: number; lng: number };
    return { id: 'osm:' + ok.id, kind: 'snack' as const, name: ok.name, lat: roundCoord(ok.lat), lng: roundCoord(ok.lng), source: SNACK_SOURCE };
  });
}

/** 同一家店在 OSM 被標兩次的距離上限（公尺，D25）。 */
export const SNACK_DUP_M = 60;
/** 通稱，不是店名：同名也可能是兩家，不當重複。 */
export const GENERIC_SNACK_NAMES = ['小吃部', '早餐店', '小吃店', '麵店', '黑白切'] as const;

/**
 * OSM 小吃自己重複（D25）：店名完全相同（去空白）且距離 <= SNACK_DUP_M 只留一筆；GENERIC_SNACK_NAMES 不處理。
 * 留哪筆：id 在 keepIds（名店名單指到的）優先，其次 OSM 編號較大（較新）的。回新陣列，其餘保持原順序。
 */
export function dedupeSnacks(snacks: Poi[], keepIds: ReadonlySet<string>): Poi[] {
  const groups = new Map<string, Poi[]>();
  for (const poi of snacks) {
    const key = poi.name.replace(/\s+/g, '');
    if ((GENERIC_SNACK_NAMES as readonly string[]).includes(key)) continue;
    groups.set(key, [...(groups.get(key) ?? []), poi]);
  }
  const num = (poi: Poi) => Number(poi.id.replace(/\D/g, ''));
  const drop = new Set<string>();
  for (const group of groups.values()) {
    const kept: Poi[] = [];
    for (const poi of group.sort((a, b) => Number(keepIds.has(b.id)) - Number(keepIds.has(a.id)) || num(b) - num(a))) {
      if (kept.some((other) => haversineMeters(other, poi) <= SNACK_DUP_M)) drop.add(poi.id);
      else kept.push(poi);
    }
  }
  return snacks.filter((poi) => !drop.has(poi.id));
}

/** 自己補的小吃（D24）的出處。 */
export const EXTRA_SNACK_SOURCE = '自行查證（門牌位置）';

/** data/curated/snacks-extra.json（{ id: 'extra:…', name, lat, lng, q }[]，OSM 沒有、使用者指定要收的店）→ kind 'snack'。格式錯丟 Error。 */
export function normalizeExtraSnacks(raw: unknown): Poi[] {
  if (!Array.isArray(raw)) throw new Error('snacks-extra.json 必須是陣列');
  return raw.map((row: Record<string, unknown>) => {
    const { id, name, lat, lng, q } = row;
    if (typeof id !== 'string' || !id.startsWith('extra:') || typeof name !== 'string' || !name
      || typeof lat !== 'number' || typeof lng !== 'number' || typeof q !== 'string' || !q) {
      throw new Error('snacks-extra.json 格式錯誤：' + JSON.stringify(row));
    }
    return { id, kind: 'snack' as const, name, lat: roundCoord(lat), lng: roundCoord(lng), source: EXTRA_SNACK_SOURCE, q };
  });
}

/**
 * 把 data/curated/famous.json 的名店套到地點上（回新陣列，不改輸入物件；被改到的 Poi 是新物件）。
 * famous.json 每列只用 id（"fam:" 開頭）、name、lat、lng、awards（物件，key 為獎項名，例 { "500碗": ["2024(1)"] }）、addr（可無）、osm（可無，例 "n123"）；
 * station、stationName、m、loc 等欄位不進網站。格式錯（id 不是 fam: 開頭、name 空、座標不是數字、awards 不是物件或沒有任何 AWARD_NAMES 內的 key）→ 丟 Error。
 * 每列：
 *   awards ＝ AWARD_NAMES 中出現在該列 awards 的 key（依 AWARD_NAMES 順序）；不在 AWARD_NAMES 的 key 忽略。
 *   q ＝ addr 有值時「name + ' ' + addr」，否則不設。
 *   找目標：① osm 有值且 pois 有 id 'osm:' + osm 的點 → 它；
 *          ①' 否則 kind 為 food（觀光署）、foodNameKey 相同、addressKey(addr) 與 addressKey(food.address) 相同（都非 null）、且距離 <= ADDRESS_MATCH_MAX_M 的第一個點
 *             （2026-12-11：名店座標由地址推估，同名路段不同里時會錯到幾公里外，例白沙屯外省牛肉麵；觀光署座標是官方的）；
 *          ② 否則 kind 為 snack 或 food、foodNameKey(name) 相同、距離 <= FOOD_MERGE_M 的點中最近的一個（同距離取陣列中較前者）；
 *          ③ 都沒有 → 新增 { id: 該列 id, kind: 'snack', name, lat, lng（roundCoord）, source: FAMOUS_SOURCE }，依輸入順序接在陣列最後。
 *   套用：目標的 awards ＝ 原有 awards 與本列 awards 聯集（依 AWARD_NAMES 順序）；目標沒有 q 才設 q。目標的 name、座標、source 不變。
 * 多列套到同一點時依序累加。
 */
export function applyFamous(pois: Poi[], rawFamous: unknown): Poi[] {
  if (!Array.isArray(rawFamous)) throw new Error('名店名單格式錯誤');
  const out = [...pois];
  const unionAwards = (a: AwardName[] | undefined, b: AwardName[]) => AWARD_NAMES.filter((name) => a?.includes(name) || b.includes(name));
  for (const row of rawFamous as { id?: unknown; name?: unknown; lat?: unknown; lng?: unknown; awards?: unknown; addr?: unknown; osm?: unknown }[]) {
    const bad = typeof row !== 'object' || row === null || typeof row.id !== 'string' || !row.id.startsWith('fam:')
      || typeof row.name !== 'string' || row.name === '' || typeof row.lat !== 'number' || typeof row.lng !== 'number'
      || typeof row.awards !== 'object' || row.awards === null || Array.isArray(row.awards);
    if (bad) throw new Error('名店格式錯誤 ' + JSON.stringify(row));
    const ok = row as { id: string; name: string; lat: number; lng: number; awards: object; addr?: unknown; osm?: unknown };
    const rowAwards = AWARD_NAMES.filter((name) => name in ok.awards);
    if (rowAwards.length === 0) throw new Error('名店沒有有效獎項 ' + JSON.stringify(row));
    const name = ok.name;
    const q = typeof ok.addr === 'string' && ok.addr !== '' ? name + ' ' + ok.addr : undefined;
    let target = typeof ok.osm === 'string' && ok.osm !== '' ? out.findIndex((poi) => poi.id === 'osm:' + ok.osm) : -1;
    const addrKey = typeof ok.addr === 'string' ? addressKey(ok.addr) : null;
    if (target < 0 && addrKey) {
      const key = foodNameKey(name);
      target = out.findIndex((poi) => poi.kind === 'food' && poi.address !== undefined
        && foodNameKey(poi.name) === key && addressKey(poi.address) === addrKey && haversineMeters(ok, poi) <= ADDRESS_MATCH_MAX_M);
    }
    if (target < 0) {
      const key = foodNameKey(name);
      let best = Infinity;
      out.forEach((poi, index) => {
        if ((poi.kind !== 'snack' && poi.kind !== 'food') || foodNameKey(poi.name) !== key) return;
        const distance = haversineMeters(ok, poi);
        if (distance <= FOOD_MERGE_M && distance < best) { best = distance; target = index; }
      });
    }
    if (target < 0) {
      out.push({ id: ok.id, kind: 'snack', name, lat: roundCoord(ok.lat), lng: roundCoord(ok.lng), source: FAMOUS_SOURCE, awards: rowAwards, ...(q ? { q } : {}) });
      continue;
    }
    const old = out[target];
    out[target] = { ...old, awards: unionAwards(old.awards, rowAwards), ...(old.q === undefined && q ? { q } : {}) };
  }
  return out;
}

/**
 * 同一家店跨來源合併（DECISION 第 5 點）：kind 'snack' 的點，若有 kind 'food'（觀光署）的點 foodNameKey 相同且距離 <= FOOD_MERGE_M，
 * 就移除這個 snack，把它的 awards 聯集進最近的那個 food（依 AWARD_NAMES 順序）、food 沒有 q 時帶入 snack 的 q。
 * 回新陣列（不改輸入物件），其餘點保持原順序。
 */
export function dedupeFoods(pois: Poi[]): Poi[] {
  const out = [...pois];
  const removed = new Set<number>();
  pois.forEach((snack, index) => {
    if (snack.kind !== 'snack') return;
    const key = foodNameKey(snack.name);
    let target = -1;
    let best = Infinity;
    out.forEach((food, foodIndex) => {
      if (food.kind !== 'food' || foodNameKey(food.name) !== key) return;
      const distance = haversineMeters(snack, food);
      if (distance <= FOOD_MERGE_M && distance < best) { best = distance; target = foodIndex; }
    });
    if (target < 0) return;
    removed.add(index);
    const food = out[target];
    out[target] = {
      ...food,
      ...(snack.awards || food.awards ? { awards: AWARD_NAMES.filter((name) => food.awards?.includes(name) || snack.awards?.includes(name)) } : {}),
      ...(food.q === undefined && snack.q !== undefined ? { q: snack.q } : {}),
    };
  });
  return out.filter((_, index) => !removed.has(index));
}

/**
 * data/curated/food-overrides.json（{ exclude: string[] }，人工排除清單，值為 Poi id，例 "osm:n123"、"fam:店名:區"、"food:C3_..."）→ 移除這些點。
 * 格式錯（不是物件、exclude 不是字串陣列）→ 丟 Error；清單中找不到的 id（pois 與 knownIds 都沒有）用 console.warn 列出，不丟錯。回新陣列。
 */
export function applyFoodOverrides(pois: Poi[], rawOverrides: unknown, knownIds: Iterable<string> = []): Poi[] {
  const drop = foodOverrideIds(rawOverrides);
  const ids = new Set([...pois.map((poi) => poi.id), ...knownIds]);
  const missing = [...drop].filter((id) => !ids.has(id));
  if (missing.length > 0) console.warn('food-overrides 找不到這些 id：' + missing.join(', '));
  return pois.filter((poi) => !drop.has(poi.id));
}

/** food-overrides 的 exclude 清單（格式錯丟 Error，同 applyFoodOverrides）。 */
export function foodOverrideIds(rawOverrides: unknown): Set<string> {
  const exclude = (rawOverrides as { exclude?: unknown } | null)?.exclude;
  if (typeof rawOverrides !== 'object' || rawOverrides === null || !Array.isArray(exclude) || exclude.some((id) => typeof id !== 'string')) {
    throw new Error('food-overrides 格式錯誤');
  }
  return new Set(exclude as string[]);
}

/** 宮廟座標與名單的出處（D22）。 */
export const TEMPLE_SOURCE = '內政部全國宗教資訊網、OpenStreetMap';

/**
 * 大廟（D22）：data/curated/temples.json（{ fetchedAt, items: { id, name, lat, lng, area, deity?, tag?: '古蹟', tour?: string[] }[] }，
 * scripts/research/temples/ 產生）→ 從景點移除 tour 列出的觀光署景點（避免同一座廟列兩次），接上 kind 'temple' 的點；
 * 觀光署那筆的 address、hours、desc 帶過來；q＝「廟名（去掉括號） 縣市鄉鎮」。回新陣列，景點在前、宮廟依輸入順序在後。
 * 欄位格式錯或 id 重複 → 丟 Error；tour 找不到（觀光署下架）不丟錯。
 */
export function applyTemples(spots: Poi[], raw: unknown): Poi[] {
  const items = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new Error('宮廟名單格式錯誤');
  const byId = new Map(spots.map((poi) => [poi.id, poi]));
  const moved = new Set<string>();
  const ids = new Set<string>();
  const temples = items.map((item: { id?: unknown; name?: unknown; lat?: unknown; lng?: unknown; area?: unknown; deity?: string; tag?: string; tour?: string[] }): Poi => {
    const { id, name, lat, lng, area } = item;
    if (typeof id !== 'string' || typeof name !== 'string' || name === '' || typeof lat !== 'number' || typeof lng !== 'number'
      || typeof area !== 'string' || ids.has(id)) throw new Error('宮廟格式錯誤 ' + JSON.stringify(item));
    ids.add(id);
    const tours = (item.tour ?? []).flatMap((tourId) => byId.get(tourId) ?? []);
    for (const tour of tours) moved.add(tour.id);
    const { address, hours, desc } = tours[0] ?? {};
    return {
      id, kind: 'temple', name, lat: roundCoord(lat), lng: roundCoord(lng), source: TEMPLE_SOURCE,
      ...(address ? { address } : {}), ...(hours ? { hours } : {}), ...(desc ? { desc } : {}),
      ...(item.deity ? { deity: item.deity } : {}), ...(item.tag === '古蹟' ? { heritage: true as const } : {}),
      q: name.replace(/（[^）]*）/g, '') + ' ' + area,
    };
  });
  return [...spots.filter((poi) => !moved.has(poi.id)), ...temples];
}

/** 「市場」分頁＝market＋nightmarket；「吃東西」＝觀光署 food＋傳統小吃 snack（D20）；景點自成一組。nearby 的補位按組各自算（D14：一次只看一類）。 */
export const POI_GROUPS: Record<'spot' | 'temple' | 'food' | 'market', Poi['kind'][]> = {
  spot: ['spot'], temple: ['temple'], food: ['food', 'snack'], market: ['market', 'nightmarket'],
};

/** 各組 2 km 內一個都沒有時的補位筆數。吃東西不補位（D20 第 7 點：0 家顯示「附近尚未收錄傳統小吃」＋Google 找附近）。 */
export const GROUP_FALLBACK_N: Record<keyof typeof POI_GROUPS, number> = { spot: 3, temple: 3, food: 0, market: 3 };

/**
 * 每組各呼叫一次 buildNearbyIndex(stations, 該組 pois, { radiusM: DEFAULT_RADIUS_M, fallbackN: GROUP_FALLBACK_N[組] })，
 * 再按站合併三組，合併後依 m 升冪、同 m 依 poiId 升冪。
 */
export function buildGroupedNearby(stations: Station[], pois: Poi[]): NearbyIndex {
  const groups = (Object.keys(POI_GROUPS) as (keyof typeof POI_GROUPS)[]).map((name) => buildNearbyIndex(
    stations, pois.filter((poi) => POI_GROUPS[name].includes(poi.kind)), { radiusM: DEFAULT_RADIUS_M, fallbackN: GROUP_FALLBACK_N[name] },
  ));
  return Object.fromEntries(stations.map(({ id }) => [
    id, groups.flatMap((group) => group[id]).sort((a, b) => a.m - b.m || compareText(a.poiId, b.poiId)),
  ]));
}

// ---- 大站 ----
/** 大站門檻：自強號一天停靠班次（2026-12-10 班表：>= 40 有 29 站，臺北 116、苗栗 42；基隆 12 不算）。 */
export const MAJOR_TZE_STOPS = 40;

/**
 * 一定算大站的站名（使用者 2026-12-10 指定）：縣市政府所在地的車站＋山海線交會站（竹南、彰化）。
 * 南投縣、嘉義縣（太保）沒有台鐵站，不列。
 */
export const MAJOR_NAMES: readonly string[] = [
  '基隆', '臺北', '板橋', '桃園', '新竹', '竹北', '苗栗', '臺中', '彰化', '斗六', '嘉義', '臺南', '高雄', '屏東', '宜蘭', '花蓮', '臺東',
  '竹南',
];

/** 標記大站（回傳新陣列，不改原物件）：站名在 MAJOR_NAMES，或第一天班表自強號停靠 >= minStops 班。timetable 為 undefined 時只看站名。 */
export function markMajorStations(stations: Station[], timetable: Timetable | undefined, minStops = MAJOR_TZE_STOPS): Station[] {
  const count = new Map<string, number>();
  for (const train of timetable?.trains ?? []) {
    if (train.trainClass !== 'tze') continue;
    for (const stop of train.stops) count.set(stop.stationId, (count.get(stop.stationId) ?? 0) + 1);
  }
  const named = new Set(MAJOR_NAMES);
  return stations.map((station) => (named.has(station.name) || (count.get(station.id) ?? 0) >= minStops
    ? { ...station, major: true as const } : station));
}

// ---- 輸出 ----
/** 時刻表保留天數（D2）。 */
export const TIMETABLE_DAYS = 7;

/**
 * 寫出 public/data/（先清空該目錄）：
 *   meta.json（DataMeta）、stations.json、lines.json、
 *   pois.json（只收 nearby 用到的 Poi，依 id 升冪）、nearby.json、
 *   fares/{起站id}.json（每個起站一檔）、timetable/{YYYY-MM-DD}.json（今天起 TIMETABLE_DAYS 天，台灣時區）
 * JSON 不縮排；座標 6 位小數（線形 5 位）。
 * 選項 offline: true 時不下載，只用 data/raw/ 現有檔案。
 */
export async function buildAll(opts?: { offline?: boolean }): Promise<void> {
  const builtAt = new Date().toISOString();
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' })
    .format(new Date(builtAt));
  const dates = Array.from({ length: TIMETABLE_DAYS }, (_, index) =>
    new Date(Date.parse(today + 'T00:00:00Z') + index * 86_400_000).toISOString().slice(0, 10));
  const compactDates = dates.map((date) => date.replaceAll('-', ''));
  let scheduleFiles: string[];
  if (opts?.offline) {
    const available = await Promise.all(compactDates.map((date) => isFresh(schedulePath(date), Infinity)));
    scheduleFiles = compactDates.filter((date, index) => {
      if (!available[index]) console.warn('離線班表缺少日期 ' + date);
      return available[index];
    }).map(schedulePath);
  } else {
    const results = await Promise.all([fetchTraStations(), fetchTraFares(), fetchTourism(), fetchTraTimetables(compactDates)]);
    scheduleFiles = results[3];
  }

  const tdx = 'data/curated/tdx/tdx-';
  const marketsPath = 'data/curated/markets-geo.json';
  const extraMarketsPath = 'data/curated/markets-extra.json';
  const attractionPath = 'data/raw/attraction/AttractionList.json';
  const restaurantPath = 'data/raw/restaurant/RestaurantList.json';
  const stationOfLine = await readJson(tdx + 'StationOfLine.json');
  const stations = normalizeStations(await readJson(stationsPath), stationOfLine);
  const lines = normalizeLines(await readJson(tdx + 'Line.json'), stationOfLine, await readJson(tdx + 'Shape.json'), stations);
  const spots = normalizeSpots(await readJson(attractionPath), await readJson('data/raw/attraction/AttractionServiceTimeList.json'));
  const foods = normalizeRestaurants(await readJson(restaurantPath), await readJson('data/raw/restaurant/RestaurantServiceTimeList.json'));
  const markets = [...normalizeMarkets(await readJson(marketsPath)), ...normalizeExtraMarkets(await readJson(extraMarketsPath))];
  const snacksPath = 'data/curated/osm-snacks.json';
  const famousPath = 'data/curated/famous.json';
  const overridesPath = 'data/curated/food-overrides.json';
  const snacksRaw = await readJson(snacksPath);
  const extraSnacksPath = 'data/curated/snacks-extra.json';
  const osmSnacks = normalizeOsmSnacks(snacksRaw);
  const extraSnacks = normalizeExtraSnacks(await readJson(extraSnacksPath));
  // C10：排除要在合併前做——被排除的名店不套獎項；被排除的 OSM／觀光署點不在去重時把獎項併給別的點。
  const overrides = await readJson(overridesPath);
  const dropIds = foodOverrideIds(overrides);
  const famousRows = await readJson(famousPath);
  if (!Array.isArray(famousRows)) throw new Error('名店名單格式錯誤');
  const keptFamous = famousRows.filter((row: { id?: unknown }) => !dropIds.has(row.id as string));
  const famousIds = famousRows.map((row: { id?: unknown }) => String(row.id));
  // 觀光署／OSM 的點也要先排除再套名店（D24）：觀光署座標錯的那筆排除後，名店才會用自己的門牌座標
  const base = [...foods, ...osmSnacks, ...extraSnacks];
  const famousOsm = new Set(famousRows.flatMap((row: { osm?: unknown }) => (typeof row.osm === 'string' && row.osm ? ['osm:' + row.osm] : [])));
  const kept = (pois: Poi[]) => pois.filter((poi) => !dropIds.has(poi.id));
  const keptBase = [...kept(foods), ...dedupeSnacks(kept(osmSnacks), famousOsm), ...kept(extraSnacks)];
  const eats = dedupeFoods(applyFoodOverrides(applyFamous(keptBase, keptFamous), overrides, [...famousIds, ...base.map((poi) => poi.id)]));
  const templesPath = 'data/curated/temples.json';
  const templesRaw = await readJson(templesPath);
  const allPois = [...applyTemples(spots, templesRaw), ...eats, ...markets];
  const nearby = buildGroupedNearby(stations, allPois);
  const usedIds = new Set(Object.values(nearby).flatMap((entries) => entries.map((entry) => entry.poiId)));
  const usedPois = allPois.filter((poi) => usedIds.has(poi.id)).sort((a, b) => compareText(a.id, b.id));
  const fares = normalizeFares(await readJson(faresPath));
  const daily = await Promise.all(dates.filter((_, index) => scheduleFiles.includes(schedulePath(compactDates[index])))
    .map(async (date) => normalizeTimetable(await readJson(schedulePath(date.replaceAll('-', ''))), date, builtAt)));
  // C03：線上建置時今天的班表一定要有、且車次夠多，否則這次建置算失敗（Actions 會改用 Release 備份）；離線建置不檢查。
  const todayTable = daily.find((table) => table.date === today);
  if (!opts?.offline && (!todayTable || todayTable.trains.length < MIN_TODAY_TRAINS)) {
    throw new Error('今天（' + today + '）的班表' + (todayTable ? '只有 ' + todayTable.trains.length + ' 班' : '缺少') + '，建置失敗');
  }
  // C07：每天接上前一天過午夜的班次。今天的前一天 ODS 不提供，用今天班表自己的過午夜班次近似（每天班表大致相同）。
  const timetables = daily.map((table, index) => {
    const prev = index > 0 && daily[index - 1].date === dates[dates.indexOf(table.date) - 1] ? daily[index - 1] : table;
    const trains = [...table.trains, ...carryOverTrains(prev)];
    return { ...table, trains };
  });
  const openLicense = '政府資料開放授權條款第 1 版';
  const sources = [
    { name: '台鐵 ODS 車站', url: ODS_STATIONS_URL, path: stationsPath, license: openLicense },
    { name: '台鐵 ODS 票價', url: ODS_FARES_URL, path: faresPath, license: openLicense },
    ...scheduleFiles.map((path) => ({ name: '台鐵 ODS 逐日班表 ' + path.slice(-13, -5), url: ODS_SCHEDULE_LIST_URL, path, license: openLicense })),
    { name: 'TDX 鐵道路線', url: 'https://tdx.transportdata.tw/', path: tdx + 'Line.json', license: 'TDX 服務條款' },
    { name: '交通部觀光署景點', url: ATTRACTION_ZIP_URL, path: attractionPath, license: openLicense },
    { name: '交通部觀光署餐飲', url: RESTAURANT_ZIP_URL, path: restaurantPath, license: openLicense },
    { name: '經濟部商業發展署市場與夜市', url: 'https://www.aoc.gov.tw/', path: marketsPath, license: openLicense },
    { name: 'OpenStreetMap 市場與自行定位（名冊漏收，自行查證）', url: 'https://www.openstreetmap.org/', path: extraMarketsPath, license: 'ODbL' },
    { name: '宮廟：內政部全國宗教資訊網、文化部文化資產局、OpenStreetMap（人工挑選大廟）', url: 'https://data.gov.tw/dataset/8203', path: templesPath, license: '政府資料開放授權條款第 1 版／ODbL', fetchedAt: (templesRaw as { fetchedAt: string }).fetchedAt },
    { name: 'OpenStreetMap 傳統小吃（每月快照）', url: 'https://www.openstreetmap.org/copyright', path: snacksPath, license: 'ODbL', fetchedAt: (snacksRaw as { fetchedAt: string }).fetchedAt },
    { name: '自行補充的小吃（依門牌資料定位）', url: 'https://data.gov.tw/', path: extraSnacksPath, license: '政府資料開放授權條款第 1 版' },
    { name: '名店認證：500碗、500盤、500甜、米其林必比登推介得獎名單（依地址推估位置）', url: 'https://guide.michelin.com/tw/zh_TW', path: famousPath, license: '僅引用店名與獎項' },
  ];
  const meta: DataMeta = {
    builtAt,
    sources: await Promise.all(sources.map(async ({ path, fetchedAt, ...source }) => ({
      ...source, fetchedAt: fetchedAt ?? (await stat(path)).mtime.toISOString(),
    }))),
    counts: {
      stations: stations.length, lines: lines.length,
      spots: usedPois.filter((poi) => poi.kind === 'spot').length,
      markets: usedPois.filter((poi) => poi.kind === 'market').length,
      nightmarkets: usedPois.filter((poi) => poi.kind === 'nightmarket').length,
      foods: usedPois.filter((poi) => poi.kind === 'food').length,
      snacks: usedPois.filter((poi) => poi.kind === 'snack').length,
      temples: usedPois.filter((poi) => poi.kind === 'temple').length,
      famous: usedPois.filter((poi) => poi.awards !== undefined).length,
    },
    timetableDates: timetables.map((table) => table.date),
  };

  const workspace = await realpath('.');
  const parent = resolve(workspace, 'public');
  const cache = resolve(workspace, 'data/cache');
  await mkdir(parent, { recursive: true });
  await mkdir(cache, { recursive: true });
  if (await realpath(parent) !== parent || await realpath(cache) !== cache) throw new Error('建置目錄有重新導向');

  const stage = await mkdtemp(cache + sep + 'public-data-');
  const output = resolve(parent, 'data');
  try {
    await mkdir(stage + '/fares');
    await mkdir(stage + '/timetable');
    const write = (file: string, data: unknown) => writeFile(stage + '/' + file + '.json', JSON.stringify(data));
    const writes = await Promise.allSettled([
      write('stations', markMajorStations(stations, daily[0])), write('lines', lines), write('pois', usedPois), write('nearby', nearby),
      ...Object.entries(fares).map(([id, table]) => write('fares/' + id, table)),
      ...timetables.map((table) => write('timetable/' + table.date, table)),
    ]);
    const failed = writes.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
    await write('meta', meta);
    await rm(output, { recursive: true, force: true });
    await rename(stage, output);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
