// 畫面純函式測試（框架 v2026-12-10g）。實作者只准改 src/web/view.ts 讓這些測試通過，不准改本檔。
import { describe, expect, it } from 'vitest';
import { NEAR_ACTIONS, countByGroup, entriesOf, formatDistance, groupOfKind, hashToView, nearListTitle, parentView, viewToHash } from '../src/web/view';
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
    expect(parentView({ kind: 'train', stationId: '1000' }, regionOf)).toEqual({ kind: 'station', stationId: '1000' });
    expect(parentView({ kind: 'station', stationId: '1000' }, regionOf)).toEqual({ kind: 'region', region: 'north' });
    expect(parentView({ kind: 'station', stationId: '9999' }, regionOf)).toEqual({ kind: 'overview' });
    expect(parentView({ kind: 'region', region: 'east' }, regionOf)).toEqual({ kind: 'overview' });
  });
});

describe('format', () => {
  it('formatDistance', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(849.6)).toBe('850 m');
    expect(formatDistance(999)).toBe('999 m');
    expect(formatDistance(1000)).toBe('1.0 km');
    expect(formatDistance(1349)).toBe('1.3 km');
    expect(formatDistance(1350)).toBe('1.4 km');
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
    expect(countByGroup(E, pois)).toEqual({ spot: 1, food: 1, market: 2 });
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
    expect(NEAR_ACTIONS.map((a) => a.label)).toEqual(['買菜', '逛夜市', '吃東西', '出門走走']);
    expect(nearListTitle('market', 'market')).toBe('買菜');
    expect(nearListTitle('spot', 'all')).toBe('出門走走');
    expect(nearListTitle('market', 'all')).toBe('市場');
  });
});
