// 直達車查詢（介面見 ./ui.ts）。
import { regionOfStation } from '../shared/regions';
import { fareForClass } from '../shared/fare';
import { formatMinutes, trainsBetween } from '../shared/timetable';
import { splitStation, transferTrips } from '../shared/transfer';
import type { TransferTrip } from '../shared/transfer';
import type { FareTable, Journey, Timetable } from '../shared/types';
import type { CoreData } from './data';
import { loadFareTable, loadTimetable } from './data';
import { nearestStations } from '../shared/nearby';
import { h, link, simpleHeader, stationById } from './dom';
import { metroTransfer, modeTabs, traTags } from './metro';
import { getHome, getPosition, setHome } from './near';
import { stationBrowser } from './search';
import type { Go } from './ui';
import { DEALS_CHECKED, TRA_URL, activeDeals } from './deals';
import { LUCKY, LUCKY_SRC } from './lucky';
import { countdownText, dayLabel, taipeiNow, timetableUpdatedText, viewToHash } from './view';
import type { View } from './view';

export const LAST_ROUTE_KEY = 'train.lastRoute' as const;
const BOOKING_URL = 'https://www.railway.gov.tw/tra-tip-web/tip';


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

/** 台鐵優惠：收合的一塊，點開才看；促銷寫期間，剩 30 天內標「剩幾天」。 */
function dealsBlock(): HTMLElement {
  const items = activeDeals(taipeiNow().date).map((d) => h('li', 'deal', undefined,
    h('div', 'deal-name', d.name),
    h('div', 'deal-price', d.price),
    h('p', 'note', d.note),
    d.period ? h('p', 'deal-period', `優惠期間：${d.period}${d.daysLeft !== undefined && d.daysLeft <= 30 ? `（剩 ${d.daysLeft} 天）` : ''}`) : null));
  const box = h('details', 'deals', undefined, h('summary', 'deals-title', '台鐵優惠'), h('ul', 'deal-list', undefined, ...items),
    h('p', 'note', `${DEALS_CHECKED.replace(/-/g, '/')} 整理，以台鐵公告為準`), link('台鐵官網', TRA_URL));
  return box;
}

/** 吉祥車票：兩個站名連起來是吉祥話；點「查這段車」直接查。收合的一塊。 */
function luckyBlock(go: Go): HTMLElement {
  const items = LUCKY.map((t) => {
    const b = h('button', 'lucky-go', '查這段車');
    b.type = 'button';
    b.addEventListener('click', () => go({ kind: 'train', stationId: t.fromId, toId: t.toId }));
    return h('li', 'lucky', undefined,
      h('div', 'lucky-text', undefined, h('div', 'lucky-words', t.words), h('div', 'lucky-route', `${t.from} → ${t.to}`), h('p', 'note', t.note)), b);
  });
  return h('details', 'deals', undefined, h('summary', 'deals-title', '吉祥車票'),
    h('p', 'note', '兩個站名連起來是吉祥話，買一張留作紀念或送人。'),
    h('ul', 'deal-list', undefined, ...items), link('資料來源（維基百科）', LUCKY_SRC));
}

export function renderTrainStart(el: HTMLElement, data: CoreData, go: Go, fromHint?: string, toHint?: string): void {
  const last = readLastRoute(data);
  // C13：網址帶出發站（車站頁按「查車次」）時以它為準，localStorage 被擋也不會變空白。
  const hinted = fromHint && stationById(data, fromHint) ? fromHint : undefined;
  // 一日遊帶目的站：出發站沿用上次的（和目的站相同就清空）。
  const hintedTo = toHint && stationById(data, toHint) ? toHint : undefined;
  let from = hinted ?? last?.from ?? '';
  let to = hintedTo ?? (hinted && last?.from !== hinted ? '' : last?.to ?? '');
  if (hintedTo && !hinted && from === hintedTo) from = '';

  const body = h('main', 'body train-start');
  el.replaceChildren(simpleHeader('查火車', () => go({ kind: 'overview' }), { sub: timetableUpdatedText(data.meta) || undefined }), body);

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
    const btn = h('button', open === which || (open === 'home' && which === 'from') ? 'ts-btn ts-open' : 'ts-btn');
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
      const guide = which === 'home' ? '先選家裡的車站（只存在這支手機）：點地區、縣市或支線、站名，或在最下面打站名'
        : which === 'from' ? '先選出發站：點地區、縣市或支線、站名，或在最下面打站名' : '再選目的站：點地區、縣市或支線、站名，或在最下面打站名';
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
        }, (near && regionOfStation(near)) || undefined, traTags, true)));
    }
    if (from && to && from !== to) {
      const go2 = h('button', 'btn-primary', '查車次');
      go2.type = 'button';
      go2.addEventListener('click', () => go({ kind: 'train', stationId: from, toId: to }));
      nodes.push(go2);
    } else {
      nodes.push(h('p', 'note', '選好出發站和目的站，就能看下一班車'));
    }
    nodes.push(dealsBlock(), luckyBlock(go));
    body.replaceChildren(modeTabs('tra', go), ...nodes);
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

  const header = simpleHeader('查火車', () => go({ kind: 'trainStart' }), { sub: timetableUpdatedText(data.meta) || undefined });
  const results = h('div', 'results');
  const body = h('main', 'body', undefined, results);
  el.replaceChildren(header, body);

  if (!toId) {
    // 從車站頁、清單頁按「查車次」：以這站為出發站，直接進查火車選目的站（不留這一頁的歷史）
    saveLastRoute(stationId, '');
    location.replace(viewToHash({ kind: 'trainStart', from: stationId }));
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
  results.append(modeTabs('tra', go), routeBox);

  const names = { from: from?.name ?? stationId, to: to.name };
  const dates = data.meta.timetableDates;
  if (dates.length === 0) {
    results.append(h('p', 'note warn', '目前沒有時刻表資料'));
    return;
  }

  const today = taipeiNow().date;
  // C04：缺今天時不預選過去的日期——有未來日期選最近的一天；全部都是過去的日期＝資料過期，選最新一天並明示。
  const future = dates.filter((d) => d > today);
  let date = dates.includes(today) ? today : future[0] ?? dates[dates.length - 1];
  const stale = !dates.includes(today) && future.length === 0;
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
  if (stale) {
    results.append(h('p', 'note warn', `時刻表資料過期（最新到 ${dates[dates.length - 1]}），請以台鐵官網為準`));
  } else if (!dates.includes(today)) {
    results.append(h('p', 'note warn', '沒有今天的時刻表資料，以下是其他日期'));
  }
  const xfer = metroTransfer(data, toId, go);
  results.append(dayRow, dayBtn, list, foot);

  /** 沒有直達車時的畫面：換 1 次車的走法、今天沒車了、要換 2 次車、完全到不了。 */
  function transferView(tt: Timetable, after: number, hadDirect: boolean): HTMLElement[] {
    const to2 = toId as string;
    const nm = (id: string) => stationById(data, id)?.name ?? id;
    const trips = transferTrips(tt, stationId, to2, after, 3);
    if (trips.length > 0) {
      const out: HTMLElement[] = [
        h('p', 'note warn', hadDirect ? '直達車已經開走了，以下是換 1 次車的走法' : '沒有直達車，以下是換 1 次車的走法'),
        transferCard(trips[0], true, nm)];
      if (trips.length > 1) out.push(h('h2', 'sec-title', '再來的走法'), ...trips.slice(1).map((t) => transferCard(t, false, nm)));
      return out;
    }
    if (!hadDirect) {
      const whole = transferTrips(tt, stationId, to2, 0, Infinity);
      if (whole.length > 0) {
        const last = whole.reduce((a, b) => (b.depMin > a.depMin ? b : a));
        const card = h('article', 'next-card', undefined,
          h('div', 'tr-time xf-big', '今天已經沒有可以接上的車'),
          h('div', 'xf-text', `最後一組 ${formatMinutes(last.depMin)} 從${nm(stationId)}開，在${nm(last.viaId)}換車，已經開走了。`));
        const nextDate = dates.find((d) => d > date);
        if (nextDate) {
          const slot = h('div', 'xf-next');
          card.append(slot);
          void loadTimetable(nextDate).then((tt2) => {
            const t = transferTrips(tt2, stationId, to2, 0, 1)[0];
            if (!t) return;
            slot.append(h('div', 'xf-text', undefined, h('span', undefined, '明天最早 '), h('b', undefined, formatMinutes(t.depMin)),
              h('span', undefined, ` 開，${nm(t.viaId)}換車，${formatMinutes(t.arrMin)} 到${nm(to2)}。`)));
            const b = h('button', 'btn-primary', '看明天的車');
            b.type = 'button';
            b.addEventListener('click', () => { date = nextDate; allDay = false; void refresh(); });
            slot.append(b);
          }).catch(() => { /* 下一天讀不到就不寫 */ });
        }
        return [card];
      }
    }
    const split = splitStation(tt, stationId, to2);
    if (split) {
      const segBtn = (text: string, from2: string, toId2: string) => {
        const b = h('button', 'btn-primary xf-split', text);
        b.type = 'button';
        b.addEventListener('click', () => go({ kind: 'train', stationId: from2, toId: toId2 }));
        return b;
      };
      return [h('article', 'next-card', undefined,
        h('div', 'tr-time xf-big', '要換 2 次車才到得了'),
        h('div', 'xf-text', '這個 App 只幫你找換 1 次的走法。請分兩段查：'),
        segBtn(`① ${nm(stationId)} → ${nm(split)}`, stationId, split),
        segBtn(`② ${nm(split)} → ${nm(to2)}`, split, to2),
        h('p', 'note', `第 1 段查到幾點到${nm(split)}，第 2 段就從那個時間之後找。`))];
    }
    return [h('p', 'note', hadDirect ? '沒有符合的直達車' : '這兩站今天沒有車可以到（換 1 次車也到不了）')];
  }

  /** quiet：定時重繪（C06）時不先清成「讀取中…」，避免畫面閃。 */
  async function refresh(quiet = false): Promise<void> {
    const mine = ++seq;
    const nowMin = taipeiNow().min;
    const isToday = date === today;
    dayBtn.textContent = allDay ? '只看現在起' : '看全天';
    dayBtn.hidden = !isToday;
    for (const { d, b } of quickBtns) b.classList.toggle('on', d === date);
    if (!quick.includes(date)) dateSel.value = date;
    if (!quiet) {
      list.replaceChildren(h('p', 'note', '讀取中…'));
      foot.replaceChildren();
    }
    try {
      const [tt, fares] = await Promise.all([loadTimetable(date), loadFareTable(stationId).catch((): FareTable => ({}))]);
      if (mine !== seq) return;
      const after = isToday && !allDay ? nowMin : 0;
      const journeys = trainsBetween(tt, stationId, toId as string, after);
      if (journeys.length === 0) {
        const allDirect = trainsBetween(tt, stationId, toId as string, 0);
        list.replaceChildren(...transferView(tt, after, allDirect.length > 0));
        const first = list.querySelector('.next-card.xf');
        if (first && xfer) first.after(xfer);
      } else {
        const cards = journeys.map((j, i) => (isToday && !allDay && i === 0
          ? nextCard(j, fares, stationId, toId as string, nowMin, names)
          : trainRow(j, fares, stationId, toId as string)));
        list.replaceChildren(...cards);
        if (isToday && !allDay && journeys.length > 1) {
          cards[1].before(h('h2', 'sec-title', '再來的班次'));
        }
        // 到站可轉捷運：有「下一班」就接在它下面，不然放清單最前面，免得被一長串班次壓到看不見
        if (xfer) { if (isToday && !allDay) cards[0].after(xfer); else list.prepend(xfer); }
      }
      const book = link('去台鐵訂票', BOOKING_URL, 'btn-primary');
      foot.replaceChildren(
        book,
        h('p', 'note', '敬老、愛心票請帶證件，以台鐵官網為準'),
        h('p', 'note', `資料日期 ${tt.date}`),
        dealsBlock(),
        luckyBlock(go),
      );
    } catch {
      if (mine !== seq) return;
      // 沒網路時時刻表讀不到，但票價可能已經下載過（offline.ts），還是列出來。
      const fare = (await loadFareTable(stationId).catch((): FareTable => ({})))[toId as string];
      if (mine !== seq) return;
      const offline = !navigator.onLine;
      list.replaceChildren(h('p', 'note warn', offline ? '沒有網路，看不到火車時刻' : '時刻表讀取失敗，請稍後再試'),
        ...(fare ? FARE_NAMES.filter(([k]) => fare[k]).map(([k, name]) => h('article', 'train-card', undefined,
          h('div', 'tr-no', name),
          h('div', 'tr-fare', `全票 ${fare[k]?.adult ?? '—'} 元・敬老、愛心、孩童 ${fare[k]?.child ?? '—'} 元`))) : []));
      foot.replaceChildren();
    }
  }

  dayBtn.addEventListener('click', () => {
    allDay = !allDay;
    void refresh();
  });
  await refresh();

  // C06：看今天「現在起」的班次時，頁面可見就每分鐘重新篩選，倒數與已開走的車才會更新；離開這頁（元素被換掉）就停。
  const live = () => date === today && !allDay && document.visibilityState === 'visible';
  const onVisible = () => { if (results.isConnected && live()) void refresh(true); };
  const timer = window.setInterval(() => {
    if (!results.isConnected) {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      return;
    }
    if (live()) void refresh(true);
  }, 60_000);
  document.addEventListener('visibilitychange', onVisible);
}

const FARE_NAMES = [['tze', '自強'], ['chu', '莒光'], ['local', '區間']] as const;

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

/** 換 1 次車的一組走法（樣子照模擬圖）。 */
function transferCard(t: TransferTrip, first: boolean, nm: (id: string) => string): HTMLElement {
  const [l0, l1] = t.legs;
  const toId = l1.toId;
  return h('article', first ? 'next-card xf' : 'train-card xf', undefined,
    first ? h('div', 'nc-label', '最快的換車走法') : null,
    h('div', 'tr-time', `${formatMinutes(t.depMin)} 開 → ${formatMinutes(t.arrMin)} 到`),
    h('div', 'tr-top', undefined, h('span', undefined, '換 1 次車'), h('span', 'tr-dur', `共 ${durText(t.durationMin)}`)),
    h('div', 'xf-strip', undefined,
      h('div', 'xf-stop', undefined, h('b', undefined, nm(l0.fromId)), h('span', undefined, ` ${formatMinutes(l0.depMin)} 開`),
        h('div', 'xf-ride', `坐 ${l0.typeName} ${l0.trainNo} 次`)),
      h('div', 'xf-stop xf-via', undefined, h('b', undefined, nm(t.viaId)), h('span', undefined, ` ${formatMinutes(l0.arrMin)} 到，換車`),
        h('div', 'xf-wait', `等 ${t.waitMin} 分，${formatMinutes(l1.depMin)} 開`),
        h('div', 'xf-ride', `坐 ${l1.typeName} ${l1.trainNo} 次`)),
      h('div', 'xf-stop xf-end', undefined, h('b', undefined, nm(toId)), h('span', undefined, ` ${formatMinutes(t.arrMin)} 到`))));
}
