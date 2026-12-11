// 一日遊：路線清單（#/trips）與單條路線（#/trip/{id}）。資料在 ./trips.ts。
import { placeUrl } from '../shared/gmaps';
import { REGIONS, regionOfStation } from '../shared/regions';
import type { CoreData } from './data';
import { h, link, simpleHeader, stationById } from './dom';
import { getHome } from './near';
import { TRIPS } from './trips';
import type { Trip } from './trips';
import type { Go } from './ui';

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

/** 路線卡（清單頁、車站頁共用）。 */
export function tripCard(data: CoreData, trip: Trip, go: Go): HTMLButtonElement {
  const st = stationById(data, trip.stationId);
  return button('trip-card', undefined, () => go({ kind: 'trip', tripId: trip.id }),
    sceneImg(trip, trip.cover, 'trip-thumb'),
    h('div', 'trip-card-text', undefined,
      h('div', 'trip-card-title', `${trip.title}一日遊`),
      h('div', 'trip-card-sub', trip.sub),
      h('div', 'trip-card-sub', `${st?.name ?? ''}站出發`),
      h('div', 'trip-card-go', '看行程 ›')));
}

export function renderTrips(el: HTMLElement, data: CoreData, go: Go): void {
  const body = h('main', 'body', undefined, h('p', 'st-scope', '挑一條，照著走，傍晚就回家'));
  for (const r of REGIONS) {
    const list = TRIPS.filter((t) => {
      const st = stationById(data, t.stationId);
      return st && regionOfStation(st) === r.id;
    });
    if (list.length === 0) continue;
    body.append(h('section', 'sec', undefined, h('h2', 'sec-title', r.name), ...list.map((t) => tripCard(data, t, go))));
  }
  body.append(h('p', 'note', '路線會慢慢增加。'));
  el.replaceChildren(simpleHeader('一日遊', () => go({ kind: 'overview' })), body);
}

export function renderTrip(el: HTMLElement, data: CoreData, trip: Trip, go: Go): void {
  const stName = stationById(data, trip.stationId)?.name ?? '';
  // 設過「家」就直接列班次；沒設（或家就在這站）就到查火車頁，先填好這一站。
  const home = getHome(data);
  const homeId = home && home !== trip.stationId ? home : null;
  const backId = trip.backId ?? trip.stationId;
  const backHome = home && home !== backId ? home : null;

  const stops = trip.stops.map((s, i) => h('li', i % 2 === 0 ? 'trip-stop' : 'trip-stop flip', undefined,
    sceneImg(trip, i + 1, 'trip-scene'),
    h('div', 'trip-text', undefined,
      h('div', 'trip-time', s.time),
      h('h2', 'trip-name', s.name),
      h('p', 'trip-note', s.note),
      s.q ? mapLink(s.name, s.q) : null)));

  const [y, m, d] = trip.checkedOn.split('-').map(Number);
  el.replaceChildren(
    simpleHeader(`${trip.title}一日遊`, () => go({ kind: 'trips' }), { sub: trip.sub }),
    h('main', 'body', undefined,
      h('p', 'trip-avoid', trip.avoid),
      h('p', 'trip-date', `${y}/${m}/${d} 的資料，出發前請再確認`),
      button('btn-primary', `查去${stName}的火車`, () => go(homeId
        ? { kind: 'train', stationId: homeId, toId: trip.stationId }
        : { kind: 'trainStart', to: trip.stationId })),
      h('ol', 'trip-route', undefined, ...stops, h('li', 'trip-back', trip.back)),
      button('btn-primary', backHome ? '查回家的火車' : '查回程的火車', () => go(backHome
        ? { kind: 'train', stationId: backId, toId: backHome }
        : { kind: 'trainStart', from: backId })),
      h('section', 'sec', undefined,
        h('h2', 'sec-title', '出發前先看'),
        h('ul', 'trip-tips', undefined, ...trip.tips.map((t) => h('li', undefined, t)))),
      button('btn-primary btn-light', `看${stName}站附近`, () => go({ kind: 'station', stationId: trip.stationId })),
      h('p', 'note', '行程時間是建議，可以自己調整。')));
}

function mapLink(name: string, q: string): HTMLAnchorElement {
  const a = link('地圖', placeUrl({ lat: 0, lng: 0, name, q }), 'trip-map');
  a.setAttribute('aria-label', `在 Google 地圖看${name}`);
  return a;
}
