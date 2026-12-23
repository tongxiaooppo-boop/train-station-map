// 觀光巴士：台灣好行＋縣市政府路線。只放路線、服務電話、營運狀態，不放時刻票價（常變動）。
// 資料 data/curated/shuttles.json 由 scripts/research/shuttle/build.py 產生，直接打包進程式，不經資料管線。
import raw from '../../data/curated/shuttles.json';
import { REGIONS } from '../shared/regions';
import type { CoreData } from './data';
import { countLine, h, link, simpleHeader, stationById } from './dom';
import { TOUR_PACKS, TOUR_TEL } from './tour-packs';
import type { TourPack } from './tour-packs';
import type { Go } from './ui';
import { parentView, taipeiNow, viewToHash } from './view';
import type { ShuttleRegion } from './view';

export interface Shuttle {
  id: string;
  /** 路線編號，沒有就空字串。 */
  no: string;
  name: string;
  county: string;
  region: ShuttleRegion;
  /** 起訖站；查不到是空字串，相同表示繞一圈。 */
  from: string;
  to: string;
  /** 沿途景點：最想去的排前面，不是行車順序。 */
  spots: string[];
  /** 景點 → 下車站說明；站名和景點名不同、而且官網寫得清楚才有。 */
  off?: Record<string, string>;
  /** 可以上車的台鐵站 id。 */
  stations: string[];
  by: string;
  tel: string;
  /** 分機。 */
  ext?: string;
  /** run 營運中、holiday 只有假日開、book 要先預約、ask 查不到現在有沒有開。 */
  status: 'run' | 'holiday' | 'book' | 'ask';
  note: string;
  brand: string;
  /** 停駛到這天（含）。 */
  until?: string;
  /** 每年停駛的月份。 */
  offMonths?: number[];
  /** 季節路線開到這天（含），過了就不顯示。 */
  runTo?: string;
}

export type ShuttleState = Shuttle['status'] | 'stop';
export type ShuttleNow = Shuttle & { state: ShuttleState };

export const SHUTTLES = raw as Shuttle[];

/** 入口與頁面名稱。不叫「觀光巴士」：會和旅行社的「台灣觀光巴士」套裝行程混淆。 */
const TITLE = '台灣好行・觀光公車';
const HAOXING = '台灣好行';

const STATE_LABEL: Record<ShuttleState, string> = { run: '營運中', holiday: '假日才開', book: '要先預約', ask: '先問有沒有開', stop: '停駛中' };
const SHUTTLE_REGIONS: { id: ShuttleRegion; name: string; counties: string[] }[] = [
  ...REGIONS,
  { id: 'island', name: '離島', counties: ['澎湖縣', '金門縣', '連江縣'] },
];

/** 依日期（YYYY-MM-DD）算出現在的狀態：過季的拿掉；停駛期過了，停駛說明也拿掉。 */
export function visibleShuttles(today = taipeiNow().date, list: Shuttle[] = SHUTTLES): ShuttleNow[] {
  return list.filter((s) => !s.runTo || today <= s.runTo).map((s) => {
    const stopped = (!!s.until && today <= s.until) || !!s.offMonths?.includes(Number(today.slice(5, 7)));
    return { ...s, state: stopped ? 'stop' : s.status, note: s.until && !stopped ? '' : s.note };
  });
}

/** 在某站上車的路線，停駛的排最後。 */
export function stationShuttles(stationId: string, today?: string, list?: Shuttle[]): ShuttleNow[] {
  return visibleShuttles(today, list)
    .filter((s) => s.stations.includes(stationId))
    .sort((a, b) => Number(a.state === 'stop') - Number(b.state === 'stop'));
}

/** 撥號連結：分機用逗號（撥通後停一下再送）。 */
export function telHref(s: Pick<Shuttle, 'tel' | 'ext'>): string {
  return `tel:${s.tel.replace(/\D/g, '')}${s.ext ? `,${s.ext}` : ''}`;
}

/** 起訖文字；都查不到回 ''。 */
export function wayText(s: Pick<Shuttle, 'from' | 'to'>): string {
  if (!s.from) return '';
  return s.from === s.to ? `${s.from}上車，繞一圈回來` : s.to ? `${s.from} → ${s.to}` : `${s.from}上車`;
}

/** 車站卡的說明：路線名稱去掉支線尾巴，最多三個。 */
export function namesText(list: Pick<Shuttle, 'name'>[]): string {
  const names = [...new Set(list.map((s) => s.name.replace(/[-－(（].*$/, '')))];
  return names.slice(0, 3).join('、') + (names.length > 3 ? '等' : '');
}

/** 入口卡（車站首頁、出站就逛共用）。small：出站就逛用小字，不要比站名大。 */
export function shuttleCard(desc: string, count: number, onClick: () => void, small = false): HTMLButtonElement {
  const card = h('button', `group-card g-shuttle${small ? ' gc-small' : ''}`, undefined,
    h('div', 'gc-text', undefined, h('div', 'gc-title', TITLE), h('div', 'gc-desc', desc)),
    h('div', 'gc-right', undefined,
      h('div', 'gc-count', undefined, document.createTextNode(String(count)), h('span', 'gc-unit', '條')),
      h('div', 'gc-go', '查看 ›')));
  card.type = 'button';
  card.setAttribute('aria-label', `${TITLE}，${count} 條`);
  card.addEventListener('click', onClick);
  return card;
}

/** 景點這個數以下全列；超過的先列 SPOTS_SHOWN 個，其餘按了才展開。 */
const SPOTS_ALL = 5;
const SPOTS_SHOWN = 3;

function spotLines(s: ShuttleNow): HTMLElement[] {
  if (s.spots.length === 0) return [];
  if (s.spots.length <= SPOTS_ALL) return [h('div', 'bus-spots', s.spots.join('、'))];
  const short = h('div', 'bus-spots', s.spots.slice(0, SPOTS_SHOWN).join('、'));
  const full = h('ul', 'bus-all', undefined, ...s.spots.map((x) => h('li', undefined, undefined,
    h('span', 'bus-all-name', x), s.off?.[x] ? h('span', 'bus-all-off', s.off[x]) : null)));
  const btn = h('button', 'bus-more');
  btn.type = 'button';
  const set = (open: boolean) => {
    short.hidden = open;
    full.hidden = !open;
    btn.textContent = open ? '收起來' : `看全部 ${s.spots.length} 個景點`;
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.addEventListener('click', () => set(full.hidden));
  set(false);
  return [short, full, btn];
}

function routeCard(s: ShuttleNow): HTMLElement {
  const call = h('a', 'bus-call', `打電話 ${s.tel}`);
  call.href = telHref(s);
  const way = wayText(s);
  return h('li', 'bus-card', undefined,
    h('div', 'bus-tags', undefined,
      s.no ? h('span', 'bus-no', `公車 ${s.no}`) : null,
      h('span', 'bus-brand', s.brand),
      h('span', `bus-state s-${s.state}`, STATE_LABEL[s.state])),
    h('h3', 'bus-name', s.name),
    way ? h('div', 'bus-way', way) : null,
    ...spotLines(s),
    s.note ? h('div', 'bus-note', s.note) : null,
    h('div', 'bus-by', s.ext ? `${s.by}，分機 ${s.ext}` : s.by),
    call);
}

const routeList = (list: ShuttleNow[]) => h('ul', 'bus-list', undefined, ...list.map(routeCard));

/** 分兩段：台灣好行在前，縣市政府自己辦的在後；body 決定段落裡怎麼排。 */
function brandSections(list: ShuttleNow[], body: (part: ShuttleNow[]) => HTMLElement[]): HTMLElement[] {
  return [
    { name: HAOXING, part: list.filter((s) => s.brand === HAOXING) },
    { name: '縣市觀光公車', part: list.filter((s) => s.brand !== HAOXING) },
  ].filter((x) => x.part.length).map((x) => h('section', 'bus-sec', undefined,
    h('h2', 'bus-sec-title', undefined, h('span', undefined, x.name), h('span', 'bus-sec-n', `${x.part.length} 條`)),
    ...body(x.part)));
}

function tourCard(t: TourPack): HTMLElement {
  const book = link('看行程與預約', t.url, 'bus-call');
  book.setAttribute('aria-label', `${t.name}，看行程與預約（開新分頁）`);
  const tel = h('a', 'bus-tel', TOUR_TEL);
  tel.href = telHref({ tel: TOUR_TEL });
  return h('li', 'bus-card', undefined,
    h('div', 'bus-tags', undefined, h('span', 'bus-brand', 'FunTOUR'), h('span', 'bus-state s-book', STATE_LABEL.book)),
    h('h3', 'bus-name', t.name),
    h('div', 'bus-way', t.board),
    h('div', 'bus-spots', t.spots.join(' → ')),
    t.days ? h('div', 'bus-way', `開的日子：${t.days}`) : null,
    t.note ? h('div', 'bus-note', t.note) : null,
    h('div', 'bus-by', undefined, document.createTextNode('客服電話 '), tel),
    book);
}

/** 一日遊套票：放頁面最下面，沒有就不出現。 */
function tourSection(list: TourPack[]): HTMLElement | null {
  if (list.length === 0) return null;
  return h('section', 'bus-sec', undefined,
    h('h2', 'bus-sec-title', undefined, h('span', undefined, '一日遊套票'), h('span', 'bus-sec-n', `${list.length} 條`)),
    h('p', 'bus-way', '要付費，最晚前一天上午訂，一人也行'),
    h('ul', 'bus-list', undefined, ...list.map(tourCard)));
}

const warn = () => h('p', 'bus-warn', undefined, h('span', undefined, '班次常變動，'), h('span', undefined, '去之前先打電話確認。'), h('span', undefined, '等車看公車號碼'));

/** 某站上車的觀光巴士。 */
export function renderStationShuttles(el: HTMLElement, data: CoreData, stationId: string, go: Go): void {
  const list = stationShuttles(stationId);
  el.replaceChildren(
    simpleHeader(TITLE, () => go({ kind: 'station', stationId }), { sub: `在${stationById(data, stationId)?.name ?? ''}站上車` }),
    h('main', 'body g-shuttle', undefined, warn(),
      ...(list.length ? brandSections(list, (p) => [routeList(p)]) : [h('p', 'note', '這一站目前沒有路線')]),
      tourSection(TOUR_PACKS.filter((t) => t.stationId === stationId))));
}

/** 全台觀光巴士：分區分頁，按縣市列。 */
export function renderShuttles(el: HTMLElement, region: ShuttleRegion, go: Go): void {
  const all = visibleShuttles();
  const here = all.filter((s) => s.region === region);
  const cur = SHUTTLE_REGIONS.find((r) => r.id === region)!;
  const seg = h('div', 'seg4 seg5', undefined, ...SHUTTLE_REGIONS.map((r) => {
    const b = h('button', r.id === region ? 'seg-btn on' : 'seg-btn', r.name);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (r.id !== region) location.replace(viewToHash({ kind: 'shuttles', region: r.id }));
    });
    return b;
  }));
  const byCounty = (part: ShuttleNow[]) => cur.counties.map((c) => ({ c, list: part.filter((s) => s.county === c) })).filter((g) => g.list.length)
    .map((g) => h('section', 'sec', undefined, h('h3', 'sec-title bus-county', g.c), routeList(g.list)));
  el.replaceChildren(
    simpleHeader(TITLE, () => go(parentView({ kind: 'shuttles', region }, () => null))),
    h('main', 'body g-shuttle', undefined, warn(), seg,
      countLine('p', 'sec-title', `${cur.name}的路線`, here.length, all.length),
      ...brandSections(here, byCounty),
      tourSection(TOUR_PACKS.filter((t) => t.region === region))));
}
