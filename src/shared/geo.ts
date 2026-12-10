import type { LatLng } from './types';

/** 地球半徑（公尺），測試預期值以此計算。 */
export const EARTH_RADIUS_M = 6_371_000;
/** 直線距離換算實際路程的繞行係數。 */
export const DETOUR_FACTOR = 1.3;
/** 每分鐘公尺數：步行 4.5 km/h、騎車 15 km/h。 */
export const SPEED_M_PER_MIN = { walk: 75, bike: 250 } as const;
/** 預設周邊半徑（公尺）：約步行 30 分鐘、騎車 10 分鐘。 */
export const DEFAULT_RADIUS_M = 2000;

export type TravelMode = keyof typeof SPEED_M_PER_MIN;

/** 兩點大圓距離（haversine，公尺，不取整）。 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const radians = Math.PI / 180;
  const halfLat = (b.lat - a.lat) * radians / 2;
  const halfLng = (b.lng - a.lng) * radians / 2;
  const chord = Math.sin(halfLat) ** 2
    + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(halfLng) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(chord)));
}

/** 估計分鐘數：ceil(直線公尺 × DETOUR_FACTOR ÷ 速度)。0 公尺回 0。 */
export function estimateMinutes(straightM: number, mode: TravelMode): number {
  return Math.ceil(straightM * DETOUR_FACTOR / SPEED_M_PER_MIN[mode]);
}
