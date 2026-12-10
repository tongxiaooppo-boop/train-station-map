import type { LatLng } from './types';

// Google Maps URLs（https://developers.google.com/maps/documentation/urls），不需 API 金鑰。
// 座標一律 toFixed(6)，格式 "lat,lng"；參數值用 encodeURIComponent。

export type GmapsTravelMode = 'walking' | 'bicycling' | 'transit';

function encodeCoordinates({ lat, lng }: LatLng): string {
  return encodeURIComponent(`${lat.toFixed(6)},${lng.toFixed(6)}`);
}

/**
 * 在 Google Maps 開啟地點。
 * 有 placeId：https://www.google.com/maps/search/?api=1&query={name}&query_place_id={placeId}
 * 沒有：     https://www.google.com/maps/search/?api=1&query={lat},{lng}
 */
export function placeUrl(p: LatLng & { name: string; placeId?: string }): string {
  const base = 'https://www.google.com/maps/search/?api=1&query=';
  if (p.placeId) {
    return `${base}${encodeURIComponent(p.name)}&query_place_id=${encodeURIComponent(p.placeId)}`;
  }
  return `${base}${encodeCoordinates(p)}`;
}

/** 每站「Google 找附近」按鈕的關鍵字，依序顯示。 */
export const NEARBY_KEYWORDS = ['小吃', '伴手禮', '咖啡'] as const;

/**
 * 在 Google 地圖搜尋車站附近（熱門度與評分交給 Google 即時呈現，本站不存任何 Google 資料）。
 * https://www.google.com/maps/search/?api=1&query={站名}車站 {關鍵字}（整段 encodeURIComponent，空白編成 %20）
 */
export function nearbySearchUrl(stationName: string, keyword: string): string {
  const query = encodeURIComponent(`${stationName}車站 ${keyword}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/** 從 origin 導航到 dest：https://www.google.com/maps/dir/?api=1&origin={lat,lng}&destination={lat,lng}&travelmode={mode} */
export function directionsUrl(origin: LatLng, dest: LatLng, mode: GmapsTravelMode): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeCoordinates(origin)}&destination=${encodeCoordinates(dest)}&travelmode=${encodeURIComponent(mode)}`;
}
