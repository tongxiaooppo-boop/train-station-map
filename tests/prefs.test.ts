// 首頁火車開關：預設顯示，設成不顯示後讀得回來；localStorage 壞掉時當作顯示。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOME_TRAINS, NO_TRAIN_KEY, TRAIN_PICK_KEY, dailyTrain, homeTrain, isNoTrain, pickedTrain, setNoTrain, setTrainMode, trainMode } from '../src/web/prefs';

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k),
    clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
  };
}

describe('首頁火車開關', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('預設顯示火車', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    expect(isNoTrain()).toBe(false);
  });

  it('設成不顯示再設回顯示', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    setNoTrain(true);
    expect(localStorage.getItem(NO_TRAIN_KEY)).toBe('1');
    expect(isNoTrain()).toBe(true);
    setNoTrain(false);
    expect(isNoTrain()).toBe(false);
  });

  it('localStorage 不能用時當作顯示，也不丟例外', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } });
    expect(isNoTrain()).toBe(false);
    expect(() => setNoTrain(true)).not.toThrow();
  });
});

// 12-18：每天換一台／固定一台／不顯示。2026-12-14 是週一。
describe('首頁每天換一台', () => {
  afterEach(() => vi.unstubAllGlobals());
  const day = (d: number) => new Date(2026, 11, d);

  it('週一到週日依序是七台，週日接回鳴日號', () => {
    expect([14, 15, 16, 17, 18, 19, 20].map((d) => dailyTrain(day(d)))).toEqual(HOME_TRAINS.map((t) => t.id));
    expect(dailyTrain(day(18))).toBe('blue');
    expect(dailyTrain(day(20))).toBe('mingri');
  });

  it('預設每天換；舊設定「不顯示」照舊是不顯示', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    expect(trainMode()).toBe('daily');
    expect(homeTrain(day(15))).toBe('puyuma');
    localStorage.setItem(NO_TRAIN_KEY, '1');
    expect(trainMode()).toBe('off');
  });

  it('固定一台：沒指定就用今天那台，點別台就換，回每天換會清掉', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    setTrainMode('fixed', undefined, day(19));
    expect(pickedTrain()).toBe('ck124');
    setTrainMode('fixed', 'taroko');
    expect(trainMode()).toBe('fixed');
    expect(homeTrain(day(14))).toBe('taroko');
    setTrainMode('off');
    expect(trainMode()).toBe('off');
    setTrainMode('fixed');
    expect(pickedTrain()).toBe('taroko');
    expect(isNoTrain()).toBe(false);
    setTrainMode('daily');
    expect(localStorage.getItem(TRAIN_PICK_KEY)).toBeNull();
    expect(homeTrain(day(14))).toBe('kuanghua');
  });

  it('存了不認得的值當作每天換', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    localStorage.setItem(TRAIN_PICK_KEY, 'shinkansen');
    expect(trainMode()).toBe('daily');
  });

  it('localStorage 不能用時每天換，也不丟例外', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } });
    expect(trainMode()).toBe('daily');
    expect(() => setTrainMode('fixed', 'blue')).not.toThrow();
    expect(() => setTrainMode('daily')).not.toThrow();
  });
});
