import { expect, test, vi } from 'vitest';
import type { Poi, Station, Timetable } from '../src/shared/types';
import {
  ADDRESS_MATCH_MAX_M, FAMOUS_SOURCE, FOOD_MERGE_M, carryOverTrains, GROUP_FALLBACK_N, SNACK_SOURCE, addressKey, applyFamous, applyFoodOverrides, applyTemples, dedupeFoods, foodNameKey, normalizeOsmSnacks,
  buildGroupedNearby, classOfCarClass, markMajorStations, normalizeExtraMarkets, normalizeFares, normalizeLines, normalizeMarkets, dedupeSnacks, normalizeExtraSnacks, normalizeRestaurants, parseScheduleList,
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

// ---- D20 傳統小吃＋名店認證（框架 v2026-12-11a；實作者不准改以下測試）----
const poi = (id: string, kind: Poi['kind'], name: string, lat: number, lng: number, extra: Partial<Poi> = {}): Poi =>
  ({ id, kind, name, lat, lng, source: 't', ...extra });
// 緯度 0.001 度約 111 m
test('foodNameKey_括號空白結尾', () => {
  expect(foodNameKey('阿婆麵（總店）')).toBe('阿婆麵');
  expect(foodNameKey('阿婆 麵(民族店)')).toBe('阿婆麵');
  expect(foodNameKey('阿婆麵總店')).toBe('阿婆麵');
  expect(foodNameKey('阿婆小吃店')).toBe('阿婆');
  expect(foodNameKey('阿B小吃')).toBe('阿b');
  expect(foodNameKey('麵店')).toBe('麵店'); // 去掉後只剩 1 字就不去
  expect(foodNameKey('阿婆麵店')).toBe('阿婆麵');
});

test('normalizeOsmSnacks_格式與前綴', () => {
  const raw = { fetchedAt: '2026-12-10T00:00:00.000Z', items: [{ id: 'n12', name: '阿婆麵', lat: 23.1234567, lng: 120.1, extra: 1 }, { id: 'w3', name: '肉圓', lat: 23, lng: 120 }] };
  expect(normalizeOsmSnacks(raw)).toEqual([
    { id: 'osm:n12', kind: 'snack', name: '阿婆麵', lat: 23.123457, lng: 120.1, source: SNACK_SOURCE },
    { id: 'osm:w3', kind: 'snack', name: '肉圓', lat: 23, lng: 120, source: SNACK_SOURCE },
  ]);
  expect(() => normalizeOsmSnacks({ items: [{ id: 'x1', name: 'a', lat: 1, lng: 1 }] })).toThrow();
  expect(() => normalizeOsmSnacks({ items: [{ id: 'n1', name: '', lat: 1, lng: 1 }] })).toThrow();
  expect(() => normalizeOsmSnacks([])).toThrow();
});

test('applyFamous_配OSM_同名就近_新增', () => {
  const base = [
    poi('osm:n1', 'snack', '甲麵', 23, 120),
    poi('food:F', 'food', '乙飯（本店）', 23.001, 120), // 約 111 m
    poi('osm:n9', 'snack', '丙粿', 23.01, 120), // 約 1.1 km，太遠
  ];
  const famous = [
    { id: 'fam:甲:區', name: '甲麵店', lat: 23.0005, lng: 120, osm: 'n1', addr: '某市某路 1 號', awards: { '500碗': ['2024(1)'], 其他: [] }, station: '1', m: 5, loc: 'osm' },
    { id: 'fam:乙:區', name: '乙飯', lat: 23, lng: 120, awards: { 必比登: ['2025'], '500盤': ['2025(1)'] } },
    { id: 'fam:丙:區', name: '丙粿', lat: 23, lng: 120, addr: '某路 3 號', awards: { '500甜': ['2023(2)'] } },
  ];
  const out = applyFamous(base, famous);
  expect(out).toHaveLength(4);
  expect(out[0]).toEqual({ ...base[0], awards: ['500碗'], q: '甲麵店 某市某路 1 號' });
  expect(out[1]).toEqual({ ...base[1], awards: ['500盤', '必比登'] }); // 沒 addr 不設 q
  expect(out[2]).toBe(base[2]);
  expect(out[3]).toEqual({ id: 'fam:丙:區', kind: 'snack', name: '丙粿', lat: 23, lng: 120, source: FAMOUS_SOURCE, awards: ['500甜'], q: '丙粿 某路 3 號' });
  expect(base[0].awards).toBeUndefined(); // 不改輸入
  expect(() => applyFamous(base, [{ id: 'x', name: 'a', lat: 1, lng: 1, awards: { '500碗': [] } }])).toThrow();
  expect(() => applyFamous(base, [{ id: 'fam:a', name: 'a', lat: 1, lng: 1, awards: { 其他: [] } }])).toThrow();
});

test('applyFamous_多列套同一點聯集且q先到先得', () => {
  const base = [poi('osm:n1', 'snack', '甲', 23, 120)];
  const out = applyFamous(base, [
    { id: 'fam:1', name: '甲', lat: 23, lng: 120, osm: 'n1', addr: 'A', awards: { 必比登: [] } },
    { id: 'fam:2', name: '甲', lat: 23, lng: 120, osm: 'n1', addr: 'B', awards: { '500碗': [], 必比登: [] } },
  ]);
  expect(out).toEqual([{ ...base[0], awards: ['500碗', '必比登'], q: '甲 A' }]);
});

test('dedupeFoods_小吃併入觀光署', () => {
  const pois = [
    poi('food:F', 'food', '乙飯', 23, 120),
    poi('osm:n2', 'snack', '乙飯 本店', 23.001, 120, { awards: ['500碗'], q: '乙飯 某路' }), // 同鍵、約 111 m → 併入
    poi('osm:n3', 'snack', '乙飯', 23.002, 120), // 約 222 m → 保留
    poi('osm:n4', 'snack', '丁麵', 23, 120), // 不同名 → 保留
    poi('s1', 'spot', '乙飯', 23, 120), // 不是 snack → 不動
  ];
  const out = dedupeFoods(pois);
  expect(out.map((p) => p.id)).toEqual(['food:F', 'osm:n3', 'osm:n4', 's1']);
  expect(out[0]).toEqual({ ...pois[0], awards: ['500碗'], q: '乙飯 某路' });
  expect(pois[0].awards).toBeUndefined();
  expect(FOOD_MERGE_M).toBe(150);
});

test('applyFoodOverrides_排除與警告', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const pois = [poi('osm:n1', 'snack', 'a', 0, 0), poi('osm:n2', 'snack', 'b', 0, 0)];
  expect(applyFoodOverrides(pois, { exclude: ['osm:n2', 'osm:n404'] }).map((p) => p.id)).toEqual(['osm:n1']);
  expect(warn).toHaveBeenCalled();
  expect(String(warn.mock.calls[0])).toContain('osm:n404');
  warn.mockRestore();
  expect(() => applyFoodOverrides(pois, { exclude: [1] })).toThrow();
  expect(() => applyFoodOverrides(pois, null)).toThrow();
});

test('buildGroupedNearby_吃東西不補位', () => {
  expect(GROUP_FALLBACK_N).toEqual({ spot: 3, temple: 3, food: 0, market: 3 });
  const stations = [{ id: 'A', operator: 'TRA', name: 'A', lat: 23, lng: 120, lineIds: [] }] as Station[];
  const pois = [
    poi('osm:n1', 'snack', '遠的小吃', 23.1, 120), // 約 11 km
    poi('food:F', 'food', '遠的餐廳', 23.2, 120),
    poi('s1', 'spot', '遠的景點', 23.1, 120),
    poi('osm:n2', 'snack', '近的小吃', 23.001, 120),
  ];
  expect(buildGroupedNearby(stations, pois).A.map((e) => e.poiId)).toEqual(['osm:n2', 's1']);
  expect(buildGroupedNearby(stations, pois.slice(0, 3)).A).toEqual([{ poiId: 's1', m: 11119, outside: true }]);
});

test('addressKey_門牌比對', () => {
  expect(addressKey('苗栗縣通霄鎮中山路 127 號')).toBe('中山路127號');
  expect(addressKey('苗栗縣通霄鎮內島里中山路127號')).toBe('中山路127號');
  expect(addressKey('臺南市中西區開山路 151 巷 7 之 1 號')).toBe('開山路151巷7-1號');
  expect(addressKey('臺南市中西區開山路151巷7-1號')).toBe('開山路151巷7-1號');
  expect(addressKey('新竹市北區新竹市北區中正路212號')).toBe('中正路212號');
  expect(addressKey('臺北市中正區北平西路 1 號樓 G02-3 號')).toBe('北平西路1號');
  expect(addressKey('雲林縣斗六市大同路112號')).toBe('大同路112號');
  expect(addressKey('土地公廟旁')).toBeNull();
});

test('applyFamous_同名同門牌併入觀光署不看距離', () => {
  const base = [poi('food:W', 'food', '白沙屯外省牛肉麵', 24.56193, 120.708, { address: '苗栗縣通霄鎮內島里中山路127號' })];
  const out = applyFamous(base, [
    { id: 'fam:白沙屯外省牛肉麵:通霄鎮', name: '白沙屯外省牛肉麵', lat: 24.49, lng: 120.678686, addr: '苗栗縣通霄鎮中山路 127 號', awards: { '500碗': [] } },
  ]);
  expect(out).toEqual([{ ...base[0], awards: ['500碗'], q: '白沙屯外省牛肉麵 苗栗縣通霄鎮中山路 127 號' }]);
  // 同名但門牌不同、又離很遠 → 自成一點
  expect(applyFamous(base, [{ id: 'fam:x', name: '白沙屯外省牛肉麵', lat: 24.49, lng: 120.67, addr: '通霄鎮中正路 1 號', awards: { '500碗': [] } }])).toHaveLength(2);
});

// ---- 2026-12-10 sol 審查修正（C07、C09、C10、C11） ----
test('normalizeTimetable_UpdateTime壞值用建置時間_C11', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(normalizeTimetable({ UpdateTime: 'bad', TrainInfos: [] }, date, builtAt).updatedAt).toBe(builtAt);
  expect(String(warn.mock.calls[0])).toContain(date);
  warn.mockRestore();
});

test('carryOverTrains_前一日過午夜班次_C07', () => {
  const prev: Timetable = { date, updatedAt: builtAt, trains: [
    { no: '1', trainClass: 'tze', typeName: '自強', direction: 0, stops: [
      { stationId: 'A', arr: 1430, dep: 1432 }, { stationId: 'B', arr: 1438, dep: 1441 }, { stationId: 'C', arr: 1455, dep: 1456 }, { stationId: 'D', arr: 1470, dep: 1470 }] },
    { no: '2', trainClass: 'local', typeName: '區間', direction: 0, stops: [{ stationId: 'A', arr: 600, dep: 601 }, { stationId: 'B', arr: 610, dep: 611 }] },
    { no: '3', trainClass: 'local', typeName: '區間', direction: 0, stops: [{ stationId: 'A', arr: 1430, dep: 1431 }, { stationId: 'B', arr: 1445, dep: 1445 }] },
  ] };
  expect(carryOverTrains(prev)).toEqual([
    { no: '1', trainClass: 'tze', typeName: '自強', direction: 0, stops: [
      { stationId: 'B', arr: 0, dep: 1 }, { stationId: 'C', arr: 15, dep: 16 }, { stationId: 'D', arr: 30, dep: 30 }] },
  ]); // 3 號過午夜只剩 1 站，略過；2 號沒過午夜
});

test('applyFamous_門牌比對超過距離上限不併_C09', () => {
  const far = { ...poi('food:K', 'food', '甲麵', 22.6, 120.3), address: '高雄市某區中山路127號' };
  const out = applyFamous([far], [{ id: 'fam:甲:臺北', name: '甲麵', lat: 25.04, lng: 121.5, addr: '臺北市某區中山路 127 號', awards: { '500碗': [] } }]);
  expect(ADDRESS_MATCH_MAX_M).toBe(20_000);
  expect(out.map((p) => p.id)).toEqual(['food:K', 'fam:甲:臺北']);
  expect(out[0].awards).toBeUndefined();
  const near = { ...far, lat: 25.0, lng: 121.5 }; // 約 4.4 km：同縣市地址推估誤差，照樣併
  expect(applyFamous([near], [{ id: 'fam:甲:臺北', name: '甲麵', lat: 25.04, lng: 121.5, addr: '臺北市某區中山路 127 號', awards: { '500碗': [] } }])[0].awards).toEqual(['500碗']);
});

test('applyFoodOverrides_knownIds不算找不到_C10', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  applyFoodOverrides([poi('osm:n1', 'snack', 'a', 0, 0)], { exclude: ['fam:x'] }, ['fam:x']);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('applyTemples_觀光署重複的景點移到宮廟', () => {
  const spots = [poi('tour:1', 'spot', '慈鳳宮', 22, 120, { hours: '06:00-22:00' }), poi('tour:2', 'spot', '公園', 22, 120)];
  const item = { id: 'osm:n1', name: '屏東慈鳳宮（媽祖廟）', lat: 22.1, lng: 120.1, area: '屏東縣屏東市', deity: '媽祖', tag: '古蹟', tour: ['tour:1', 'tour:下架'] };
  const out = applyTemples(spots, { items: [item] });
  expect(out.map((p) => p.id)).toEqual(['tour:2', 'osm:n1']);
  expect(out[1]).toMatchObject({ kind: 'temple', lat: 22.1, hours: '06:00-22:00', deity: '媽祖', heritage: true, q: '屏東慈鳳宮 屏東縣屏東市' });
  expect(() => applyTemples(spots, { items: [item, item] })).toThrow();
  expect(() => applyTemples(spots, {})).toThrow();
});

test('parseScheduleList_放檔時間與連結', () => {
  const row = (time: string, href: string, date: string) => `<tr><td>1</td><td>${time}</td><td><a href="${href}">${date}.json</a></td></tr>`;
  const base = '/tra-ods-web/ods/download/dataResource/';
  const list = parseScheduleList('<table>' + row('2026-12-11 03:40:08', base + 'a', '20261212') + row('', base + 'b', '20261211')
    + row('2026-12-11 03:40:08', 'https://example.com/x', '20261213') + '</table>');
  expect([...list.keys()]).toEqual(['20261212', '20261211']);
  expect(list.get('20261212')).toEqual({ url: 'https://ods.railway.gov.tw' + base + 'a', postedAt: Date.parse('2026-12-10T19:40:08Z') });
  expect(list.get('20261211')?.postedAt).toBeNull();
});

test('normalizeExtraSnacks', () => {
  const row = { id: 'extra:a', name: '仁愛米糕', lat: 24.489099, lng: 120.681224, q: '仁愛米糕 苗栗縣通霄鎮光復路2號' };
  expect(normalizeExtraSnacks([row])).toEqual([{ ...row, kind: 'snack', source: '自行查證（門牌位置）' }]);
  expect(() => normalizeExtraSnacks([{ ...row, id: 'osm:n1' }])).toThrow();
});

test('dedupeSnacks_同名60公尺內只留一筆', () => {
  const s = (id: string, name: string, lat: number) => poi(id, 'snack', name, lat, 120);
  const list = [s('osm:n1', '同新麵館', 24), s('osm:n2', '同新麵館', 24.0003), s('osm:n3', '同新麵館', 24.01), s('osm:n4', '小吃部', 24), s('osm:n5', '小吃部', 24)];
  expect(dedupeSnacks(list, new Set()).map((p) => p.id)).toEqual(['osm:n2', 'osm:n3', 'osm:n4', 'osm:n5']);
  expect(dedupeSnacks(list, new Set(['osm:n1'])).map((p) => p.id)).toEqual(['osm:n1', 'osm:n3', 'osm:n4', 'osm:n5']);
});
