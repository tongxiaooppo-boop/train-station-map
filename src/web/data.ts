// 網頁讀資料（框架 v2026-12-10e）：只從 public/data/ 讀，不呼叫任何外部 API。
import type { DataMeta, FareTable, NearbyIndex, Poi, RailLine, Station, Timetable } from '../shared/types';

export const DATA_BASE = `${import.meta.env.BASE_URL}data/`;

/** 啟動時一次載入的核心資料。 */
export interface CoreData {
  meta: DataMeta;
  stations: Station[];
  lines: RailLine[];
  pois: Map<string, Poi>; // id → Poi
  nearby: NearbyIndex;
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${DATA_BASE}${path}`);
  if (!res.ok) throw new Error(`讀取 ${path} 失敗（${res.status}）`);
  return (await res.json()) as T;
}

export async function loadCore(): Promise<CoreData> {
  const [meta, stations, lines, poiList, nearby] = await Promise.all([
    getJson<DataMeta>('meta.json'),
    getJson<Station[]>('stations.json'),
    getJson<RailLine[]>('lines.json'),
    getJson<Poi[]>('pois.json'),
    getJson<NearbyIndex>('nearby.json'),
  ]);
  return { meta, stations, lines, pois: new Map(poiList.map((p) => [p.id, p])), nearby };
}

const fareCache = new Map<string, Promise<FareTable>>();
const timetableCache = new Map<string, Promise<Timetable>>();

function cached<T>(cache: Map<string, Promise<T>>, key: string, path: string): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    p = getJson<T>(path);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** 依起站載入票價表（記憶體快取）。 */
export function loadFareTable(fromId: string): Promise<FareTable> {
  return cached(fareCache, fromId, `fares/${encodeURIComponent(fromId)}.json`);
}

/** 只在使用者查直達車時才載入：public/data/timetable/{date}.json（記憶體快取）。 */
export function loadTimetable(date: string): Promise<Timetable> {
  return cached(timetableCache, date, `timetable/${encodeURIComponent(date)}.json`);
}
