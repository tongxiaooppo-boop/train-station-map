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
 * 有 q（D20 名店「店名 地址」）：https://www.google.com/maps/search/?api=1&query={q}（座標是推估的，用店名＋地址讓 Google 找到店）
 * 都沒有：   https://www.google.com/maps/search/?api=1&query={lat},{lng}
 */
export function placeUrl(p: LatLng & { name: string; placeId?: string; q?: string }): string {
  const base = 'https://www.google.com/maps/search/?api=1&query=';
  if (p.placeId) {
    return `${base}${encodeURIComponent(p.name)}&query_place_id=${encodeURIComponent(p.placeId)}`;
  }
  if (p.q) return `${base}${encodeURIComponent(p.q)}`;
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

/**
 * 從 origin 導航到 dest：https://www.google.com/maps/dir/?api=1&origin={lat,lng}&destination={lat,lng}&travelmode={mode}
 * dest 有 q（D20 名店）時 destination 改用 q 文字。
 * origin 為 null＝使用者目前位置：省略 origin，由 Google 地圖自己定位（C08：使用者座標不放進網址，說明頁承諾位置不傳出去）。
 */
export function directionsUrl(origin: LatLng | null, dest: LatLng & { q?: string }, mode: GmapsTravelMode): string {
  const destination = dest.q ? encodeURIComponent(dest.q) : encodeCoordinates(dest);
  const from = origin ? `&origin=${encodeCoordinates(origin)}` : '';
  return `https://www.google.com/maps/dir/?api=1${from}&destination=${destination}&travelmode=${encodeURIComponent(mode)}`;
}

/** 以使用者目前位置搜尋附近（D20：我附近吃東西 0 家時用）：https://www.google.com/maps/search/?api=1&query={關鍵字} */
export function nearMeSearchUrl(keyword: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(keyword)}`;
}
