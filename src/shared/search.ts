import type { Station } from './types';

/** 站名正規化：「台」→「臺」、去空白、去結尾「站」、英文轉小寫。 */
export function normalizeStationName(s: string): string {
  return s.replace(/台/g, '臺').replace(/\s/g, '').replace(/站$/, '').toLowerCase();
}

function matchRank(name: string, query: string): number {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  return name.includes(query) ? 2 : Infinity;
}

/**
 * 站名搜尋：正規化後比對中文名與英文名。
 * 排序：完全相符 > 開頭相符 > 包含；同級依 id 升冪。最多 limit 筆。
 */
export function searchStations(stations: Station[], query: string, limit = 10): Station[] {
  const normalized = normalizeStationName(query);
  if (!normalized || limit <= 0) return [];

  const matches = stations.map((station) => ({
    station,
    rank: Math.min(
      matchRank(normalizeStationName(station.name), normalized),
      matchRank(normalizeStationName(station.nameEn ?? ''), normalized),
    ),
  })).filter(({ rank }) => Number.isFinite(rank));
  matches.sort((a, b) => a.rank - b.rank
    || (a.station.id < b.station.id ? -1 : Number(a.station.id > b.station.id)));
  return matches.slice(0, limit).map(({ station }) => station);
}
