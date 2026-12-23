// 一日遊：路線清單（#/trips）與單條路線（#/trip/{id}）。資料在 ./trips.ts。
import { placeUrl } from '../shared/gmaps';
import { REGIONS, regionOfStation } from '../shared/regions';
import type { RegionId } from '../shared/regions';
import type { CoreData } from './data';
import { countLine, h, link, simpleHeader, stationById } from './dom';
import { getHome } from './near';
import { offlineBlock } from './offline';
import { metroButton } from './metro';
import { calendarButton } from './calendar';
import { guideBlock } from './trip-guide';
import { TRIPS, seasonGroups } from './trips';
import type { Trip } from './trips';
import type { Go } from './ui';
import { DEFAULT_REGION, viewToHash } from './view';
import type { View } from './view';

function sceneImg(trip: Trip, n: number, cls: string): HTMLImageElement {
  const img = h('img', cls);
  img.alt = '';
  img.loading = 'lazy';
  img.src = `${import.meta.env.BASE_URL}trips/${trip.id}-${n}.webp`;
  return img;
}

function button(cls: string, text: string | undefined, onClick: () => void, ...children: (Node | null)[]): HTMLButtonElement {
  const b = h('button', cls, text, ...children);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** 卡片上的封面圖；有花季的路線在左上角蓋一顆小章，只寫花名（月份寫在「花季」分頁；只放卡片，行程頁裡不放）。 */
function cardThumb(trip: Trip): HTMLElement {
  if (!trip.season) return sceneImg(trip, trip.cover, 'trip-thumb');
  return h('div', 'trip-thumb trip-cover', undefined, sceneImg(trip, trip.cover, 'trip-cover-img'), h('div', 'trip-seal', undefined, ...trip.season.name.split('・').map((n) => h('span', undefined, n))));
}

/** 路線卡（清單頁、車站頁共用）。 */
export function tripCard(data: CoreData, trip: Trip, go: Go): HTMLButtonElement {
  const st = stationById(data, trip.goId ?? trip.stationId);
  return button('trip-card', undefined, () => go({ kind: 'trip', tripId: trip.id }),
    cardThumb(trip),
    h('div', 'trip-card-text', undefined,
      h('div', 'trip-card-title', trip.title),
      h('div', 'trip-card-sub', trip.sub),
      h('div', 'trip-card-sub', `${st?.name ?? ''}站出發`)));
}

/** 清單：分區分頁（同 hub.ts），區內依縣市分組；最後一格「花季」列有花季章的路線。 */
export function renderTrips(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'trips' }>, go: Go): void {
  const cur = v.region ?? DEFAULT_REGION;
  const tabs = [...REGIONS.map((r) => ({ id: r.id as string, name: r.name })), { id: 'season', name: '花季' }];
  const seg = h('div', 'seg4 seg5', undefined, ...tabs.map((t) =>
    button(t.id === cur ? 'seg-btn on' : 'seg-btn', t.name, () => {
      if (t.id !== cur) location.replace(viewToHash({ kind: 'trips', region: t.id as RegionId | 'season' }));
    })));
  const countyOf = (t: Trip) => stationById(data, t.stationId)?.county?.replace(/台/g, '臺') ?? '';
  const region = REGIONS.find((r) => r.id === cur) ?? REGIONS[0];
  const shown = TRIPS.filter((t) => cur === 'season' ? t.season : region.counties.includes(countyOf(t))).length;
  const body = h('main', 'body', undefined, countLine('p', 'st-scope', '挑一條，照著走，傍晚就回家', shown, TRIPS.length), seg);
  if (cur === 'season') {
    for (const g of seasonGroups(new Date().getMonth() + 1)) {
      body.append(h('section', 'sec', undefined, h('h2', 'sec-title trip-county', `${g.name.replace(/・/g, '、')}　${g.months}`), ...g.trips.map((t) => tripCard(data, t, go))));
    }
    body.append(h('p', 'note', '花開得早晚每年不同，出發前先看最近的照片。'), offlineBlock() ?? '');
    el.replaceChildren(simpleHeader('一日遊', () => go({ kind: 'overview' }), { beside: calendarButton(go) }), body);
    return;
  }
  for (const county of region.counties) {
    const list = TRIPS.filter((t) => countyOf(t) === county);
    if (list.length === 0) continue;
    body.append(h('section', 'sec', undefined, h('h2', 'sec-title trip-county', county), ...list.map((t) => tripCard(data, t, go))));
  }
  body.append(h('p', 'note', '路線會慢慢增加。'), offlineBlock() ?? '');
  el.replaceChildren(simpleHeader('一日遊', () => go({ kind: 'overview' }), { beside: calendarButton(go) }), body);
}

export function renderTrip(el: HTMLElement, data: CoreData, trip: Trip, go: Go): void {
  const st = stationById(data, trip.stationId);
  const stName = st?.name ?? '';
  const region = (st && regionOfStation(st)) ?? undefined;
  // 設過「家」就直接列班次；沒設（或家就在這站）就到查火車頁，先填好這一站。
  const home = getHome(data);
  const goId = trip.goId ?? trip.stationId;
  const homeId = home && home !== goId ? home : null;
  const backId = trip.backId ?? trip.stationId;
  const backHome = home && home !== backId ? home : null;

  /** 這個位置要搭捷運時的按鈕（見 Trip.metro）。 */
  const ride = (where: string) => {
    const m = trip.metro?.find((x) => x[0] === where);
    return m ? metroButton(m[1], m[2], go) : null;
  };
  const stops = trip.stops.map((s, i) => h('li', i % 2 === 0 ? 'trip-stop' : 'trip-stop flip', undefined,
    sceneImg(trip, i + 1, 'trip-scene'),
    h('div', 'trip-text', undefined,
      h('div', 'trip-time', s.time),
      h('h2', 'trip-name', s.name),
      h('p', 'trip-note', s.note),
      s.q ? mapLink(s.name, s.q) : null,
      ride(`s${i}`)),
    s.picks ? h('ul', 'trip-picks', undefined, ...s.picks.map((p) => h('li', 'trip-pick', undefined,
      h('div', 'trip-pick-text', undefined, h('div', 'trip-pick-name', p.name), h('div', 'trip-note', p.note)),
      mapLink(p.name, p.q)))) : null));

  const [y, m, d] = trip.checkedOn.split('-').map(Number);
  el.replaceChildren(
    simpleHeader(trip.title, () => go({ kind: 'trips', region }), { sub: trip.sub }),
    h('main', 'body', undefined,
      h('p', 'trip-avoid', trip.avoid),
      button('btn-primary', `查去${stationById(data, goId)?.name ?? stName}的火車`, () => go(homeId
        ? { kind: 'train', stationId: homeId, toId: goId }
        : { kind: 'trainStart', to: goId })),
      h('ol', 'trip-route', undefined, ...stops, h('li', 'trip-back', trip.back, ride('back'))),
      button('btn-primary', backHome ? '查回家的火車' : '查回程的火車', () => go(backHome
        ? { kind: 'train', stationId: backId, toId: backHome }
        : { kind: 'trainStart', from: backId })),
      h('section', 'sec', undefined,
        h('h2', 'sec-title', '出發前先看'),
        h('ul', 'trip-tips', undefined, ...trip.tips.map((t, i) => h('li', undefined, t, ride(`t${i}`))))),
      button('btn-primary btn-light', `看${stName}站附近`, () => go({ kind: 'station', stationId: trip.stationId })),
      guideBlock(trip),
      h('p', 'note', '行程時間是建議，可以自己調整。'),
      h('p', 'trip-date', `${y}/${m}/${d} 的資料，出發前請再確認`)));
}

function mapLink(name: string, q: string): HTMLAnchorElement {
  const a = link('地圖', placeUrl({ lat: 0, lng: 0, name, q }), 'trip-map');
  a.setAttribute('aria-label', `在 Google 地圖看${name}`);
  return a;
}
