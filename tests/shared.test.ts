// 框架測試（v2026-12-10b）。實作者只准改 src/shared/*.ts 讓這些測試通過，不准改本檔。
import { describe, expect, it } from 'vitest';
import { estimateMinutes, haversineMeters } from '../src/shared/geo';
import { directionsUrl, nearMeSearchUrl, nearbySearchUrl, placeUrl } from '../src/shared/gmaps';
import { buildNearbyIndex, nearbyFor, nearestStations } from '../src/shared/nearby';
import { fareForClass, lookupFare } from '../src/shared/fare';
import { formatMinutes, parseHHMM, trainsBetween } from '../src/shared/timetable';
import { normalizeStationName, searchStations } from '../src/shared/search';
import { regionBounds, regionOfStation } from '../src/shared/regions';
import type { FareTable, Poi, Station, Timetable } from '../src/shared/types';

const st = (id: string, lat: number, lng: number, extra: Partial<Station> = {}): Station => ({
  id, operator: 'TRA', name: `站${id}`, lat, lng, lineIds: [], ...extra,
});
const poi = (id: string, lat: number, lng: number, kind: Poi['kind'] = 'spot'): Poi => ({
  id, kind, name: id, lat, lng, source: 'test',
});

describe('geo', () => {
  it('haversine_1度緯度', () => {
    expect(haversineMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111194.93, 1);
  });
  it('haversine_臺北車站到101', () => {
    expect(haversineMeters({ lat: 25.0478, lng: 121.517 }, { lat: 25.034, lng: 121.5645 })).toBeCloseTo(5025.32, 1);
  });
  it('haversine_同點為0', () => {
    expect(haversineMeters({ lat: 23.5, lng: 121 }, { lat: 23.5, lng: 121 })).toBe(0);
  });
  it('estimateMinutes_2公里', () => {
    expect(estimateMinutes(2000, 'walk')).toBe(35);
    expect(estimateMinutes(2000, 'bike')).toBe(11);
  });
  it('estimateMinutes_1公里與0', () => {
    expect(estimateMinutes(1000, 'walk')).toBe(18);
    expect(estimateMinutes(1000, 'bike')).toBe(6);
    expect(estimateMinutes(0, 'walk')).toBe(0);
  });
});

describe('gmaps', () => {
  it('placeUrl_無placeId用座標', () => {
    expect(placeUrl({ name: '龍山寺', lat: 25.0372, lng: 121.4999 })).toBe(
      'https://www.google.com/maps/search/?api=1&query=25.037200%2C121.499900',
    );
  });
  it('placeUrl_有placeId', () => {
    expect(placeUrl({ name: '龍山寺', lat: 25.0372, lng: 121.4999, placeId: 'ChIJabc' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=%E9%BE%8D%E5%B1%B1%E5%AF%BA&query_place_id=ChIJabc',
    );
  });
  it('nearbySearchUrl_車站加關鍵字', () => {
    expect(nearbySearchUrl('臺南', '小吃')).toBe(
      'https://www.google.com/maps/search/?api=1&query=%E8%87%BA%E5%8D%97%E8%BB%8A%E7%AB%99%20%E5%B0%8F%E5%90%83',
    );
  });
  it('directionsUrl_步行', () => {
    expect(directionsUrl({ lat: 25.0478, lng: 121.517 }, { lat: 25.0372, lng: 121.4999 }, 'walking')).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=25.047800%2C121.517000&destination=25.037200%2C121.499900&travelmode=walking',
    );
  });
  it('directionsUrl_目前位置不帶origin', () => {
    expect(directionsUrl(null, { lat: 25.0372, lng: 121.4999 }, 'walking')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=25.037200%2C121.499900&travelmode=walking',
    );
  });
  it('placeUrl_名店用q', () => {
    expect(placeUrl({ name: '阿婆麵', lat: 25, lng: 121, q: '阿婆麵 臺南市中西區民族路 1 號' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('阿婆麵 臺南市中西區民族路 1 號'),
    );
  });
  it('directionsUrl_名店目的地用q', () => {
    expect(directionsUrl({ lat: 25, lng: 121 }, { lat: 25.1, lng: 121.1, q: '阿婆麵 臺南市' }, 'walking')).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=25.000000%2C121.000000&destination=' + encodeURIComponent('阿婆麵 臺南市') + '&travelmode=walking',
    );
  });
  it('nearMeSearchUrl_只帶關鍵字', () => {
    expect(nearMeSearchUrl('小吃')).toBe('https://www.google.com/maps/search/?api=1&query=%E5%B0%8F%E5%90%83');
  });
});

describe('nearby', () => {
  const S = [st('A', 25, 121), st('B', 24, 120)];
  it('nearby_半徑內排序與取整', () => {
    const idx = buildNearbyIndex(S, [poi('p2', 25.01, 121), poi('p1', 25.001, 121), poi('far', 25.1, 121)], {
      radiusM: 2000, fallbackN: 3,
    });
    expect(idx.A).toEqual([{ poiId: 'p1', m: 111 }, { poiId: 'p2', m: 1112 }]);
  });
  it('nearby_半徑邊界含等於', () => {
    const idx = buildNearbyIndex([st('A', 25, 121)], [poi('p', 25.01, 121)], { radiusM: 1111.9492664457612, fallbackN: 0 });
    expect(idx.A).toEqual([{ poiId: 'p', m: 1112 }]);
  });
  it('nearby_同距離依id排序', () => {
    const idx = buildNearbyIndex([st('A', 25, 121)], [poi('z', 25.001, 121), poi('a', 25.001, 121)], { radiusM: 2000, fallbackN: 3 });
    expect(idx.A.map((e) => e.poiId)).toEqual(['a', 'z']);
  });
  it('nearby_半徑內沒有則補最近N個', () => {
    const idx = buildNearbyIndex(S, [poi('p2', 25.01, 121), poi('p1', 25.001, 121), poi('far', 25.1, 121)], {
      radiusM: 2000, fallbackN: 2,
    });
    expect(idx.B.map((e) => e.poiId)).toEqual(['p1', 'p2']);
    expect(idx.B.every((e) => e.outside === true)).toBe(true);
  });
  it('nearby_無地點也有key', () => {
    expect(buildNearbyIndex(S, [], { radiusM: 2000, fallbackN: 3 })).toEqual({ A: [], B: [] });
  });
});

describe('fare', () => {
  const T: FareTable = {
    '1000': { tze: { adult: 183, child: 92 }, chu: { adult: 141, child: 71 }, local: { adult: 118, child: 59 } },
    '1001': { local: { adult: 15, child: 8 }, ordinary: { adult: 11, child: 6 } },
  };
  it('lookupFare_查得到', () => expect(lookupFare(T, '0900', '1000')?.chu).toEqual({ adult: 141, child: 71 }));
  it('lookupFare_同站或查無', () => {
    expect(lookupFare(T, '1000', '1000')).toBeNull();
    expect(lookupFare(T, '0900', '9999')).toBeNull();
  });
  it('fareForClass_沒有該級', () => {
    expect(fareForClass(T, '0900', '1001', 'ordinary')).toEqual({ adult: 11, child: 6 });
    expect(fareForClass(T, '0900', '1001', 'tze')).toBeNull();
  });
});

describe('timetable', () => {
  const TT: Timetable = {
    date: '2026-12-10', updatedAt: '2026-12-10T00:00:00Z',
    trains: [
      { no: '200', trainClass: 'tze', typeName: '普悠瑪', direction: 0, stops: [
        { stationId: 'X', arr: 480, dep: 480 }, { stationId: 'Y', arr: 540, dep: 542 }, { stationId: 'Z', arr: 600, dep: 600 }] },
      { no: '100', trainClass: 'local', typeName: '區間', direction: 0, stops: [
        { stationId: 'X', arr: 480, dep: 480 }, { stationId: 'Z', arr: 630, dep: 630 }] },
      { no: '300', trainClass: 'chu', typeName: '莒光', direction: 1, stops: [
        { stationId: 'Z', arr: 500, dep: 500 }, { stationId: 'X', arr: 620, dep: 620 }] },
      { no: '400', trainClass: 'tze', typeName: '自強', direction: 0, stops: [
        { stationId: 'X', arr: 1430, dep: 1430 }, { stationId: 'Z', arr: 1505, dep: 1505 }] },
    ],
  };
  it('trainsBetween_方向與排序', () => {
    expect(trainsBetween(TT, 'X', 'Z')).toEqual([
      { trainNo: '100', trainClass: 'local', typeName: '區間', depMin: 480, arrMin: 630, durationMin: 150 },
      { trainNo: '200', trainClass: 'tze', typeName: '普悠瑪', depMin: 480, arrMin: 600, durationMin: 120 },
      { trainNo: '400', trainClass: 'tze', typeName: '自強', depMin: 1430, arrMin: 1505, durationMin: 75 },
    ]);
  });
  it('trainsBetween_中途站用dep與arr', () => {
    expect(trainsBetween(TT, 'Y', 'Z')).toEqual([
      { trainNo: '200', trainClass: 'tze', typeName: '普悠瑪', depMin: 542, arrMin: 600, durationMin: 58 },
    ]);
  });
  it('trainsBetween_afterMin與同站', () => {
    expect(trainsBetween(TT, 'X', 'Z', 481).map((j) => j.trainNo)).toEqual(['400']);
    expect(trainsBetween(TT, 'X', 'X')).toEqual([]);
  });
  it('formatMinutes_含跨午夜', () => {
    expect(formatMinutes(0)).toBe('00:00');
    expect(formatMinutes(545)).toBe('09:05');
    expect(formatMinutes(1505)).toBe('01:05+1');
  });
  it('parseHHMM', () => {
    expect(parseHHMM('09:05')).toBe(545);
    expect(parseHHMM('23:59:59')).toBe(1439);
    expect(() => parseHHMM('9點')).toThrow();
  });
});

describe('search', () => {
  const S = [
    st('1000', 25, 121, { name: '臺北', nameEn: 'Taipei' }),
    st('1001', 25, 121, { name: '北新竹', nameEn: 'North Hsinchu' }),
    st('1002', 25, 121, { name: '臺北港', nameEn: 'Taipei Port' }),
  ];
  it('normalizeStationName', () => {
    expect(normalizeStationName(' 台北站 ')).toBe('臺北');
    expect(normalizeStationName('TaiPei')).toBe('taipei');
  });
  it('searchStations_排序', () => {
    expect(searchStations(S, '台北').map((s) => s.id)).toEqual(['1000', '1002']);
    expect(searchStations(S, '北').map((s) => s.id)).toEqual(['1001', '1000', '1002']);
    expect(searchStations(S, 'taipei p').map((s) => s.id)).toEqual(['1002']);
  });
});

describe('regions', () => {
  it('regionOfStation', () => {
    expect(regionOfStation({ county: '宜蘭縣' })).toBe('east');
    expect(regionOfStation({ county: '台中市' })).toBe('central');
    expect(regionOfStation({ county: undefined })).toBeNull();
    expect(regionOfStation({ county: '澎湖縣' })).toBeNull();
  });
  it('regionBounds', () => {
    const S = [st('a', 25.1, 121.7, { county: '基隆市' }), st('b', 24.8, 121.0, { county: '新竹市' }), st('c', 22.7, 121.1, { county: '臺東縣' })];
    const b = regionBounds(S, 'north', 0.02)!;
    expect(b[0][0]).toBeCloseTo(24.78); expect(b[0][1]).toBeCloseTo(120.98);
    expect(b[1][0]).toBeCloseTo(25.12); expect(b[1][1]).toBeCloseTo(121.72);
    expect(regionBounds(S, 'south')).toBeNull();
  });
});

describe('我附近（D17）', () => {
  it('nearbyFor_同buildNearbyIndex規則', () => {
    const ps = [poi('b', 25.01, 121.5), poi('a', 25.001, 121.5), poi('far', 26, 121.5)];
    expect(nearbyFor({ lat: 25, lng: 121.5 }, ps, { radiusM: 2000, fallbackN: 2 }).map((e) => e.poiId)).toEqual(['a', 'b']);
    expect(nearbyFor({ lat: 24, lng: 121.5 }, ps, { radiusM: 2000, fallbackN: 2 }).map((e) => [e.poiId, e.outside])).toEqual([['a', true], ['b', true]]);
  });
  it('nearestStations_近到遠取n', () => {
    const ss = [st('3', 25.02, 121.5), st('1', 25.001, 121.5), st('2', 25.01, 121.5)];
    const got = nearestStations(ss, { lat: 25, lng: 121.5 }, 2);
    expect(got.map((x) => x.station.id)).toEqual(['1', '2']);
    expect(got[0].m).toBe(111);
  });
});
