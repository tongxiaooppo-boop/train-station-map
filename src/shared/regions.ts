import type { Station } from './types';

// 手機版地圖分區：總圖點分區 → 縮放到該區，站點放大好點。
export type RegionId = 'north' | 'central' | 'south' | 'east';

export interface Region {
  id: RegionId;
  name: string;
  counties: string[]; // 用 TDX 縣市原字（臺）
}

/** 分區定義（宜蘭歸東部：同屬東部幹線，旅遊動線一致）。 */
export const REGIONS: Region[] = [
  { id: 'north', name: '北部', counties: ['基隆市', '臺北市', '新北市', '桃園市', '新竹縣', '新竹市'] },
  { id: 'central', name: '中部', counties: ['苗栗縣', '臺中市', '彰化縣', '南投縣', '雲林縣'] },
  { id: 'south', name: '南部', counties: ['嘉義縣', '嘉義市', '臺南市', '高雄市', '屏東縣'] },
  { id: 'east', name: '東部', counties: ['宜蘭縣', '花蓮縣', '臺東縣'] },
];

/**
 * 選站畫面「或點支線：」那排（使用者 12-17 定）。id 是 lines.json 的線 id，點了照 stationIds 順序列站。
 * 跨區的線兩區都放；成追線、蘇澳線只有兩站，不放。
 */
export const BRANCH_LINES: Record<RegionId, { id: string; name: string }[]> = {
  north: [{ id: 'PX', name: '平溪線' }, { id: 'SA', name: '深澳線' }, { id: 'NW', name: '內灣線' }, { id: 'LJ', name: '六家線' }],
  central: [{ id: 'WL-C', name: '海線' }, { id: 'JJ', name: '集集線' }],
  south: [{ id: 'SH', name: '沙崙線' }, { id: 'SL', name: '南迴線' }],
  east: [{ id: 'SL', name: '南迴線' }],
};

/** 依縣市判斷分區；縣市缺漏或不在表中回 null（「台」視同「臺」）。 */
export function regionOfStation(st: Pick<Station, 'county'>): RegionId | null {
  const county = st.county?.replace(/台/g, '臺');
  return REGIONS.find((region) => county && region.counties.includes(county))?.id ?? null;
}

/**
 * 分區範圍：該區所有車站座標的外框，四邊各外推 padDeg 度。
 * 回傳 [[南, 西], [北, 東]]（Leaflet fitBounds 格式）。該區沒有車站回 null。
 */
export function regionBounds(
  stations: Station[],
  region: RegionId,
  padDeg = 0.02,
): [[number, number], [number, number]] | null {
  const members = stations.filter((station) => regionOfStation(station) === region);
  if (members.length === 0) return null;

  const latitudes = members.map((station) => station.lat);
  const longitudes = members.map((station) => station.lng);
  return [
    [Math.min(...latitudes) - padDeg, Math.min(...longitudes) - padDeg],
    [Math.max(...latitudes) + padDeg, Math.max(...longitudes) + padDeg],
  ];
}
