// 站卡排序與站名分線測試（框架 v2026-12-10h，D19）。實作者只准改 src/web/rank.ts 讓這些測試通過，不准改本檔。
import { describe, expect, it } from 'vitest';
import { isNoiseSpot, kindsOf, rankStations, stationsByLine, stationsInCounty } from '../src/web/rank';
import type { NearbyIndex, Poi, RailLine, Station } from '../src/shared/types';

const P = (id: string, kind: Poi['kind'], name = id): Poi => ({ id, kind, name, lat: 0, lng: 0, source: 't' });
const S = (id: string, name: string, county: string): Station => ({ id, name, county, operator: 'TRA', lat: 0, lng: 0, lineIds: [] });

describe('isNoiseSpot', () => {
  it('非景點一律不是雜訊', () => {
    expect(isNoiseSpot(P('a', 'nightmarket', '站前夜市'), '臺南')).toBe(false);
    expect(isNoiseSpot(P('a', 'market', '車站市場'), '臺南')).toBe(false);
  });
  it('關鍵字與站名', () => {
    expect(isNoiseSpot(P('a', 'spot', '猴硐'), '猴硐')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '二水車站'), '二水')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '礁溪站前廣場'), '礁溪')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '瑞猴自行車道'), '瑞芳')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '中華機車出租行(斗六租車)'), '斗六')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '雙層巴士'), '新左營')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '新竹高鐵站'), '六家')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', ' 臺東站 '), '臺東')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '猴硐貓橋'), '猴硐')).toBe(false);
    expect(isNoiseSpot(P('a', 'spot', '內灣老街'), '內灣')).toBe(false);
  });
  it('R6 名稱規則與個別 id', () => {
    expect(isNoiseSpot(P('a', 'spot', '新竹國民運動中心'), '新竹')).toBe(true);
    expect(isNoiseSpot(P('a', 'spot', '花蓮轉運站'), '花蓮')).toBe(true);
    expect(isNoiseSpot(P('tour:Attraction_376440000A_000485', 'spot', '6Plaza廣場'), '六家')).toBe(true);
    // 使用者 2026-12-10 決定保留
    expect(isNoiseSpot(P('tour:Attraction_376480000A_000282', 'spot', '集集綠色隧道'), '集集')).toBe(false);
    expect(isNoiseSpot(P('tour:Attraction_382000000A_302759', 'spot', '猴硐貓公所'), '猴硐')).toBe(false);
    expect(isNoiseSpot(P('tour:Attraction_376450000A_000945', 'spot', '愛心公路'), '二水')).toBe(false);
  });
});

describe('kindsOf', () => {
  it('主題與篩選', () => {
    expect(kindsOf('market', 'spot')).toEqual(['market']);
    expect([...kindsOf('stroll', 'all')].sort()).toEqual(['nightmarket', 'spot', 'temple']);
    expect(kindsOf('stroll', 'spot')).toEqual(['spot', 'temple']);
    expect(kindsOf('stroll', 'nightmarket')).toEqual(['nightmarket']);
  });
});

describe('rankStations', () => {
  const stations = [
    S('A', '甲', '臺北市'), S('B', '乙', '新北市'), S('C', '丙', '基隆市'), S('D', '丁', '臺南市'), S('E', '戊', '新竹市'), S('F', '己', '桃園市'),
  ];
  const pois = new Map<string, Poi>([
    ['m1', P('m1', 'market')], ['m2', P('m2', 'market')], ['m3', P('m3', 'market')], ['m4', P('m4', 'market')],
    ['s1', P('s1', 'spot', '甲車站')], ['s2', P('s2', 'spot', '老街')], ['n1', P('n1', 'nightmarket')], ['f1', P('f1', 'food')],
  ]);
  const nearby: NearbyIndex = {
    A: [{ poiId: 's1', m: 5 }, { poiId: 'm1', m: 300 }, { poiId: 'f1', m: 400 }, { poiId: 'm2', m: 900 }],
    B: [{ poiId: 'm3', m: 300 }],
    C: [{ poiId: 'gone', m: 10 }, { poiId: 'm4', m: 2500, outside: true }],
    D: [{ poiId: 'm1', m: 50 }],
    E: [{ poiId: 'm2', m: 120 }, { poiId: 's2', m: 200 }, { poiId: 'n1', m: 600 }],
  };
  it('菜市場_北部排序與同距離比筆數', () => {
    const r = rankStations(stations, nearby, pois, 'north', ['market']);
    expect(r.map((x) => x.stationId)).toEqual(['E', 'A', 'B']);
    expect(r[1].items.map((x) => [x.poi.id, x.m])).toEqual([['m1', 300], ['m2', 900]]);
    expect(r[1].stationName).toBe('甲');
  });
  it('出站就逛_排除雜訊景點', () => {
    const r = rankStations(stations, nearby, pois, 'north', ['spot', 'nightmarket']);
    expect(r.map((x) => x.stationId)).toEqual(['E']);
    expect(r[0].items.map((x) => x.poi.id)).toEqual(['s2', 'n1']);
  });
  it('同距離同筆數比站號', () => {
    const r = rankStations([S('Z', '辛', '臺北市'), S('Y', '庚', '臺北市')], { Z: [{ poiId: 'm1', m: 100 }], Y: [{ poiId: 'm2', m: 100 }] }, pois, 'north', ['market']);
    expect(r.map((x) => x.stationId)).toEqual(['Y', 'Z']);
  });
  it('分區外與沒資料的站不列', () => {
    expect(rankStations(stations, nearby, pois, 'south', ['market']).map((x) => x.stationId)).toEqual(['D']);
    expect(rankStations(stations, nearby, pois, 'east', ['market'])).toEqual([]);
  });
});

describe('stationsByLine', () => {
  const stations = [S('1', '基隆', '基隆市'), S('2', '八堵', '基隆市'), S('3', '臺北', '臺北市'), S('4', '瑞芳', '新北市'), S('5', '臺南', '臺南市')];
  const L = (id: string, name: string, ids: string[]): RailLine => ({ id, name, operator: 'TRA', color: '#000', stationIds: ids, paths: [] });
  it('依線序、跨線站只列第一次、空線不列', () => {
    const lines = [L('WL', '西部幹線', ['1', '2', '3', 'x', '5']), L('EL', '東部幹線', ['2', '4']), L('SH', '沙崙線', ['5'])];
    expect(stationsByLine(stations, lines, 'north')).toEqual([
      { lineId: 'WL', lineName: '西部幹線', stationIds: ['1', '2', '3'] },
      { lineId: 'EL', lineName: '東部幹線', stationIds: ['4'] },
    ]);
    expect(stationsByLine(stations, lines, 'south')).toEqual([{ lineId: 'WL', lineName: '西部幹線', stationIds: ['5'] }]);
  });
  it('主線在前_站多的線先列', () => {
    const lines = [L('SH', '沙崙線', ['5']), L('EL', '東部幹線', ['2', '4']), L('WL', '西部幹線', ['1', '2', '3', '5'])];
    expect(stationsByLine(stations, lines, 'south')).toEqual([{ lineId: 'WL', lineName: '西部幹線', stationIds: ['5'] }]);
    expect(stationsByLine(stations, lines, 'north').map((g) => g.lineId)).toEqual(['WL', 'EL']);
  });
});

describe('stationsInCounty', () => {
  const stations = [S('1', '基隆', '基隆市'), S('2', '八堵', '基隆市'), S('3', '臺北', '臺北市'), S('4', '暖暖', '基隆市'), S('9', '三坑', '基隆市')];
  const L = (id: string, name: string, ids: string[]): RailLine => ({ id, name, operator: 'TRA', color: '#000', stationIds: ids, paths: [] });
  it('主線在前_里程順序_跨線只列一次_不在線上的排最後', () => {
    const lines = [L('PX', '平溪線', ['2', '4']), L('WL', '西部幹線', ['1', '2', '3'])];
    expect(stationsInCounty(stations, lines, '基隆市')).toEqual(['1', '2', '4', '9']);
  });
  it('台視同臺_沒有站回空陣列', () => {
    expect(stationsInCounty(stations, [], '台北市')).toEqual(['3']);
    expect(stationsInCounty(stations, [], '花蓮縣')).toEqual([]);
  });
});
