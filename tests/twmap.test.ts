// 車站頁連到「台灣旅遊地圖」：對照表的車站都存在、一站只連一處（12-27 改）、網址中文有編碼。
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
  it('每站只連所在的鄉鎮，縣市首府的車站連整個縣市', () => {
    const all = Object.values(TWMAP_TOWNS);
    expect(all.length).toBe(242);
    expect(all.filter((p) => p.length === 1).map(([c]) => c).sort()).toEqual(['基隆市', '台北市', '新北市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '台中市', '彰化縣', '雲林縣', '嘉義市', '台南市', '高雄市', '屏東縣', '宜蘭縣', '花蓮縣', '台東縣'].sort());
    expect(TWMAP_TOWNS['2170']).toEqual(['苗栗縣', '通霄鎮']);
    expect(TWMAP_TOWNS['1000']).toEqual(['台北市']);
    expect(TWMAP_TOWNS['1110']).toEqual(['桃園市', '楊梅區']); // 埔心：以前連到隔壁的龍潭
  });
  it('twmapUrl 中文要編碼', () => {
    expect(twmapUrl(['台東縣', '池上鄉'])).toBe('https://twtrip.pages.dev/#/%E5%8F%B0%E6%9D%B1%E7%B8%A3/%E6%B1%A0%E4%B8%8A%E9%84%89');
    expect(twmapUrl(['台東縣'])).toBe('https://twtrip.pages.dev/#/%E5%8F%B0%E6%9D%B1%E7%B8%A3');
  });
});
