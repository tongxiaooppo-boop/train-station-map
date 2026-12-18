// 一日遊的詳細介紹（導遊口氣）：行程頁最下面的按鈕，點了才下載、展開。
// 資料：public/trips/guide/{id}.json，由 scripts/research/guide/check.py --out 產生；有檔案的路線才列進 GUIDES。
import { h } from './dom';
import type { Trip } from './trips';

export const GUIDES: readonly string[] = ['0900A', '0960A', '1000A', '1000C', '1010A', '1020A', '1070A', '1070B', '1080A', '1080B', '1203A', '1208A', '1210A', '1230A', '2150A', '2170A', '2170B', '2200A', '2220A', '3160A', '3180A', '3190A', '3190B', '3210A', '3300A', '3300B', '3300C', '3360A', '3360B', '3360C', '3430A', '3434A', '3470A', '3480A', '4050A', '4060A', '4080A', '4080B', '4080C', '4140A', '4140B', '4220A', '4220B', '4220C', '4220D', '4250A', '4320A', '4350A', '4370A', '4400A', '4440A', '5000A', '5040A', '6000A', '6070A', '6110A', '6140A', '6220A', '6250A', '7000A', '7000B', '7120A', '7160A', '7190A', '7210A', '7230A', '7290A', '7310A', '7332A', '7350A', '7360A', '7361A'];

export interface TripGuide {
  intro: string;
  stops: { name: string; talk: string[]; look: string[]; info: string[] }[];
  end: string;
  walk: string;
  rain: string;
}

const OPEN = '看詳細介紹';
const CLOSE = '收起詳細介紹';

const para = (t: string): HTMLElement => h('p', 'guide-text', t);

function list(title: string, items: string[]): (Node | null)[] {
  if (items.length === 0) return [];
  return [h('h3', 'guide-sub', title), h('ul', 'guide-list', undefined, ...items.map((t) => h('li', undefined, t)))];
}

function card(title: string, ...children: (Node | null)[]): HTMLElement {
  return h('section', 'guide-card', undefined, h('h2', 'trip-name', title), ...children);
}

function cards(g: TripGuide): HTMLElement[] {
  return [
    card('出發前聽我說', para(g.intro)),
    ...g.stops.map((s, i) => card(`${i + 1}. ${s.name}`,
      ...s.talk.map(para), ...list('到現場找一找', s.look), ...list('時間、票價、怎麼走', s.info))),
    card('走不動怎麼辦', para(g.walk)),
    card('下雨怎麼辦', para(g.rain)),
    card('回程', para(g.end)),
  ];
}

/** 按鈕＋展開區；這條路線還沒有介紹就不放。 */
export function guideBlock(trip: Trip): HTMLElement | null {
  if (!GUIDES.includes(trip.id)) return null;
  const body = h('div', 'guide');
  body.hidden = true;
  const btn = h('button', 'btn-primary', OPEN);
  btn.type = 'button';
  btn.setAttribute('aria-expanded', 'false');
  let loaded = false;
  btn.addEventListener('click', async () => {
    if (!loaded) {
      btn.disabled = true;
      btn.textContent = '讀取中…';
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}trips/guide/${trip.id}.json`);
        if (!res.ok) throw new Error(String(res.status));
        body.replaceChildren(...cards((await res.json()) as TripGuide));
        loaded = true;
      } catch {
        btn.textContent = '讀不到，請再按一次';
        return;
      } finally {
        btn.disabled = false;
      }
    }
    body.hidden = !body.hidden;
    btn.textContent = body.hidden ? OPEN : CLOSE;
    btn.setAttribute('aria-expanded', String(!body.hidden));
  });
  return h('div', 'guide', undefined, btn, body);
}
