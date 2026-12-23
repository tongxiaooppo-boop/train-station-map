// 車站頁連到「台灣旅遊地圖」：對照表的車站都存在、涵蓋 100 個鄉鎮（含通霄，12-22 改）、網址中文有編碼。
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TWMAP_TOWNS, twmapUrl } from '../src/web/twmap-towns';

describe('台灣旅遊地圖連結', () => {
  // CI 先跑測試才下載資料，沒有車站資料時略過（同 web.test.ts）
  it.skipIf(!existsSync('public/data/stations.json'))('TWMAP_TOWNS 的車站都存在', () => {
    const raw = JSON.parse(readFileSync('public/data/stations.json', 'utf-8'));
    const list: { id: string }[] = Array.isArray(raw) ? raw : raw.stations;
    const ids = new Set(list.map((s) => s.id));
    for (const id of Object.keys(TWMAP_TOWNS)) expect(ids.has(id), id).toBe(true);
  });
  it('TWMAP_TOWNS 涵蓋 100 個鄉鎮（含通霄）', () => {
    const towns = new Set(Object.values(TWMAP_TOWNS).flat().map(([c, t]) => `${c}/${t}`));
    expect(towns.size).toBe(100);
    expect(TWMAP_TOWNS['2170']).toEqual([['苗栗縣', '通霄鎮']]);
  });
  it('twmapUrl 中文要編碼', () => {
    expect(twmapUrl(['台東縣', '池上鄉'])).toBe('https://twtrip.pages.dev/#/%E5%8F%B0%E6%9D%B1%E7%B8%A3/%E6%B1%A0%E4%B8%8A%E9%84%89');
  });
});
