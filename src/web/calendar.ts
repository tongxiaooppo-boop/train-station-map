// 行事曆（#/calendar，「一日遊」三個字旁邊的日曆符號打開，12-23 使用者定）。3 天以上的連假每天放旅遊標誌，過年不放。
// 樣子照首頁的車票卡片：六種底色加虛線框，每個月一種當季的花（public/cal/，和旅遊地圖共用）。
import { CAL } from './cal-days';
import { h, simpleHeader } from './dom';
import type { Go } from './ui';

const WEEK = '日一二三四五六';
const TINTS = ['pick', 'stroll', 'trip', 'market', 'train', 'near'];
const ICON = '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><rect x="4" y="6" width="24" height="22" rx="4" fill="#fffdf9" stroke="#5c430c" stroke-width="1.8"/><path d="M4 13V10a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v3z" fill="#c4532f" stroke="#5c430c" stroke-width="1.8"/><path d="M10.500 3.500v5M21.500 3.500v5" stroke="#5c430c" stroke-width="2.200" stroke-linecap="round"/><path d="M9 18h2.500M14.800 18h2.500M20.500 18H23M9 23h2.500M14.800 23h2.500" stroke="#5c430c" stroke-width="2.400"/></svg>';
const BAG = '<svg class="cal-bag" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.500 7V4.200Q8.500 3 9.700 3h4.600Q15.500 3 15.500 4.200V7" fill="none" stroke="#4a3226" stroke-width="1.800"/><rect x="3" y="7" width="18" height="13" rx="2.800" fill="#c4532f" stroke="#4a3226" stroke-width="1.500"/><path d="M7.800 7v13M16.200 7v13" stroke="#fffdf9" stroke-width="1.800"/><path d="M7 21.800h1.500M15.500 21.800H17" stroke="#4a3226" stroke-width="1.800" stroke-linecap="round"/></svg>';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const md = (x: string) => `${+x.slice(5, 7)}/${+x.slice(8)}`;

/** 「一日遊」標題旁邊的日曆符號。 */
export function calendarButton(go: Go): HTMLButtonElement {
  const b = h('button', 'cal-open');
  b.type = 'button';
  b.setAttribute('aria-label', `${CAL.year} 行事曆`);
  b.innerHTML = ICON;
  b.addEventListener('click', () => go({ kind: 'calendar' }));
  return b;
}

/** 這一天是什麼日子：red 紅字、name 假日名稱、bag 放旅遊標誌。 */
export function dayInfo(d: Date): { red: boolean; name?: string; bag: boolean } {
  const x = iso(d);
  const t = CAL.trip.find((r) => x >= r[1] && x <= r[2]);
  return { red: d.getDay() % 6 === 0 || CAL.off.includes(x), name: t?.[0] ?? CAL.day.find((r) => r[1] === x)?.[0], bag: t?.[4] === 1 };
}

function dayCell(d: Date, today: string): HTMLElement {
  const { red, name, bag } = dayInfo(d);
  const td = h('td', [red && 'red', name && 'hol', iso(d) === today && 'now'].filter(Boolean).join(' '));
  if (bag) td.innerHTML = BAG;
  td.prepend(h('b', undefined, String(d.getDate())));
  if (name) td.title = name;
  return td;
}

function monthCard(m: number, today: string): HTMLElement {
  const n = new Date(CAL.year, m + 1, 0).getDate();
  const first = iso(new Date(CAL.year, m, 1));
  const last = iso(new Date(CAL.year, m, n));
  const cells = [
    ...Array.from({ length: new Date(CAL.year, m, 1).getDay() }, () => h('td')),
    ...Array.from({ length: n }, (_, i) => dayCell(new Date(CAL.year, m, i + 1), today)),
  ];
  const rows = Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => h('tr', undefined, undefined, ...cells.slice(i * 7, i * 7 + 7)));
  const head = h('tr', undefined, undefined, ...[...WEEK].map((w, i) => {
    const th = h('th', i % 6 === 0 ? 'red' : undefined, w);
    th.scope = 'col';
    return th;
  }));
  const notes = [
    ...CAL.trip.filter((t) => t[1] <= last && t[2] >= first).map((t) => ({ at: t[1], bag: t[4] === 1, text: `${t[0]}　${md(t[1])}–${md(t[2])}　${t[3]} 天` })),
    ...CAL.day.filter((t) => t[1] >= first && t[1] <= last).map((t) => ({ at: t[1], bag: false, text: `${t[0]}　${md(t[1])}（${WEEK[new Date(`${t[1]}T00:00`).getDay()]}）` })),
  ].sort((a, b) => a.at.localeCompare(b.at)).map((x) => {
    const p = h('p', 'cal-note');
    if (x.bag) p.innerHTML = BAG;
    p.append(x.text);
    return p;
  });
  const img = h('img', 'cal-pic');
  img.alt = '';
  img.src = `${import.meta.env.BASE_URL}cal/${m + 1}.webp`;
  return h('section', `cal c-${TINTS[m % 6]}`, undefined,
    h('div', 'cal-head', undefined, h('h2', undefined, `${m + 1}月`), img),
    h('table', undefined, undefined, h('thead', undefined, undefined, head), h('tbody', undefined, undefined, ...rows)),
    ...notes);
}

export function renderCalendar(el: HTMLElement, go: Go): void {
  const now = new Date();
  const cards = Array.from({ length: 12 }, (_, m) => monthCard(m, iso(now)));
  el.replaceChildren(simpleHeader(`${CAL.year} 行事曆`, () => go({ kind: 'trips' })),
    h('main', 'body', undefined, ...cards, h('p', 'note', '依行政院人事行政總處的辦公日曆表，公司放假可能不同。')));
  if (now.getFullYear() === CAL.year && now.getMonth() > 0) cards[now.getMonth()].scrollIntoView(); // 直接到這個月
}
