// 觀光巴士：台灣好行＋縣市政府路線。只放路線、服務電話、營運狀態，不放時刻票價（常變動）。
// 資料 data/curated/shuttles.json 由 scripts/research/shuttle/build.py 產生，直接打包進程式，不經資料管線。
import raw from '../../data/curated/shuttles.json';
import { REGIONS } from '../shared/regions';
import type { CoreData } from './data';
import { countLine, h, simpleHeader, stationById } from './dom';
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
  spots: string[];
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

/** 入口大卡（車站首頁、出站就逛共用）。 */
export function shuttleCard(desc: string, count: number, onClick: () => void): HTMLButtonElement {
  const card = h('button', 'group-card g-shuttle', undefined,
    h('div', 'gc-text', undefined, h('div', 'gc-title', '觀光巴士'), h('div', 'gc-desc', desc)),
    h('div', 'gc-right', undefined,
      h('div', 'gc-count', undefined, document.createTextNode(String(count)), h('span', 'gc-unit', '條')),
      h('div', 'gc-go', '查看 ›')));
  card.type = 'button';
  card.setAttribute('aria-label', `觀光巴士，${count} 條`);
  card.addEventListener('click', onClick);
  return card;
}

function routeCard(s: ShuttleNow): HTMLElement {
  const call = h('a', 'bus-call', `打電話 ${s.tel}`);
  call.href = telHref(s);
  const way = wayText(s);
  return h('li', 'bus-card', undefined,
    h('div', 'bus-tags', undefined,
      s.no ? h('span', 'bus-no', s.no) : null,
      h('span', `bus-state s-${s.state}`, STATE_LABEL[s.state])),
    h('h3', 'bus-name', s.name),
    way ? h('div', 'bus-way', way) : null,
    s.spots.length ? h('div', 'bus-spots', s.spots.join('、')) : null,
    s.note ? h('div', 'bus-note', s.note) : null,
    h('div', 'bus-by', s.ext ? `${s.by}，分機 ${s.ext}` : s.by),
    call);
}

const routeList = (list: ShuttleNow[]) => h('ul', 'bus-list', undefined, ...list.map(routeCard));
const warn = () => h('p', 'bus-warn', undefined, h('span', undefined, '班次常變動，'), h('span', undefined, '去之前先打電話確認'));

/** 某站上車的觀光巴士。 */
export function renderStationShuttles(el: HTMLElement, data: CoreData, stationId: string, go: Go): void {
  const list = stationShuttles(stationId);
  el.replaceChildren(
    simpleHeader(`${stationById(data, stationId)?.name ?? ''}站 觀光巴士`, () => go({ kind: 'station', stationId })),
    h('main', 'body g-shuttle', undefined, warn(),
      list.length ? routeList(list) : h('p', 'note', '這一站目前沒有觀光巴士')));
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
  const groups = cur.counties.map((c) => ({ c, list: here.filter((s) => s.county === c) })).filter((g) => g.list.length);
  el.replaceChildren(
    simpleHeader('觀光巴士', () => go(parentView({ kind: 'shuttles', region }, () => null))),
    h('main', 'body g-shuttle', undefined, warn(), seg,
      countLine('p', 'sec-title', `${cur.name}的路線`, here.length, all.length),
      ...groups.map((g) => h('section', 'sec', undefined, h('h2', 'sec-title', g.c), routeList(g.list)))));
}
