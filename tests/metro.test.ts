import { readFileSync } from 'node:fs';
// 捷運・輕軌路線查詢。預期值取自各捷運公司公告的首末班與站間時間。
import { describe, expect, it } from 'vitest';
import { hashToView, viewToHash, type View } from '../src/web/view';
import { TRIPS } from '../src/web/trips';
import { metroTime, planMetro, sameStation, stationServices, traServices, type MetroData } from '../src/shared/metro';

const d = JSON.parse(readFileSync('data/curated/metro.json', 'utf8')) as MetroData;
const id = (area: string, name: string) => Object.keys(d.stations).find((k) => k[0] === area && d.stations[k]!.n === name)!;
const plan = (area: string, a: string, b: string) => planMetro(d, id(area, a), id(area, b));
const path = (area: string, a: string, b: string) => plan(area, a, b)[0]!.legs.map((l) => `${d.stations[l.from]!.n}>${d.stations[l.to]!.n}`);
const hm = (s: string) => { const [h, m] = s.split(':').map(Number); return h! * 60 + m! + (h! < 4 ? 1440 : 0); };

describe('metro.json', () => {
  it('14 條線，每一站都在路線上、有座標、有車可坐', () => {
    expect(d.lines).toHaveLength(14);
    for (const l of d.lines) for (const s of l.s) {
      expect(d.stations[s]!.l).toBe(l.id);
      expect(d.stations[s]!.lat).toBeGreaterThan(22);
      expect(d.runs.some((r) => r.l === l.id && r.s.includes(s)), s).toBe(true);
    }
  });
  it('首末班筆數對得上停靠站，時間合理', () => {
    for (const r of d.runs) for (const t of [r.w, r.h ?? r.w]) {
      expect(t).toHaveLength(r.ring ? r.s.length : r.s.length - 1);
      for (const [f, l] of t) { expect(f).toBeGreaterThanOrEqual(300); expect(l).toBeGreaterThan(1290); expect(l).toBeLessThan(1530); }
    }
  });
});

describe('stationServices 轉乘站線牌', () => {
  const at = (area: string, name: string) => Object.keys(d.stations).find((k) => k[0] === area && d.stations[k]!.n === name)!;
  it('台北車站：紅、藍、機場、台鐵、高鐵，從哪條線點都一樣', () => {
    expect(stationServices(d, 'nBL12')).toEqual(['nR', 'nBL', 'nA', 'tra', 'hsr']);
    expect(stationServices(d, 'nA1')).toEqual(stationServices(d, 'nR10'));
  });
  it('板橋、南港有台鐵高鐵；龍山寺只有台鐵；高鐵桃園站只有高鐵', () => {
    expect(stationServices(d, at('n', '板橋'))).toEqual(['nBL', 'nY', 'tra', 'hsr']);
    expect(stationServices(d, at('n', '南港'))).toEqual(['nBL', 'tra', 'hsr']);
    expect(stationServices(d, at('n', '龍山寺'))).toEqual(['nBL', 'tra']);
    expect(stationServices(d, 'nA18')).toEqual(['nA', 'hsr']);
    expect(stationServices(d, 'kR16')).toEqual(['kR', 'tra', 'hsr']);
  });
  it('站名不同的換車：新埔↔新埔民生算；台北車站不算北門（估計走 8 分）', () => {
    expect(stationServices(d, at('n', '新埔'))).toEqual(['nBL', 'nY']);
    expect(stationServices(d, 'nA1')).not.toContain('nG');
  });
  it('台鐵站：臺北轉紅藍機捷＋高鐵；萬華只轉藍線；六家、沙崙只轉高鐵；花蓮都沒有', () => {
    expect(traServices(d, '1000')).toEqual(['nR', 'nBL', 'nA', 'hsr']);
    expect(traServices(d, '1010')).toEqual(['nBL']);
    expect(traServices(d, '1194')).toEqual(['hsr']);
    expect(traServices(d, '4272')).toEqual(['hsr']);
    expect(traServices(d, '3340')).toEqual(['cG', 'hsr']);
    expect(traServices(d, '7000')).toEqual([]);
  });
  it('一般站只有自己那條線', () => {
    expect(stationServices(d, at('n', '永寧'))).toEqual(['nBL']);
  });
});

describe('planMetro', () => {
  it('台北車站到三峽：頂埔換三鶯線，最晚時間被三鶯線末班卡住', () => {
    const p = plan('n', '台北車站', '三峽')[0]!;
    expect(path('n', '台北車站', '三峽')).toEqual(['台北車站>頂埔', '頂埔>三峽']);
    expect(p.min).toBe(45);
    expect(p.days[0]).toMatchObject({ first: hm('06:00'), last: hm('00:49'), deadline: hm('23:20'), tight: true, byLast: hm('00:00') });
  });
  it('從哪條線點台北車站結果都一樣', () => {
    expect(planMetro(d, 'nR10', 'nLB06')).toEqual(planMetro(d, 'nBL12', 'nLB06'));
    expect(sameStation(d, 'nR10').sort()).toEqual(['nA1', 'nBL12', 'nR10']);
  });
  it('直達：最晚就是末班車', () => {
    expect(plan('c', '北屯總站', '高鐵臺中站')[0]!.days[0]).toMatchObject({ first: hm('06:00'), deadline: hm('00:00'), tight: false });
  });
  it('一日遊：高雄車站到哈瑪星在美麗島換橘線', () => {
    expect(path('k', '高雄車站', '哈瑪星')).toEqual(['高雄車站>美麗島', '美麗島>哈瑪星']);
  });
  it('支線：新北投、小碧潭要換車', () => {
    expect(path('n', '新北投', '士林')).toEqual(['新北投>北投', '北投>士林']);
    expect(path('n', '小碧潭', '西門')).toEqual(['小碧潭>七張', '七張>西門']);
  });
  it('中和新蘆線：兩邊都到得了的站寫兩個終點，分岔後只寫一個', () => {
    expect(plan('n', '南勢角', '民權西路')[0]!.legs[0]!.heads.sort()).toEqual(['蘆洲', '迴龍']);
    expect(plan('n', '南勢角', '蘆洲')[0]!.legs[0]!.heads).toEqual(['蘆洲']);
  });
  it('高雄輕軌走近的那一邊；跨過起點站時，最晚時間不超過起點站末班', () => {
    const p = plan('k', '科工館', '前鎮之星')[0]!;
    expect(p.legs[0]).toMatchObject({ heads: ['順時針'], ring: 1 });
    expect(p.legs[0]!.stops).toHaveLength(11);
    expect(p.days[0]!.deadline + 15).toBeLessThanOrEqual(hm('22:35'));
  });
  it('不同城市、同一站查不到', () => {
    expect(planMetro(d, 'nR10', 'kR10')).toEqual([]);
    expect(planMetro(d, 'nR10', 'nBL12')).toEqual([]);
    expect(planMetro(d, 'nR10', 'zzz')).toEqual([]);
  });
  it('每一段：照最晚時間上車，每次換車都趕得上下一段末班（全部轉乘站、終點站兩兩試）', () => {
    const key = new Set([...d.walks.flatMap((w) => [String(w[0]), String(w[1])]), ...d.lines.flatMap((l) => [l.s[0]!, l.s[l.s.length - 1]!])]);
    let n = 0;
    for (const a of key) for (const b of key) {
      if (a[0] !== b[0] || sameStation(d, a).includes(b)) continue;
      const ps = planMetro(d, a, b);
      expect(ps.length, `${a}→${b}`).toBeGreaterThan(0);
      for (const p of ps) p.days.forEach((x, day) => {
        n++;
        expect(x.deadline).toBeLessThanOrEqual(x.last);
        expect(x.deadline).toBeGreaterThan(hm('20:30'));
        if (!x.tight) return;
        // 平常的車：到站＋走路要早於下一段上車站的末班
        let t = x.deadline;
        p.legs.forEach((l, i) => {
          if (i) {
            const own = Math.max(...d.runs.filter((r) => r.l === l.line && r.s.includes(l.from) && r.s.includes(l.to) && (r.ring ? r.to === l.heads[0] : r.s.indexOf(l.from) < r.s.indexOf(l.to))).map((r) => ((day && r.h) || r.w)[r.s.indexOf(l.from)]![1]!));
            expect(t, `${a}→${b} 第 ${i + 1} 段`).toBeLessThanOrEqual(own);
          }
          t += l.min + l.walk;
        });
      });
    }
    expect(n).toBeGreaterThan(1000);
  }, 60_000);
});

it('metroTime', () => { expect(metroTime(1469)).toBe('00:29'); expect(metroTime(360)).toBe('06:00'); });

describe('畫面用到的資料', () => {
  it('網址來回一致', () => {
    for (const v of [{ kind: 'metro' }, { kind: 'metro', from: 'nBL12' }, { kind: 'metro', from: 'nBL12', to: 'nLB06' }, { kind: 'metro', to: 'nLB06' }] as View[]) expect(hashToView(viewToHash(v))).toEqual(v);
  });
  it('一日遊引用的捷運都查得到，而且位置存在', () => {
    const list = TRIPS.flatMap((t) => (t.metro ?? []).map((m) => ({ t, m })));
    expect(list.length).toBe(10);
    for (const { t, m: [where, a, b] } of list) {
      expect(planMetro(d, a, b).length, `${t.id} ${a}→${b}`).toBeGreaterThan(0);
      const text = where === 'back' ? t.back : where[0] === 't' ? t.tips[+where.slice(1)]! : t.stops[+where.slice(1)]!.note;
      expect(text, `${t.id} ${where}`).toContain('捷運');
    }
  });
});
