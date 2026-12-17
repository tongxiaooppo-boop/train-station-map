// 換車查詢框架測試（v2026-12-17）。實作者不准改本檔；用自編小時刻表，不讀每天更新的資料（R9 ③）。
import { describe, expect, it } from 'vitest';
import { splitStation, transferTrips } from '../src/shared/transfer';
import type { Timetable, Train } from '../src/shared/types';

const tr = (no: string, ...stops: [string, number][]): Train => ({
  no, trainClass: 'local', typeName: '區間', direction: 0,
  stops: stops.map(([stationId, t]) => ({ stationId, arr: t, dep: t })),
});
const TT = (...trains: Train[]): Timetable => ({ date: '2026-12-17', updatedAt: '', trains });

// A 出發、T 目的；101 不到 T，要在 B 或 C 換
const BASE = TT(
  tr('101', ['A', 480], ['B', 500], ['C', 520]),
  tr('201', ['B', 510], ['T', 560]), // B 等 10
  tr('202', ['C', 524], ['T', 550]), // C 等 4：太短
  tr('203', ['C', 525], ['T', 555]), // C 等 5：剛好
  tr('204', ['B', 560], ['T', 600]), // B 等 60：剛好
  tr('205', ['B', 561], ['T', 590]), // B 等 61：太久
);

describe('transferTrips', () => {
  it('等候5到60分_依到達排序', () => {
    const r = transferTrips(BASE, 'A', 'T');
    expect(r.map((t) => [t.legs[1].trainNo, t.viaId, t.waitMin, t.arrMin])).toEqual([
      ['203', 'C', 5, 555], ['201', 'B', 10, 560], ['204', 'B', 60, 600],
    ]);
    expect(r[0]).toEqual({
      legs: [
        { trainNo: '101', trainClass: 'local', typeName: '區間', fromId: 'A', toId: 'C', depMin: 480, arrMin: 520 },
        { trainNo: '203', trainClass: 'local', typeName: '區間', fromId: 'C', toId: 'T', depMin: 525, arrMin: 555 },
      ],
      viaId: 'C', waitMin: 5, depMin: 480, arrMin: 555, durationMin: 75,
    });
  });
  it('limit與afterMin與同站', () => {
    expect(transferTrips(BASE, 'A', 'T', 0, 1).map((t) => t.legs[1].trainNo)).toEqual(['203']);
    expect(transferTrips(BASE, 'A', 'T', 481)).toEqual([]);
    expect(transferTrips(BASE, 'A', 'A')).toEqual([]);
  });
  it('第二段本來從起站開_不算換車', () => {
    const t = TT(
      tr('101', ['A', 480], ['B', 500]),
      tr('301', ['A', 470], ['B', 505], ['T', 540]), // 本身就是 A→T 直達
    );
    expect(transferTrips(t, 'A', 'T')).toEqual([]);
  });
  it('第一段自己會到目的站_不算換車', () => {
    const t = TT(
      tr('101', ['A', 480], ['B', 490], ['T', 520]),
      tr('201', ['B', 500], ['T', 530]),
    );
    expect(transferTrips(t, 'A', 'T')).toEqual([]);
  });
  it('同一班第二段車只留出發較晚的', () => {
    const t = TT(
      tr('a1', ['A', 480], ['B', 520]),
      tr('a2', ['A', 500], ['B', 530]),
      tr('b1', ['B', 540], ['T', 600]),
    );
    const r = transferTrips(t, 'A', 'T');
    expect(r.map((x) => [x.legs[0].trainNo, x.waitMin])).toEqual([['a2', 10]]);
  });
  it('同時到達_出發較晚優先', () => {
    const t = TT(
      tr('a1', ['A', 480], ['B', 520]),
      tr('a2', ['A', 500], ['C', 530]),
      tr('b1', ['B', 540], ['T', 600]),
      tr('c1', ['C', 545], ['T', 600]),
    );
    expect(transferTrips(t, 'A', 'T').map((x) => x.legs[0].trainNo)).toEqual(['a2', 'a1']);
  });
  it('同一對車有兩個換車站_取等候短的', () => {
    const t = TT(
      tr('a1', ['A', 480], ['B', 500], ['C', 510]),
      tr('b1', ['B', 520], ['C', 525], ['T', 560]),
    );
    expect(transferTrips(t, 'A', 'T').map((x) => [x.viaId, x.waitMin])).toEqual([['C', 15]]);
  });
  it('跨午夜', () => {
    const t = TT(tr('n1', ['A', 1420], ['B', 1440]), tr('n2', ['B', 1450], ['T', 1500]));
    expect(transferTrips(t, 'A', 'T').map((x) => [x.depMin, x.arrMin, x.waitMin])).toEqual([[1420, 1500, 10]]);
  });
});

describe('splitStation', () => {
  const TWO = TT(
    tr('p1', ['A', 480], ['B', 500]),
    tr('p2', ['B', 510], ['C', 530]),
    tr('p3', ['C', 540], ['T', 560]),
  );
  it('換2次才到_回第一個換車站', () => {
    expect(splitStation(TWO, 'A', 'T')).toBe('B');
  });
  it('直達或換1次就到_回null', () => {
    expect(splitStation(BASE, 'A', 'T')).toBeNull();
    expect(splitStation(TWO, 'A', 'B')).toBeNull();
    expect(splitStation(TWO, 'A', 'C')).toBeNull();
  });
  it('到不了或等太久_回null', () => {
    expect(splitStation(TWO, 'A', 'Z')).toBeNull();
    expect(splitStation(TWO, 'A', 'A')).toBeNull();
    const late = TT(
      tr('p1', ['A', 480], ['B', 500]),
      tr('p2', ['B', 510], ['C', 530]),
      tr('p3', ['C', 600], ['T', 620]), // C 等 70
    );
    expect(splitStation(late, 'A', 'T')).toBeNull();
  });
  it('最早到的接不上_晚一班的接得上', () => {
    const t = TT(
      tr('p1', ['A', 480], ['B', 500]),
      tr('p2', ['B', 510], ['C', 520]), // 520 到 C，等到 600 超過 60
      tr('p4', ['B', 540], ['C', 560]), // 560 到 C，等 40
      tr('p3', ['C', 600], ['T', 620]),
    );
    expect(splitStation(t, 'A', 'T')).toBe('B');
  });
  it('同時到_取第一個換車站較早到的', () => {
    const t = TT(
      tr('p1', ['A', 480], ['B', 490], ['D', 500]),
      tr('q1', ['B', 500], ['C', 515]),
      tr('q2', ['D', 510], ['C', 515]),
      tr('p3', ['C', 530], ['T', 560]),
    );
    expect(splitStation(t, 'A', 'T')).toBe('B');
  });
});
