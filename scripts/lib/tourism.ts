import { haversineMeters } from '../../src/shared/geo';
import type { LatLng, Poi } from '../../src/shared/types';
import { records, roundCoord } from './records';

const countyPrefix = /^(?:臺北|台北|新北|基隆|桃園|新竹|苗栗|臺中|台中|彰化|南投|雲林|嘉義|臺南|台南|高雄|屏東|宜蘭|花蓮|臺東|台東|澎湖|金門|連江)[縣市]?\s*[:：]\s*/;
const weekdays: Record<string, string> = {
  Monday: '週一', Tuesday: '週二', Wednesday: '週三', Thursday: '週四',
  Friday: '週五', Saturday: '週六', Sunday: '週日',
};

interface TourismRow {
  AttractionID?: string;
  AttractionName?: string;
  RestaurantID?: string;
  RestaurantName?: string;
  PositionLat?: number | null;
  PositionLon?: number | null;
  PostalAddress?: { City?: string; Town?: string; StreetAddress?: string };
  ServiceTimeInfo?: string;
  Description?: string | null;
  WebsiteURL?: string;
}

interface ServiceRow {
  AttractionID?: string;
  RestaurantID?: string;
  ServiceTimes: { Name?: string; ServiceDays?: string[]; StartTime?: string; EndTime?: string }[];
}

export function normalizeTourism(
  raw: unknown, rawServiceTime: unknown, category: 'Attraction' | 'Restaurant', exclude?: RegExp,
): Poi[] {
  const idKey = category === 'Attraction' ? 'AttractionID' : 'RestaurantID';
  const nameKey = category === 'Attraction' ? 'AttractionName' : 'RestaurantName';
  const serviceHours = new Map<string, string>();
  if (rawServiceTime != null) {
    for (const row of records<ServiceRow>(rawServiceTime, category + 'ServiceTimes')) {
      const id = row[idKey];
      if (!id) continue;
      const hours = row.ServiceTimes.map((entry) => {
        const days = entry.ServiceDays?.map((day) => weekdays[day] ?? day).join('、');
        const times = [entry.StartTime?.slice(0, 5), entry.EndTime?.slice(0, 5)].filter(Boolean).join('–');
        return [entry.Name, days, times].filter(Boolean).join(' ');
      }).filter(Boolean).join('；');
      serviceHours.set(id, [serviceHours.get(id), hours].filter(Boolean).join('；'));
    }
  }

  // 同名候選先依完整簡介長度排序，再用原始座標淘汰 100 m 內的次要資料。
  const candidates: { poi: Poi; point: LatLng; length: number }[] = [];
  const spot = category === 'Attraction';
  for (const row of records<TourismRow>(raw, category + 's')) {
    const id = row[idKey];
    const name = row[nameKey]?.trim().replace(countyPrefix, '');
    const { PositionLat: lat, PositionLon: lng, PostalAddress: addr } = row;
    if (!id || !name || exclude?.test(name) || typeof lat !== 'number' || typeof lng !== 'number'
      || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const description = Array.from(row.Description ?? '');
    const address = [addr?.City, addr?.Town, addr?.StreetAddress].filter(Boolean).join('');
    const hours = row.ServiceTimeInfo?.trim() || serviceHours.get(id);
    const sourceUrl = row.WebsiteURL?.trim();
    candidates.push({
      point: { lat, lng },
      length: description.length,
      poi: {
        id: (spot ? 'tour:' : 'food:') + id, kind: spot ? 'spot' : 'food', name,
        lat: roundCoord(lat), lng: roundCoord(lng), source: '交通部觀光署',
        ...(address && { address }), ...(hours && { hours }),
        ...(description.length > 0 && { desc: description.slice(0, 200).join('') }),
        ...(sourceUrl && { sourceUrl }),
      },
    });
  }

  const keptByName = new Map<string, LatLng[]>();
  const result: Poi[] = [];
  for (const { poi, point } of candidates.sort((a, b) => b.length - a.length)) {
    const kept = keptByName.get(poi.name) ?? [];
    if (kept.some((other) => haversineMeters(point, other) < 100)) continue;
    kept.push(point);
    keptByName.set(poi.name, kept);
    result.push(poi);
  }
  return result;
}
