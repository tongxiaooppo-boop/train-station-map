import { expect, test, vi } from 'vitest';
import type { Poi, Station, Timetable } from '../src/shared/types';
import {
  buildGroupedNearby, classOfCarClass, markMajorStations, normalizeExtraMarkets, normalizeFares, normalizeLines, normalizeMarkets, normalizeRestaurants,
  normalizeSpots, normalizeStations, normalizeTimetable, typeNameOfCarClass, wktToPaths,
} from '../scripts/pipeline';

const builtAt = '2026-12-10T00:00:00.000Z';
const date = '2026-12-10';

test('normalizeStations_縣市與排除', () => {
  const rows = [
    { stationCode: '0900', stationName: '基隆', stationAddrTw: '基隆市中山區…', gps: '25.13 121.74' },
    { stationCode: '1000', stationName: '臺北', stationAddrTw: ' 台北市中正區…', gps: '25.04775 121.51711' },
    { stationCode: '1001', stationName: '臺北-環島', gps: '25.04775 121.51711' },
    { stationCode: '1998', stationName: '樹林調車場', stationAddrTw: '', gps: '25 121' },
  ];
  const lines = { StationOfLines: [
    { LineID: 'WL', Stations: [{ StationID: '0900', Sequence: 1 }, { StationID: '1000', Sequence: 2 }] },
    { LineID: 'EL', Stations: [{ StationID: '1001', Sequence: 1 }] },
  ] };
  const result = normalizeStations(rows, lines);
  expect(result.map((station) => station.id)).toEqual(['0900', '1000']);
  expect(result[0]).toMatchObject({ county: '基隆市', lineIds: ['WL'] });
  expect(result[1]).toMatchObject({ county: '臺北市', lat: 25.04775, lineIds: ['WL', 'EL'] });
});

test('normalizeLines_依站序和線形對照', () => {
  const lines = { Lines: [{ LineID: 'SL', LineName: { Zh_tw: '南迴線' } }] };
  const stops = { StationOfLines: [{ LineID: 'SL', Stations: [
    { StationID: '2000', Sequence: 3 }, { StationID: '1001', Sequence: 1 }, { StationID: '5999', Sequence: 2 },
  ] }] };
  const shapes = { Shapes: [{ LineID: 'SL', Geometry: 'MULTILINESTRING((120 22,121 23),(121 24,122 25))' }] };
  expect(normalizeLines(lines, stops, shapes, [])).toMatchObject([
    { id: 'SL', stationIds: ['1000', '2000'], paths: [[[24, 121], [25, 122]]] },
  ]);
});

test('wktToPaths_單段與多段', () => {
  expect(wktToPaths('LINESTRING(121.5 25, 121.6 25.1)')).toEqual([[[25, 121.5], [25.1, 121.6]]]);
  expect(wktToPaths('MULTILINESTRING((121.5 25,121.6 25.1),(120 23,120.1 23.1))')).toEqual([
    [[25, 121.5], [25.1, 121.6]], [[23, 120], [23.1, 120.1]],
  ]);
});

test('classOfCarClass_官方碼表', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect(['1107', '110K', '1110', '1131', '1150', '1140', '1281', '9999'].map(classOfCarClass))
      .toEqual(['tze', 'tze', 'chu', 'local', 'local', 'ordinary', null, 'local']);
    expect(warn).toHaveBeenCalledExactlyOnceWith('未知 CarClass 9999');
  } finally {
    warn.mockRestore();
  }
});

test('typeNameOfCarClass', () => {
  expect(['1107', '110G', '1132', '1101'].map(typeNameOfCarClass)).toEqual(['普悠瑪', '新自強', '區間快', '太魯閣']);
});

test('normalizeTimetable_跨午夜', () => {
  const result = normalizeTimetable({
    UpdateTime: '2026-12-09 10:00:00',
    TrainInfos: [{ Train: '123', CarClass: '1107', LineDir: '2', Note: '', TimeInfos: [
      { Station: '2000', Order: '2', ARRTime: '00:10:00', DEPTime: '00:12:00' },
      { Station: '1001', Order: '1', ARRTime: '23:50:00', DEPTime: '23:52:00' },
    ] }],
  }, date, builtAt);
  expect(result.updatedAt).toBe('2026-12-09T02:00:00.000Z');
  expect(result.trains[0]).toEqual({
    no: '123', trainClass: 'tze', typeName: '普悠瑪', direction: 1,
    stops: [{ stationId: '1000', arr: 1430, dep: 1432 }, { stationId: '2000', arr: 1450, dep: 1452 }],
  });
});

test('normalizeTimetable_略過不載客', () => {
  expect(normalizeTimetable({ TrainInfos: [{ Train: 'A', CarClass: '1281', LineDir: '1', TimeInfos: [] }] }, date, builtAt))
    .toEqual({ date, updatedAt: builtAt, trains: [] });
});

function price(trnclassCode: number, adultTktPrice: number, childTktPrice: number) {
  return { trnclassCode, adultTktPrice, childTktPrice };
}

test('normalizeFares_短里程與最低價', () => {
  const common = { startStaCode: '1000', endStaCode: '1100' };
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect(normalizeFares([
      { ...common, mileage: 836.9, details: [price(1, 900, 450)] },
      { ...common, mileage: 39, details: [
        price(1, 132, 66), price(2, 140, 70), price(4, 102, 51), price(5, 85, 43), price(7, 41, 21),
      ] },
    ])).toEqual({ '1000': { '1100': {
      tze: { adult: 132, child: 66 }, chu: { adult: 102, child: 51 },
      local: { adult: 85, child: 43 }, ordinary: { adult: 41, child: 21 },
    } } });
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    warn.mockRestore();
  }
});

test('normalizeFares_別名併站', () => {
  const common = { startStaCode: '1001', mileage: 39, details: [price(1, 132, 66)] };
  expect(normalizeFares([{ ...common, endStaCode: '1100' }, { ...common, endStaCode: '1000' }]))
    .toEqual({ '1000': { '1100': { tze: { adult: 132, child: 66 } } } });
});

test('normalizeSpots_前綴與去重', () => {
  const description = '𠮷'.repeat(250);
  const result = normalizeSpots({ Attractions: [
    { AttractionID: 'short', AttractionName: '宜蘭：甲', PositionLat: 25, PositionLon: 121.5, Description: '短' },
    { AttractionID: 'long', AttractionName: '甲', PositionLat: 25.00045, PositionLon: 121.5, Description: description },
  ] });
  expect(result).toMatchObject([{ id: 'tour:long', name: '甲', desc: '𠮷'.repeat(200) }]);
});

test('normalizeSpots_開放時間補表', () => {
  const result = normalizeSpots({ Attractions: [
    { AttractionID: 'A', AttractionName: '甲', PositionLat: 25, PositionLon: 121.5, ServiceTimeInfo: '' },
  ] }, { AttractionServiceTimes: [{ AttractionID: 'A', ServiceTimes: [
    { Name: '平日', ServiceDays: ['Monday', 'Tuesday'], StartTime: '09:00:00', EndTime: '17:00:00' },
    { Name: '假日', ServiceDays: ['Sunday'], StartTime: '10:00:00', EndTime: '15:00:00' },
  ] }] });
  expect(result[0].hours).toBe('平日 週一、週二 09:00–17:00；假日 週日 10:00–15:00');
});

test('normalizeRestaurants_排除', () => {
  const result = normalizeRestaurants({ Restaurants: [
    { RestaurantID: 'A', RestaurantName: 'XX大飯店', PositionLat: 25, PositionLon: 121.5 },
    { RestaurantID: 'B', RestaurantName: '餐廳乙', PositionLat: null, PositionLon: null },
    { RestaurantID: 'C', RestaurantName: '餐廳丙', PositionLat: 25, PositionLon: 121.5 },
  ] });
  expect(result).toMatchObject([{ id: 'food:C', name: '餐廳丙', kind: 'food' }]);
});

test('normalizeMarkets_略過none', () => {
  const common = { name: '市場', lat: 25, lng: 121.5 };
  expect(normalizeMarkets([
    { ...common, id: 'A', kind: 'market', method: 'none' },
    { ...common, id: 'B', kind: 'nightmarket', method: 'exact' },
  ])).toMatchObject([{ id: 'B', kind: 'nightmarket' }]);
});

test('normalizeExtraMarkets_只留網站欄位', () => {
  const row = { id: 'extra:way/1', kind: 'market', name: '甲市場', lat: 25.1234567, lng: 121.5, source: 'OpenStreetMap', station: '甲', query: '甲' };
  expect(normalizeExtraMarkets([row])).toEqual([{ id: 'extra:way/1', kind: 'market', name: '甲市場', lat: 25.123457, lng: 121.5, source: 'OpenStreetMap（自行查證）' }]);
  expect(normalizeExtraMarkets([{ ...row, id: 'extra:pin/1', source: '實地定位' }])[0].source).toBe('自行查證（地圖定位）');
  expect(() => normalizeExtraMarkets([{ ...row, id: 'way/1' }])).toThrow();
  expect(() => normalizeExtraMarkets([{ ...row, kind: 'spot' }])).toThrow();
});

test('buildGroupedNearby_各組補位', () => {
  const station: Station = { id: 'A', name: 'A', operator: 'TRA', lineIds: [], lat: 25, lng: 121.5 };
  const pois: Poi[] = [
    { id: 'M', kind: 'market', name: '市場', source: '測試', lat: 25.045, lng: 121.5 },
    { id: 'S', kind: 'spot', name: '景點', source: '測試', lat: 25.0045, lng: 121.5 },
  ];
  expect(buildGroupedNearby([station], pois)).toEqual({ A: [
    { poiId: 'S', m: 500 }, { poiId: 'M', m: 5004, outside: true },
  ] });
});

test('markMajorStations_自強停靠達門檻才算大站', () => {
  const st = (id: string): Station => ({ id, operator: 'TRA', name: id, lat: 0, lng: 0, lineIds: [] });
  const train = (trainClass: 'tze' | 'local', ids: string[]) => ({
    no: '1', trainClass, typeName: 't', direction: 0 as const, stops: ids.map((stationId) => ({ stationId, arr: 0, dep: 0 })),
  });
  const tt: Timetable = { date, updatedAt: builtAt, trains: [train('tze', ['A', 'B']), train('tze', ['A']), train('local', ['B', 'B', 'C'])] };
  const out = markMajorStations([st('A'), st('B'), st('C')], tt, 2);
  expect(out.map((x) => x.major ?? false)).toEqual([true, false, false]);
  expect(markMajorStations([st('A')], undefined, 2)[0].major).toBeUndefined();
  // 縣市政府所在站、山海交會站不看班次
  expect(markMajorStations([{ ...st('X'), name: '竹北' }, { ...st('Y'), name: '竹南' }], undefined)[0].major).toBe(true);
  expect(markMajorStations([{ ...st('Y'), name: '竹南' }], undefined)[0].major).toBe(true);
});
