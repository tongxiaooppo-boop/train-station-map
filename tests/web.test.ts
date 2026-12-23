import { existsSync, readFileSync, readdirSync } from 'node:fs';
// 畫面純函式測試（框架 v2026-12-11a，D20 段在最後）。實作者只准改 src/web/view.ts 讓這些測試通過，不准改本檔。
import { describe, expect, it } from 'vitest';
import { taipeiNow, FOOD_PAGE_SIZE, NEAR_ACTIONS, countByGroup, foodTag, templeTag, poiInGroup, countdownText, dayLabel, timetableUpdatedText, entriesOf, formatDistance, groupOfKind, hashToView, nearListTitle, parentView, viewToHash } from '../src/web/view';
import { GUIDES } from '../src/web/trip-guide';
import { CACHE_PREFIX } from '../src/web/offline';
import { dayInfo } from '../src/web/calendar';
import { CAL } from '../src/web/cal-days';
import { TRIPS, seasonGroups, tripsOfStation } from '../src/web/trips';
import { DEALS, activeDeals } from '../src/web/deals';
import { LUCKY } from '../src/web/lucky';
import { SHUTTLES, namesText, stationShuttles, telHref, visibleShuttles, wayText } from '../src/web/shuttle';
import { TOUR_PACKS, TOUR_TEL } from '../src/web/tour-packs';
import { REGIONS } from '../src/shared/regions';
import type { NearbyEntry, Poi } from '../src/shared/types';

const P = (id: string, kind: Poi['kind']): Poi => ({ id, kind, name: id, lat: 0, lng: 0, source: 't' });
const pois = new Map<string, Poi>([
  ['s1', P('s1', 'spot')], ['f1', P('f1', 'food')], ['m1', P('m1', 'market')], ['n1', P('n1', 'nightmarket')], ['m2', P('m2', 'market')],
]);
const E: NearbyEntry[] = [
  { poiId: 'm1', m: 300 }, { poiId: 's1', m: 500 }, { poiId: 'n1', m: 900 }, { poiId: 'gone', m: 950 },
  { poiId: 'f1', m: 1200 }, { poiId: 'm2', m: 3100, outside: true },
];

describe('hash', () => {
  it('viewToHash_各種', () => {
    expect(viewToHash({ kind: 'overview' })).toBe('#/');
    expect(viewToHash({ kind: 'region', region: 'east' })).toBe('#/r/east');
    expect(viewToHash({ kind: 'station', stationId: '1000' })).toBe('#/s/1000');
    expect(viewToHash({ kind: 'list', stationId: '1000', group: 'spot', sub: 'all' })).toBe('#/s/1000/spot');
    expect(viewToHash({ kind: 'list', stationId: '1000', group: 'market', sub: 'all' })).toBe('#/s/1000/market');
    expect(viewToHash({ kind: 'list', stationId: '1000', group: 'market', sub: 'nightmarket' })).toBe('#/s/1000/market/nightmarket');
    expect(viewToHash({ kind: 'train', stationId: '1000' })).toBe('#/s/1000/train');
    expect(viewToHash({ kind: 'train', stationId: '1000', toId: '4220' })).toBe('#/s/1000/train/4220');
  });
  it('hashToView_來回一致', () => {
    for (const h of ['#/', '#/r/north', '#/s/1000', '#/s/1000/food', '#/s/1000/market/market', '#/s/1000/train/4220']) {
      expect(viewToHash(hashToView(h))).toBe(h);
    }
  });
  it('hashToView_容錯', () => {
    expect(hashToView('')).toEqual({ kind: 'overview' });
    expect(hashToView('#/r/moon')).toEqual({ kind: 'overview' });
    expect(hashToView('#/s/1000/bar')).toEqual({ kind: 'overview' });
    expect(hashToView('#/s/1000/market/xx')).toEqual({ kind: 'overview' });
    expect(hashToView('#/s/1000/market')).toEqual({ kind: 'list', stationId: '1000', group: 'market', sub: 'all' });
    expect(hashToView('#/s/1000/spot/extra')).toEqual({ kind: 'list', stationId: '1000', group: 'spot', sub: 'all' });
  });
  it('parentView', () => {
    const regionOf = (id: string) => (id === '1000' ? 'north' as const : null);
    expect(parentView({ kind: 'list', stationId: '1000', group: 'food', sub: 'all' }, regionOf)).toEqual({ kind: 'station', stationId: '1000' });
    expect(parentView({ kind: 'train', stationId: '1000' }, regionOf)).toEqual({ kind: 'trainStart' });
    expect(parentView({ kind: 'station', stationId: '1000' }, regionOf)).toEqual({ kind: 'pick', region: 'north' });
    expect(parentView({ kind: 'station', stationId: '9999' }, regionOf)).toEqual({ kind: 'overview' });
    expect(parentView({ kind: 'region', region: 'east' }, regionOf)).toEqual({ kind: 'pick', region: 'east' });
  });
});

describe('format', () => {
  it('formatDistance', () => {
    expect(formatDistance(0)).toBe('0 公尺');
    expect(formatDistance(849.6)).toBe('850 公尺');
    expect(formatDistance(999)).toBe('999 公尺');
    expect(formatDistance(1000)).toBe('1.0 公里');
    expect(formatDistance(1349)).toBe('1.3 公里');
    expect(formatDistance(1350)).toBe('1.4 公里');
  });
  it('groupOfKind', () => {
    expect(groupOfKind('spot')).toBe('spot');
    expect(groupOfKind('food')).toBe('food');
    expect(groupOfKind('nightmarket')).toBe('market');
  });
});

describe('entries', () => {
  it('entriesOf_分組與次篩選', () => {
    expect(entriesOf(E, pois, 'market').map((x) => x.poi.id)).toEqual(['m1', 'n1', 'm2']);
    expect(entriesOf(E, pois, 'market', 'nightmarket').map((x) => x.poi.id)).toEqual(['n1']);
    expect(entriesOf(E, pois, 'market', 'market').map((x) => x.poi.id)).toEqual(['m1', 'm2']);
    expect(entriesOf(E, pois, 'spot', 'nightmarket').map((x) => x.poi.id)).toEqual(['s1']);
  });
  it('countByGroup_不算outside', () => {
    expect(countByGroup(E, pois)).toEqual({ spot: 1, temple: 0, food: 1, market: 2 });
  });
});

describe('near（D17）', () => {
  it('near_hash', () => {
    expect(viewToHash({ kind: 'near' })).toBe('#/near');
    expect(viewToHash({ kind: 'nearList', group: 'spot', sub: 'all' })).toBe('#/near/spot');
    expect(viewToHash({ kind: 'nearList', group: 'market', sub: 'all' })).toBe('#/near/market');
    expect(viewToHash({ kind: 'nearList', group: 'market', sub: 'market' })).toBe('#/near/market/market');
    for (const h of ['#/near', '#/near/food', '#/near/market/nightmarket']) expect(viewToHash(hashToView(h))).toBe(h);
  });
  it('near_hash容錯', () => {
    expect(hashToView('#/near/xx')).toEqual({ kind: 'overview' });
    expect(hashToView('#/near/market/xx')).toEqual({ kind: 'overview' });
    expect(hashToView('#/near/spot/extra')).toEqual({ kind: 'nearList', group: 'spot', sub: 'all' });
  });
  it('near_parentView', () => {
    const regionOf = () => null;
    expect(parentView({ kind: 'nearList', group: 'food', sub: 'all' }, regionOf)).toEqual({ kind: 'near' });
    expect(parentView({ kind: 'near' }, regionOf)).toEqual({ kind: 'overview' });
  });
  it('near_標題', () => {
    expect(NEAR_ACTIONS.map((a) => a.label)).toEqual(['吃東西']);
    expect(nearListTitle('market', 'market')).toBe('附近的菜市場');
    expect(nearListTitle('market', 'nightmarket')).toBe('附近的夜市');
    expect(nearListTitle('spot', 'all')).toBe('附近的景點');
    expect(nearListTitle('food', 'all')).toBe('吃東西');
    expect(nearListTitle('market', 'all')).toBe('附近的市場');
  });
});

describe('下載到手機', () => {
  it('存進去的快取名稱和sw.js相同', () => {
    const sw = readFileSync('public/sw.js', 'utf8');
    const [prefix, version] = [sw.match(/PREFIX = '(.+?)'/)![1], sw.match(/PREFIX \+ '(.+?)'/)![1]];
    expect(CACHE_PREFIX).toBe(prefix + version);
  });
});

describe('D21 一日遊', () => {
  it('hash_來回一致', () => {
    for (const h of ['#/trips', '#/trips/east', '#/trips/season', '#/calendar', '#/trip/4080A', '#/train/1000', '#/train/-/4080', '#/train/1000/4080']) expect(viewToHash(hashToView(h))).toBe(h);
    expect(hashToView('#/trip')).toEqual({ kind: 'trips' });
    expect(hashToView('#/train/-/4080')).toEqual({ kind: 'trainStart', to: '4080' });
    expect(hashToView('#/trips/moon')).toEqual({ kind: 'trips' });
  });
  it('花季分頁_從當月往後排_每條有花名和月份', () => {
    const all = seasonGroups(12);
    expect(all.flatMap((g) => g.trips).length).toBe(TRIPS.filter((t) => t.season).length);
    for (const g of all) expect(g.months).toMatch(/^\d+(–\d+)?(、\d+(–\d+)?)*月$/);
    const first = (m: number) => seasonGroups(m).map((g) => Number(g.months.match(/\d+/)![0]));
    expect(first(12)[0]).toBe(12);
    const order = (m: number) => seasonGroups(m).map((g) => g.months);
    expect(order(2).slice(-1)).toEqual(['12–1月']); // 2 月看時，已經謝的排最後
    expect(order(2).indexOf('1–2月')).toBeLessThan(order(2).indexOf('12–1月'));
    expect(order(1).slice(0, 4).sort()).toEqual(['12–1月', '12–2月', '12–3月', '1–2月']); // 1 月正在開的全部排前面
    // 一年開兩次的（5、11月）：兩個月都算正在開，中間的月份不算
    expect(order(11)[0]).toBe('5、11月');
    expect(order(5).indexOf('5、11月')).toBeLessThan(order(5).indexOf('12–1月'));
    expect(order(7)[0]).toBe('5–7月');
    expect(parentView({ kind: 'trip', tripId: '4080A' }, () => null)).toEqual({ kind: 'trips' });
    expect(parentView({ kind: 'trip', tripId: '4080A' }, (id) => (id === '4080' ? 'south' : null))).toEqual({ kind: 'trips', region: 'south' });
  });
  it('車站頁一日遊_正在開花的排前面_其餘照原順序', () => {
    const ids = (st: string, m: number) => tripsOfStation(st, m).map((t) => t.id);
    expect(ids('4220', 4)).toEqual(['4220D', '4220A', '4220B', '4220C']);
    expect(ids('4220', 12)).toEqual(['4220A', '4220B', '4220C', '4220D']);
    expect(ids('4140', 6)).toEqual(['4140B', '4140A']);
    expect(ids('4140', 1)).toEqual(['4140A', '4140B']);
  });
  it('路線資料_編號時間與圖檔', () => {
    expect(new Set(TRIPS.map((t) => t.id)).size).toBe(TRIPS.length);
    for (const t of TRIPS) {
      expect(t.id).toMatch(new RegExp(`^${t.stationId}[A-Z]$`));
      const times = t.stops.map((s) => s.time);
      expect(times).toEqual([...times].sort());
      t.stops.forEach((_, i) => expect(existsSync(`public/trips/${t.id}-${i + 1}.webp`)).toBe(true));
    }
  });
  it('詳細介紹_檔案與景點對得上', () => {
    expect(readdirSync('public/trips/guide').map((f) => f.replace('.json', '')).sort()).toEqual([...GUIDES].sort());
    for (const id of GUIDES) {
      const raw = readFileSync(`public/trips/guide/${id}.json`, 'utf8');
      expect(raw).not.toMatch(/\[[SR]\d/);
      const g = JSON.parse(raw);
      expect(g.stops.map((s: { name: string }) => s.name)).toEqual(TRIPS.find((t) => t.id === id)?.stops.map((s) => s.name));
      for (const s of g.stops) expect(s.talk.length).toBeGreaterThan(0);
      expect(g.intro && g.end && g.walk && g.rain).toBeTruthy();
    }
  });
  it('路線資料_多家可選的站', () => {
    for (const s of TRIPS.flatMap((t) => t.stops)) {
      if (!s.picks) continue;
      expect(s.q).toBeUndefined();
      expect(s.picks.length).toBeGreaterThan(1);
      for (const p of s.picks) expect(p.name && p.note && p.q).toBeTruthy();
    }
  });
  it('路線資料_回程在別站上車', () => {
    const back = Object.fromEntries(TRIPS.filter((t) => t.backId).map((t) => [t.id, t.backId]));
    expect(back).toEqual({ '7332A': '7336', '3434A': '3436', '7230A': '7240', '4350A': '4340', '1010A': '1000', '2150A': '2160', '7350A': '7360', '4440A': '4400', '5040A': '5050', '3210A': '3220', '0960A': '0970', '6140A': '6130' });
    expect(Object.fromEntries(TRIPS.filter((t) => t.goId).map((t) => [t.id, t.goId]))).toEqual({ '6220A': '6230', '7310A': '7300', '1070B': '1075', '1203A': '1202' });
    expect(TRIPS.filter((t) => t.season).map((t) => t.id)).toEqual(['1210A', '2170A', '1000C', '6220A', '7310A', '3210A', '1070B', '1203A', '0960A', '4140A', '3430A', '6140A', '3190B', '4220D', '6250A', '4140B', '6110A', '3180A']);
  });
});

describe('D19 新畫面', () => {
  it('hash', () => {
    expect(viewToHash({ kind: 'pick', region: 'south' })).toBe('#/pick/south');
    expect(viewToHash({ kind: 'markets', region: 'east' })).toBe('#/markets/east');
    expect(viewToHash({ kind: 'stroll', region: 'north', filter: 'all' })).toBe('#/stroll/north');
    expect(viewToHash({ kind: 'stroll', region: 'central', filter: 'nightmarket' })).toBe('#/stroll/central/nightmarket');
    expect(viewToHash({ kind: 'nearStroll' })).toBe('#/near/stroll');
    expect(viewToHash({ kind: 'goHome' })).toBe('#/gohome');
    expect(viewToHash({ kind: 'trainStart' })).toBe('#/train');
    for (const h of ['#/pick/east', '#/markets/south', '#/stroll/north/spot', '#/stroll/east', '#/near/stroll', '#/gohome', '#/settings', '#/train']) {
      expect(viewToHash(hashToView(h))).toBe(h);
    }
  });
  it('hash_預設與容錯', () => {
    expect(hashToView('#/pick')).toEqual({ kind: 'pick', region: 'north' });
    expect(hashToView('#/markets')).toEqual({ kind: 'markets', region: 'north' });
    expect(hashToView('#/stroll')).toEqual({ kind: 'stroll', region: 'north', filter: 'all' });
    expect(hashToView('#/pick/moon')).toEqual({ kind: 'overview' });
    expect(hashToView('#/stroll/north/xx')).toEqual({ kind: 'overview' });
  });
  it('parentView', () => {
    const regionOf = () => null;
    for (const v of [{ kind: 'pick', region: 'east' }, { kind: 'markets', region: 'east' }, { kind: 'stroll', region: 'east', filter: 'spot' },
      { kind: 'nearStroll' }, { kind: 'goHome' }, { kind: 'settings' }, { kind: 'trainStart' }] as const) {
      expect(parentView(v, regionOf)).toEqual({ kind: 'overview' });
    }
    expect(parentView({ kind: 'nearList', group: 'market', sub: 'market' }, regionOf)).toEqual({ kind: 'overview' });
    expect(parentView({ kind: 'nearList', group: 'market', sub: 'all' }, regionOf)).toEqual({ kind: 'near' });
  });
  it('countdownText', () => {
    expect(countdownText(0)).toBe('即將開車');
    expect(countdownText(1)).toBe('1 分鐘後開車');
    expect(countdownText(59)).toBe('59 分鐘後開車');
    expect(countdownText(60)).toBe('1 小時後開車');
    expect(countdownText(135)).toBe('2 小時 15 分後開車');
  });
  it('dayLabel', () => {
    expect(dayLabel('2026-12-10', '2026-12-10')).toBe('今天');
    expect(dayLabel('2026-12-11', '2026-12-10')).toBe('明天');
    expect(dayLabel('2026-12-13', '2026-12-10')).toBe('12/13（週日）');
    expect(dayLabel('2027-01-01', '2026-12-31')).toBe('明天');
  });
});

describe('D20 吃東西', () => {
  const F = new Map<string, Poi>([
    ['f1', P('f1', 'food')],
    ['k1', P('k1', 'snack')],
    ['k2', { ...P('k2', 'snack'), awards: ['500碗', '必比登'] }],
    ['f2', { ...P('f2', 'food'), awards: ['500盤'] }],
    ['s1', P('s1', 'spot')],
  ]);
  const FE: NearbyEntry[] = [{ poiId: 'k1', m: 100 }, { poiId: 'f2', m: 200 }, { poiId: 's1', m: 250 }, { poiId: 'k2', m: 300 }, { poiId: 'f1', m: 400 }];
  it('groupOfKind_snack', () => {
    expect(groupOfKind('snack')).toBe('food');
  });
  it('entriesOf_吃東西次篩選', () => {
    expect(entriesOf(FE, F, 'food').map((x) => x.poi.id)).toEqual(['k1', 'f2', 'k2', 'f1']);
    expect(entriesOf(FE, F, 'food', 'snack').map((x) => x.poi.id)).toEqual(['k1', 'k2']);
    expect(entriesOf(FE, F, 'food', 'tourism').map((x) => x.poi.id)).toEqual(['f2', 'f1']);
    expect(entriesOf(FE, F, 'food', 'famous').map((x) => x.poi.id)).toEqual(['f2', 'k2']);
  });
  it('poiInGroup', () => {
    expect(poiInGroup(F.get('k2')!, 'food', 'famous')).toBe(true);
    expect(poiInGroup(F.get('k1')!, 'food', 'famous')).toBe(false);
    expect(poiInGroup(F.get('f1')!, 'food', 'tourism')).toBe(true);
    expect(poiInGroup(F.get('f1')!, 'food', 'snack')).toBe(false);
    expect(poiInGroup(F.get('k1')!, 'food')).toBe(true);
    expect(poiInGroup(F.get('s1')!, 'food')).toBe(false);
    expect(poiInGroup(F.get('s1')!, 'spot', 'nightmarket')).toBe(true);
    expect(poiInGroup(P('n', 'nightmarket'), 'market', 'market')).toBe(false);
  });
  it('countByGroup_小吃算吃東西', () => {
    expect(countByGroup(FE, F)).toEqual({ spot: 1, temple: 0, food: 4, market: 0 });
  });
  it('hash_吃東西次篩選', () => {
    expect(viewToHash({ kind: 'list', stationId: '1000', group: 'food', sub: 'famous' })).toBe('#/s/1000/food/famous');
    expect(viewToHash({ kind: 'list', stationId: '1000', group: 'food', sub: 'all' })).toBe('#/s/1000/food');
    expect(viewToHash({ kind: 'nearList', group: 'food', sub: 'snack' })).toBe('#/near/food/snack');
    for (const h of ['#/s/1000/food/snack', '#/s/1000/food/tourism', '#/s/1000/food/famous', '#/near/food/famous']) {
      expect(viewToHash(hashToView(h))).toBe(h);
    }
    expect(hashToView('#/s/1000/food/all')).toEqual({ kind: 'list', stationId: '1000', group: 'food', sub: 'all' });
    expect(hashToView('#/s/1000/food/market')).toEqual({ kind: 'overview' });
    expect(hashToView('#/s/1000/market/famous')).toEqual({ kind: 'overview' });
    expect(hashToView('#/near/food/xx')).toEqual({ kind: 'overview' });
  });
  it('parentView_吃東西', () => {
    const regionOf = () => null;
    expect(parentView({ kind: 'nearList', group: 'food', sub: 'famous' }, regionOf)).toEqual({ kind: 'near' });
    expect(parentView({ kind: 'list', stationId: '1000', group: 'food', sub: 'famous' }, regionOf)).toEqual({ kind: 'station', stationId: '1000' });
  });
  it('nearListTitle_吃東西', () => {
    expect(nearListTitle('food', 'all')).toBe('吃東西');
    expect(nearListTitle('food', 'snack')).toBe('附近的傳統小吃');
    expect(nearListTitle('food', 'tourism')).toBe('附近的觀光署推薦餐廳');
    expect(nearListTitle('food', 'famous')).toBe('附近的名店');
  });
  it('foodTag', () => {
    expect(foodTag(F.get('k2')!)).toBe('名店認證・500碗、必比登');
    expect(foodTag(F.get('f2')!)).toBe('名店認證・500盤');
    expect(foodTag(F.get('f1')!)).toBe('觀光署推薦');
    expect(foodTag(F.get('k1')!)).toBeNull();
    expect(foodTag(F.get('s1')!)).toBeNull();
  });
  it('常數', () => {
    expect(FOOD_PAGE_SIZE).toBe(30);
    expect(NEAR_ACTIONS[0].desc).toBe('傳統小吃、名店、觀光署推薦');
  });
});

import { frameSrc, shouldFrame } from '../src/web/desk';
describe('桌面模擬手機（desk）', () => {
  it('桌面寬螢幕有滑鼠才套框', () => {
    expect(shouldFrame({ isTop: true, search: '', finePointer: true, width: 1280 })).toBe(true);
    expect(shouldFrame({ isTop: true, search: '', finePointer: false, width: 1280 })).toBe(false); // 平板、手機
    expect(shouldFrame({ isTop: true, search: '', finePointer: true, width: 600 })).toBe(false);
  });
  it('框裡（或 ?app）不再套框，避免無限巢狀', () => {
    expect(shouldFrame({ isTop: false, search: '', finePointer: true, width: 1280 })).toBe(false);
    expect(shouldFrame({ isTop: true, search: '?app=1', finePointer: true, width: 1280 })).toBe(false);
  });
  it('框內網址保留 query 與 hash', () => {
    expect(frameSrc('/train-station-map/', '', '#/st/1000')).toBe('/train-station-map/?app=1#/st/1000');
    expect(frameSrc('/', '?x=2', '')).toBe('/?x=2&app=1');
  });
});

describe('timetableUpdatedText（2026-12-11）', () => {
  const src = (name: string, fetchedAt: string) => ({ name, url: '', license: '', fetchedAt });
  it('取逐日班表最新的抓取時間，換台灣時間', () => {
    expect(timetableUpdatedText({ builtAt: '2026-12-10T13:14:43Z', sources: [
      src('台鐵 ODS 票價', '2026-12-10T05:00:00Z'),
      src('台鐵 ODS 逐日班表 20261210', '2026-12-10T02:51:50Z'),
      src('台鐵 ODS 逐日班表 20261211', '2026-12-10T16:05:00Z'),
    ] })).toBe('時刻表 12/11 00:05 更新');
  });
  it('沒有班表來源用 builtAt；無法解析回空字串', () => {
    expect(timetableUpdatedText({ builtAt: '2026-12-10T13:14:43Z', sources: [] })).toBe('時刻表 12/10 21:14 更新');
    expect(timetableUpdatedText({ builtAt: 'x', sources: [] })).toBe('');
  });
});

// ---- 2026-12-10 sol 審查修正（C02、C13） ----
describe('sol 審查修正', () => {
  it('taipeiNow_不看裝置時區_C02', () => {
    expect(taipeiNow(new Date('2026-12-10T16:10:00Z'))).toEqual({ date: '2026-12-11', min: 10 });
    expect(taipeiNow(new Date('2026-12-10T15:59:00Z'))).toEqual({ date: '2026-12-10', min: 23 * 60 + 59 });
  });
  it('trainStart_帶出發站_C13', () => {
    expect(viewToHash({ kind: 'trainStart', from: '1000' })).toBe('#/train/1000');
    expect(hashToView('#/train/1000')).toEqual({ kind: 'trainStart', from: '1000' });
    expect(hashToView('#/train')).toEqual({ kind: 'trainStart' });
  });
});

describe('宮廟（D22）', () => {
  const t: Poi = { ...P('t1', 'temple'), deity: '媽祖', heritage: true };
  it('分組、網址、小標', () => {
    expect(groupOfKind('temple')).toBe('temple');
    expect(poiInGroup(t, 'temple')).toBe(true);
    expect(poiInGroup(t, 'spot')).toBe(false);
    const v = { kind: 'list', stationId: '5000', group: 'temple', sub: 'all' } as const;
    expect(viewToHash(v)).toBe('#/s/5000/temple');
    expect(hashToView('#/s/5000/temple')).toEqual(v);
    expect(templeTag(t)).toBe('主祀 媽祖・古蹟');
    expect(templeTag(P('t2', 'temple'))).toBeNull();
    expect(templeTag(P('s1', 'spot'))).toBeNull();
  });
});

describe('台鐵優惠', () => {
  it('促銷有期間_過期不顯示_剩幾天含當天', () => {
    for (const d of DEALS) if (d.from || d.to) { expect(d.from && d.to && d.period).toBeTruthy(); expect(d.from! <= d.to!).toBe(true); }
    const promo = { name: 'x', price: '', note: '', from: '2026-12-01', to: '2026-12-31', period: 'p', src: '' };
    const always = { name: 'y', price: '', note: '', src: '' };
    expect(activeDeals('2026-11-30', [promo, always]).map((d) => d.name)).toEqual(['y']);
    expect(activeDeals('2026-12-31', [promo])[0].daysLeft).toBe(1);
    expect(activeDeals('2026-12-15', [promo])[0].daysLeft).toBe(17);
    expect(activeDeals('2027-01-01', [promo, always]).map((d) => d.name)).toEqual(['y']);
  });
});

describe('吉祥車票', () => {
  it.skipIf(!existsSync('public/data/stations.json'))('站代號都在車站資料裡，站名對得上，吉祥話不重複', () => {
    const raw = JSON.parse(readFileSync('public/data/stations.json', 'utf8'));
    const list: { id: string; name: string }[] = Array.isArray(raw) ? raw : Object.values(raw).find(Array.isArray) as { id: string; name: string }[];
    const name = new Map(list.map((x) => [x.id, x.name]));
    for (const t of LUCKY) {
      expect(name.get(t.fromId), t.words).toBe(t.from);
      expect(name.get(t.toId), t.words).toBe(t.to);
    }
    expect(new Set(LUCKY.map((t) => t.words)).size).toBe(LUCKY.length);
  });
});

describe('觀光巴士', () => {
  const byId = (today: string, id: string) => visibleShuttles(today).find((s) => s.id === id);
  it('網址來回一致，返回鍵回上一層', () => {
    for (const x of ['#/shuttles/south', '#/shuttles/island', '#/s/4080/shuttle']) expect(viewToHash(hashToView(x))).toBe(x);
    expect(hashToView('#/shuttles/xx')).toEqual({ kind: 'overview' });
    expect(parentView({ kind: 'shuttles', region: 'island' }, () => null)).toEqual({ kind: 'stroll', region: 'north', filter: 'all' });
    expect(parentView({ kind: 'shuttle', stationId: '4080' }, () => null)).toEqual({ kind: 'station', stationId: '4080' });
  });
  it('停駛期、過季依日期判斷', () => {
    expect(byId('2026-12-27', 'R0079')?.state).toBe('stop');
    expect(byId('2026-12-28', 'R0079')).toMatchObject({ state: 'holiday', note: '' });
    expect(byId('2026-12-31', 'R0056')?.state).toBe('run');
    expect(byId('2027-01-01', 'R0056')?.state).toBe('stop');
    expect(byId('2026-12-27', 'L05')?.state).toBe('holiday');
    expect(byId('2026-12-28', 'L05')).toBeUndefined();
  });
  it('停駛的排最後；撥號帶分機；起訖文字', () => {
    expect(stationShuttles('4080', '2026-12-16').at(-1)?.id).toBe('R0079');
    expect(telHref({ tel: '06-243-6258', ext: '237' })).toBe('tel:062436258,237');
    expect(wayText({ from: 'A', to: 'A' })).toBe('A上車，繞一圈回來');
    expect(wayText({ from: '', to: '' })).toBe('');
    expect(namesText([{ name: '礁溪線-A線' }, { name: '礁溪線-B線' }])).toBe('礁溪線');
  });
  it('下車站說明的景點都在景點清單裡，景點不重複', () => {
    for (const s of SHUTTLES) {
      expect(new Set(s.spots).size, s.name).toBe(s.spots.length);
      for (const [k, v] of Object.entries(s.off ?? {})) {
        expect(s.spots, s.name).toContain(k);
        expect(v, s.name).not.toMatch(/美食購物|休閒娛樂|海岸風光|知性之旅|文化古蹟/);
      }
    }
  });
  it('每條都有電話，編號不重複', () => {
    for (const s of SHUTTLES) expect(s.tel, s.name).toMatch(/^0[\d-]{8,12}$/);
    expect(new Set(SHUTTLES.map((s) => s.id)).size).toBe(SHUTTLES.length);
  });
  it.skipIf(!existsSync('public/data/stations.json'))('車站代號都在車站資料裡', () => {
    const ids = new Set((JSON.parse(readFileSync('public/data/stations.json', 'utf8')) as { id: string }[]).map((x) => x.id));
    for (const s of SHUTTLES) for (const id of s.stations) expect(ids.has(id), `${s.name} ${id}`).toBe(true);
  });
});

describe('一日遊套票', () => {
  it('台中兩條、嘉義台北各一條，網址編號不重複，縣市和分區對得上', () => {
    const at = (id: string) => TOUR_PACKS.filter((t) => t.stationId === id).map((t) => t.id);
    expect([at('3300'), at('4080'), at('1000')]).toEqual([['sml-classic', 'sml-checheng'], ['alishan'], ['yilan']]);
    expect(TOUR_TEL).toMatch(/^0[\d-]{8,12}$/);
    expect(new Set(TOUR_PACKS.map((t) => t.url)).size).toBe(TOUR_PACKS.length);
    for (const t of TOUR_PACKS) {
      expect(t.url).toMatch(/^https:\/\/funtour\.funpass\.app\/tour\/\w+$/);
      expect(REGIONS.find((r) => r.id === t.region)?.counties).toContain(t.county);
      expect(stationShuttles(t.stationId).length).toBeGreaterThan(0); // 車站頁要有觀光公車卡才點得進來
    }
  });
});

describe('行事曆', () => {
  it('過年以外的連假每一天都放旅遊標誌，12 個月的圖都在', () => {
    const days = Array.from({ length: 365 }, (_, i) => new Date(CAL.year, 0, i + 1));
    expect(CAL.trip.filter((t) => !t[4]).map((t) => t[0])).toEqual(['過年']);
    expect(days.filter((d) => dayInfo(d).bag).length).toBe(23);
    expect(days.filter((d) => dayInfo(d).red).length).toBe(121);
    expect(dayInfo(new Date(2027, 1, 6))).toEqual({ red: true, name: '過年', bag: false });
    expect(dayInfo(new Date(2027, 5, 9))).toEqual({ red: true, name: '端午節', bag: false });
    for (let m = 1; m <= 12; m++) expect(existsSync(`public/cal/${m}.webp`)).toBe(true);
  });
});
