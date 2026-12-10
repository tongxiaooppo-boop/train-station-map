import type { Journey, Timetable } from './types';

/**
 * 找 fromId → toId 的直達車：該車停靠站中 fromId 出現在 toId 之前。
 * - 只收 dep(from) >= afterMin 的班次。
 * - depMin = from 站 dep；arrMin = to 站 arr；durationMin = arrMin - depMin。
 * - 依 depMin 升冪，同時刻依 trainNo 字串升冪。
 * - fromId === toId 回 []。不做轉乘。
 */
export function trainsBetween(tt: Timetable, fromId: string, toId: string, afterMin = 0): Journey[] {
  if (fromId === toId) return [];

  const journeys: Journey[] = [];
  for (const train of tt.trains) {
    const fromIndex = train.stops.findIndex((stop) => stop.stationId === fromId && stop.dep >= afterMin);
    if (fromIndex === -1) continue;
    const destination = train.stops.find((stop, index) => index > fromIndex && stop.stationId === toId);
    if (!destination) continue;

    const depMin = train.stops[fromIndex].dep;
    journeys.push({
      trainNo: train.no,
      trainClass: train.trainClass,
      typeName: train.typeName,
      depMin,
      arrMin: destination.arr,
      durationMin: destination.arr - depMin,
    });
  }
  return journeys.sort((a, b) => a.depMin - b.depMin
    || (a.trainNo < b.trainNo ? -1 : Number(a.trainNo > b.trainNo)));
}

/** 分鐘數轉 "HH:MM"；>= 1440 時減 1440 並加後綴 "+1"，例 1505 → "01:05+1"。 */
export function formatMinutes(min: number): string {
  const nextDay = min >= 1440;
  const time = nextDay ? min - 1440 : min;
  const hours = String(Math.floor(time / 60)).padStart(2, '0');
  const minutes = String(time % 60).padStart(2, '0');
  return `${hours}:${minutes}${nextDay ? '+1' : ''}`;
}

/** "HH:MM" 或 "HH:MM:SS" 轉分鐘數（秒捨去）。格式錯誤丟 Error。 */
export function parseHHMM(s: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(s);
  if (!match || match[0] !== s) throw new Error(`Invalid time: ${s}`);
  return Number(match[1]) * 60 + Number(match[2]);
}
