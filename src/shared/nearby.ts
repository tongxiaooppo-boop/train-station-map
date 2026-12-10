import type { LatLng, NearbyEntry, NearbyIndex, Poi, Station } from './types';
import { haversineMeters } from './geo';

export interface NearbyOptions {
  radiusM: number; // 半徑內全收（含等於半徑）
  fallbackN: number; // 半徑內一個都沒有時，改收最近的 N 個並標 outside: true
}

/**
 * 每個車站算出周邊地點。
 * - 距離用 haversineMeters，存入時 Math.round。
 * - 排序：距離由近到遠；同距離（取整後）依 poiId 字串升冪。
 * - 每個車站都要有 key，即使 pois 為空也給 []。
 * - 景點與市場一起算，不分開補位（補位以全部地點中最近的 N 個為準）。
 */
export function buildNearbyIndex(stations: Station[], pois: Poi[], opts: NearbyOptions): NearbyIndex {
  return Object.fromEntries(stations.map((station) => [station.id, nearbyFor(station, pois, opts)]));
}

/** 單一點的周邊地點，規則同 buildNearbyIndex（「我附近」也用這個）。 */
export function nearbyFor(point: LatLng, pois: Poi[], opts: NearbyOptions): NearbyEntry[] {
  const distances = pois.map((poi) => {
    const straightM = haversineMeters(point, poi);
    return { straightM, entry: { poiId: poi.id, m: Math.round(straightM) } };
  });
  distances.sort((a, b) => a.entry.m - b.entry.m
    || (a.entry.poiId < b.entry.poiId ? -1 : Number(a.entry.poiId > b.entry.poiId)));
  const nearby = distances.filter(({ straightM }) => straightM <= opts.radiusM);
  return nearby.length > 0
    ? nearby.map(({ entry }) => entry)
    : distances.slice(0, opts.fallbackN).map(({ entry }) => ({ ...entry, outside: true as const }));
}

/** 離 pos 最近的 n 個車站（近到遠；m 為取整後直線公尺；同距離依 id 升冪）。 */
export function nearestStations(stations: Station[], pos: LatLng, n: number): { station: Station; m: number }[] {
  return stations
    .map((station) => ({ station, m: Math.round(haversineMeters(pos, station)) }))
    .sort((a, b) => a.m - b.m || (a.station.id < b.station.id ? -1 : Number(a.station.id > b.station.id)))
    .slice(0, n);
}
