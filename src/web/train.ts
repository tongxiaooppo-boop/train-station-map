// 直達車查詢（介面見 ./ui.ts）。
import { fareForClass } from '../shared/fare';
import { formatMinutes, trainsBetween } from '../shared/timetable';
import type { FareTable, Journey } from '../shared/types';
import type { CoreData } from './data';
import { loadFareTable, loadTimetable } from './data';
import { h, link, stationById, stationHeader } from './dom';
import { stationPicker } from './search';
import type { Go } from './ui';
import type { View } from './view';

const BOOKING_URL = 'https://www.railway.gov.tw/tra-tip-web/tip';

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export async function renderTrain(
  el: HTMLElement,
  data: CoreData,
  v: Extract<View, { kind: 'train' }>,
  go: Go,
): Promise<void> {
  const { stationId, toId } = v;
  const from = stationById(data, stationId);
  const to = toId ? stationById(data, toId) : undefined;

  const picker = stationPicker(data, to ? `目的站：${to.name}（點此換站）` : '輸入目的站', (st) =>
    go({ kind: 'train', stationId, toId: st.id }));
  const results = h('div', 'results');
  const body = h('main', 'body', undefined,
    h('div', 'sec', undefined, h('h2', 'sec-title', '目的站'), picker),
    results);
  el.replaceChildren(stationHeader(data, stationId, go, { title: `${from?.name ?? stationId} 出發` }), body);

  if (!toId || !to) {
    results.append(h('p', 'note', toId ? '找不到這個目的站' : '先選目的站，再看直達車次與票價'));
    return;
  }
  const dates = data.meta.timetableDates;
  if (dates.length === 0) {
    results.append(h('p', 'note warn', '目前沒有時刻表資料'));
    return;
  }

  const today = localDate(new Date());
  let date = dates.includes(today) ? today : dates[0];
  let allDay = false;
  let seq = 0;

  const dateSel = h('select', 'select');
  dateSel.setAttribute('aria-label', '日期');
  for (const d of dates) {
    const o = h('option', undefined, d === today ? `${d}（今天）` : d);
    o.value = d;
    dateSel.append(o);
  }
  dateSel.value = date;
  const dayBtn = h('button', 'btn-small');
  dayBtn.type = 'button';
  const list = h('div', 'train-list');
  const foot = h('p', 'note');
  results.append(
    h('div', 'ctrl-row', undefined, dateSel, dayBtn),
    h('div', 'route', `${from?.name ?? stationId} → ${to.name}`),
    list,
    foot,
  );

  async function refresh(): Promise<void> {
    const mine = ++seq;
    const now = new Date();
    dayBtn.textContent = allDay ? '只看現在起' : '看全天';
    dayBtn.hidden = date !== today;
    list.replaceChildren(h('p', 'note', '讀取中…'));
    foot.replaceChildren();
    try {
      const [tt, fares] = await Promise.all([loadTimetable(date), loadFareTable(stationId).catch((): FareTable => ({}))]);
      if (mine !== seq) return;
      const after = date === today && !allDay ? now.getHours() * 60 + now.getMinutes() : 0;
      const journeys = trainsBetween(tt, stationId, toId as string, after);
      list.replaceChildren(...(journeys.length === 0
        ? [h('p', 'note', '沒有符合的直達車')]
        : journeys.map((j) => trainRow(j, fares, stationId, toId as string))));
      foot.append(
        document.createTextNode(`資料日期 ${tt.date}，以台鐵官網為準。`),
        link('台鐵訂票', BOOKING_URL),
      );
    } catch {
      if (mine !== seq) return;
      list.replaceChildren(h('p', 'note warn', '時刻表讀取失敗，請稍後再試'));
    }
  }

  dateSel.addEventListener('change', () => {
    date = dateSel.value;
    allDay = false;
    void refresh();
  });
  dayBtn.addEventListener('click', () => {
    allDay = !allDay;
    void refresh();
  });
  await refresh();
}

function trainRow(j: Journey, fares: FareTable, fromId: string, toId: string): HTMLElement {
  const fare = fareForClass(fares, fromId, toId, j.trainClass);
  const fareText = fare ? `全票 ${fare.adult} 元／孩童 ${fare.child} 元` : '全票 —／孩童 —';
  return h('article', 'train-card', undefined,
    h('div', 'tr-top', undefined,
      h('span', 'tr-no', `${j.typeName} ${j.trainNo} 次`),
      h('span', 'tr-dur', j.durationMin >= 60 ? `${Math.floor(j.durationMin / 60)} 小時 ${j.durationMin % 60} 分` : `${j.durationMin} 分`)),
    h('div', 'tr-time', `${formatMinutes(j.depMin)} → ${formatMinutes(j.arrMin)}`),
    h('div', 'tr-fare', fareText));
}
