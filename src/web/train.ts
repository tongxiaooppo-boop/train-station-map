// 直達車查詢（介面見 ./ui.ts）。
import { regionOfStation } from '../shared/regions';
import { fareForClass } from '../shared/fare';
import { formatMinutes, trainsBetween } from '../shared/timetable';
import type { FareTable, Journey } from '../shared/types';
import type { CoreData } from './data';
import { loadFareTable, loadTimetable } from './data';
import { nearestStations } from '../shared/nearby';
import { h, link, simpleHeader, stationById } from './dom';
import { getHome, getPosition, setHome } from './near';
import { stationBrowser } from './search';
import type { Go } from './ui';
import { countdownText, dayLabel, viewToHash } from './view';
import type { View } from './view';

export const LAST_ROUTE_KEY = 'train.lastRoute' as const;
const BOOKING_URL = 'https://www.railway.gov.tw/tra-tip-web/tip';

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function readLastRoute(data: CoreData): { from: string; to: string } | null {
  try {
    const raw = localStorage.getItem(LAST_ROUTE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as { from?: unknown; to?: unknown };
    if (typeof o.from !== 'string' || typeof o.to !== 'string') return null;
    if (!stationById(data, o.from) || (o.to !== '' && !stationById(data, o.to))) return null; // to 可為空：只帶出發站
    return { from: o.from, to: o.to };
  } catch {
    return null;
  }
}

function saveLastRoute(from: string, to: string): void {
  try {
    localStorage.setItem(LAST_ROUTE_KEY, JSON.stringify({ from, to }));
  } catch {
    // 無痕模式等無法寫入時忽略。
  }
}

const SWAP_SVG = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3"/></svg>';

/** 起訖對調鈕（R7-U2：圖示下加「交換」字樣，長輩才知道按了會怎樣）。 */
function swapButton(onClick: () => void): HTMLButtonElement {
  const b = h('button', 'swap-btn');
  b.type = 'button';
  b.setAttribute('aria-label', '交換出發站和目的站');
  b.innerHTML = SWAP_SVG; // 固定字串，非外部資料
  b.append(h('span', 'swap-label', '交換'));
  b.addEventListener('click', onClick);
  return b;
}

export function renderTrainStart(el: HTMLElement, data: CoreData, go: Go): void {
  const last = readLastRoute(data);
  let from = last?.from ?? '';
  let to = last?.to ?? '';

  const body = h('main', 'body train-start');
  el.replaceChildren(simpleHeader('查火車', () => go({ kind: 'overview' })), body);

  // 一次只開一個選站區，放在起訖框下方（全寬）；不自動聚焦輸入框，免得手機鍵盤蓋住按鈕。
  // 'home'＝出發站按「家」但還沒設定家裡的車站：選完存成家，也當出發站。
  let open: 'from' | 'to' | 'home' | null = from ? (to ? null : 'to') : 'from';
  let status: { text: string; warn: boolean } | null = null;

  const setFrom = (id: string) => {
    from = id;
    open = to ? null : 'to';
    status = null;
    draw();
  };

  /** 「從」底下三顆：選車站／最近車站／家（使用者 2026-12-10 要求）。 */
  function fromQuick(): HTMLElement {
    const btn = (text: string, onClick: () => void) => {
      const b = h('button', 'chip-btn ts-quick', text);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    };
    const homeId = getHome(data);
    return h('div', 'ts-quick-row', undefined,
      btn('選', () => { open = 'from'; status = null; draw(); }),
      btn('最近車站', () => {
        status = { text: '定位中…', warn: false };
        draw();
        getPosition().then((pos) => {
          const near = nearestStations(data.stations, pos, 1)[0];
          if (near) setFrom(near.station.id);
        }).catch((e: Error) => {
          status = { text: e.message, warn: true };
          draw();
        });
      }),
      btn('家', () => {
        if (homeId) setFrom(homeId);
        else { open = 'home'; status = null; draw(); }
      }));
  }

  function field(which: 'from' | 'to', label: string, id: string, hint: string): HTMLElement {
    const btn = h('button', open === which ? 'ts-btn ts-open' : 'ts-btn');
    btn.type = 'button';
    const name = id ? (stationById(data, id)?.name ?? '') : '';
    btn.append(h('span', 'ts-label', label), h('span', name ? 'ts-name' : 'ts-name empty', name || hint));
    btn.addEventListener('click', () => {
      open = open === which ? null : which;
      draw();
    });
    return h('div', 'ts-field', undefined, btn);
  }

  function draw(): void {
    const fields = h('div', 'ts-fields', undefined,
      field('from', '從', from, '點此選出發站'),
      fromQuick(),
      field('to', '到', to, '點此選目的站'));
    const swap = swapButton(() => {
      [from, to] = [to, from];
      draw();
    });
    const nodes: HTMLElement[] = [h('div', 'ts-box', undefined, fields, swap)];
    if (status) nodes.push(h('p', status.warn ? 'note warn' : 'note', status.text));
    if (open) {
      const which = open;
      const isFrom = which !== 'to';
      const near = stationById(data, (isFrom ? to : from) || (isFrom ? from : to));
      const guide = which === 'home' ? '先選家裡的車站（只存在這支手機）：打站名，或在下面點地區、縣市'
        : which === 'from' ? '先選出發站：打站名，或在下面點地區、縣市' : '再選目的站：打站名，或在下面點地區、縣市';
      // R7-U4：明講現在要選哪一站、怎麼選
      nodes.push(h('section', 'ts-slot', undefined,
        h('h2', 'ts-guide', guide),
        stationBrowser(data, '輸入站名，例：花蓮', (st) => {
          if (which === 'home') setHome(st.id);
          if (isFrom) from = st.id; else to = st.id;
          open = isFrom && !to ? 'to' : null;
          status = null;
          draw();
          window.scrollTo({ top: 0 });
        }, (near && regionOfStation(near)) || undefined)));
    }
    if (from && to && from !== to) {
      const go2 = h('button', 'btn-primary', '查車次');
      go2.type = 'button';
      go2.addEventListener('click', () => go({ kind: 'train', stationId: from, toId: to }));
      nodes.push(go2);
    } else {
      nodes.push(h('p', 'note', '選好出發站和目的站，就能看下一班車'));
    }
    body.replaceChildren(...nodes);
  }
  draw();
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

  const header = simpleHeader('查火車', () => go({ kind: 'trainStart' }));
  const results = h('div', 'results');
  const body = h('main', 'body', undefined, results);
  el.replaceChildren(header, body);

  if (!toId) {
    // 從車站頁、清單頁按「查車次」：以這站為出發站，直接進查火車選目的站（不留這一頁的歷史）
    saveLastRoute(stationId, '');
    location.replace(viewToHash({ kind: 'trainStart' }));
    return;
  }
  if (!to) {
    results.append(h('p', 'note', '找不到這個目的站'));
    const back = h('button', 'btn-primary', '選起訖站');
    back.type = 'button';
    back.addEventListener('click', () => go({ kind: 'trainStart' }));
    results.append(back);
    return;
  }
  saveLastRoute(stationId, toId);

  const routeBox = h('div', 'tr-route', undefined,
    h('div', 'tr-route-names', `${from?.name ?? stationId} → ${to.name}`),
    swapButton(() => go({ kind: 'train', stationId: toId, toId: stationId })));
  results.append(routeBox);

  const names = { from: from?.name ?? stationId, to: to.name };
  const dates = data.meta.timetableDates;
  if (dates.length === 0) {
    results.append(h('p', 'note warn', '目前沒有時刻表資料'));
    return;
  }

  const today = localDate(new Date());
  let date = dates.includes(today) ? today : dates[0];
  let allDay = false;
  let seq = 0;

  const dayRow = h('div', 'day-row');
  const quick = dates.filter((d) => {
    const l = dayLabel(d, today);
    return l === '今天' || l === '明天';
  });
  const quickBtns = quick.map((d) => {
    const b = h('button', 'day-btn', dayLabel(d, today));
    b.type = 'button';
    b.addEventListener('click', () => {
      date = d;
      allDay = false;
      dateSel.value = '';
      void refresh();
    });
    dayRow.append(b);
    return { d, b };
  });
  const dateSel = h('select', 'select day-other');
  dateSel.setAttribute('aria-label', '其他日期');
  const ph = h('option', undefined, '其他日期');
  ph.value = '';
  dateSel.append(ph);
  for (const d of dates) {
    if (quick.includes(d)) continue;
    const o = h('option', undefined, dayLabel(d, today));
    o.value = d;
    dateSel.append(o);
  }
  dateSel.addEventListener('change', () => {
    if (!dateSel.value) return;
    date = dateSel.value;
    allDay = false;
    void refresh();
  });
  if (dateSel.options.length > 1) dayRow.append(dateSel);

  const dayBtn = h('button', 'btn-small all-day');
  dayBtn.type = 'button';
  const list = h('div', 'train-list');
  const foot = h('div', 'tr-foot');
  results.append(dayRow, dayBtn, list, foot);

  async function refresh(): Promise<void> {
    const mine = ++seq;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const isToday = date === today;
    dayBtn.textContent = allDay ? '只看現在起' : '看全天';
    dayBtn.hidden = !isToday;
    for (const { d, b } of quickBtns) b.classList.toggle('on', d === date);
    if (!quick.includes(date)) dateSel.value = date;
    list.replaceChildren(h('p', 'note', '讀取中…'));
    foot.replaceChildren();
    try {
      const [tt, fares] = await Promise.all([loadTimetable(date), loadFareTable(stationId).catch((): FareTable => ({}))]);
      if (mine !== seq) return;
      const after = isToday && !allDay ? nowMin : 0;
      const journeys = trainsBetween(tt, stationId, toId as string, after);
      if (journeys.length === 0) {
        list.replaceChildren(h('p', 'note', '沒有符合的直達車'));
      } else {
        const cards = journeys.map((j, i) => (isToday && !allDay && i === 0
          ? nextCard(j, fares, stationId, toId as string, nowMin, names)
          : trainRow(j, fares, stationId, toId as string)));
        list.replaceChildren(...cards);
        if (isToday && !allDay && journeys.length > 1) {
          cards[1].before(h('h2', 'sec-title', '再來的班次'));
        }
      }
      const book = link('去台鐵訂票', BOOKING_URL, 'btn-primary');
      foot.append(
        book,
        h('p', 'note', '敬老、愛心票請帶證件，以台鐵官網為準'),
        h('p', 'note', `資料日期 ${tt.date}`),
      );
    } catch {
      if (mine !== seq) return;
      list.replaceChildren(h('p', 'note warn', '時刻表讀取失敗，請稍後再試'));
    }
  }

  dayBtn.addEventListener('click', () => {
    allDay = !allDay;
    void refresh();
  });
  await refresh();
}

function durText(min: number): string {
  return min >= 60 ? `${Math.floor(min / 60)} 小時 ${min % 60} 分` : `${min} 分`;
}

function fareBox(label: string, value: number | undefined): HTMLElement {
  return h('div', 'fare-box', undefined,
    h('span', 'fare-label', label),
    h('span', 'fare-val', value === undefined ? '—' : `${value} 元`));
}

/** 一個時間加上方小標（R7-U3：出發、抵達各自標站名）。 */
function timeCol(label: string, time: string): HTMLElement {
  return h('div', 'nc-tcol', undefined, h('span', 'nc-tlabel', label), h('span', 'nc-tval', time));
}

function nextCard(j: Journey, fares: FareTable, fromId: string, toId: string, nowMin: number, names: { from: string; to: string }): HTMLElement {
  const fare = fareForClass(fares, fromId, toId, j.trainClass);
  return h('article', 'next-card', undefined,
    h('div', 'nc-label', '下一班'),
    h('div', 'nc-count', countdownText(j.depMin - nowMin)),
    h('div', 'nc-time', undefined,
      timeCol(`${names.from} 出發`, formatMinutes(j.depMin)),
      h('span', 'nc-arrow', '→'),
      timeCol(`${names.to} 抵達`, formatMinutes(j.arrMin))),
    h('div', 'nc-meta', `${j.typeName} ${j.trainNo} 次・${durText(j.durationMin)}`),
    h('div', 'nc-fares', undefined,
      fareBox('全票', fare?.adult),
      fareBox('敬老、愛心、孩童', fare?.child)));
}

function trainRow(j: Journey, fares: FareTable, fromId: string, toId: string): HTMLElement {
  const fare = fareForClass(fares, fromId, toId, j.trainClass);
  const f = (n: number | undefined) => (n === undefined ? '—' : `${n} 元`);
  return h('article', 'train-card', undefined,
    h('div', 'tr-time', `${formatMinutes(j.depMin)} 開 → ${formatMinutes(j.arrMin)} 到`),
    h('div', 'tr-top', undefined,
      h('span', 'tr-no', `${j.typeName} ${j.trainNo} 次`),
      h('span', 'tr-dur', durText(j.durationMin))),
    h('div', 'tr-fare', `全票 ${f(fare?.adult)}・敬老、愛心、孩童 ${f(fare?.child)}`));
}
