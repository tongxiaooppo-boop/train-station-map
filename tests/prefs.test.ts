// 首頁火車開關：預設顯示，設成不顯示後讀得回來；localStorage 壞掉時當作顯示。
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_TRAIN_KEY, isNoTrain, setNoTrain } from '../src/web/prefs';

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
