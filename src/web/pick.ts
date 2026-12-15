// 選車站：搜尋、分區分頁、依路線的站名按鈕、全台小地圖（介面見 ./ui.ts）。
import L from 'leaflet';
import { REGIONS, regionOfStation } from '../shared/regions';
import type { RegionId } from '../shared/regions';
import type { CoreData } from './data';
import { h, simpleHeader } from './dom';
import { stationsByLine } from './rank';
import { stationPicker } from './search';
import type { Go } from './ui';
import { viewToHash } from './view';
import type { View } from './view';

let pickMap: L.Map | null = null;

/** 移除 pick 的 Leaflet 實例（沒有就不動）。 */
export function disposePickMap(): void {
  pickMap?.remove();
  pickMap = null;
}

// 小地圖上分區按鈕的位置（北部右上、中部左中、南部左下、東部右中）。
const REGION_POS: Record<RegionId, string> = {
  north: 'top: 10px; right: 10px;',
  central: 'top: 42%; left: 10px;',
  south: 'bottom: 10px; left: 10px;',
  east: 'top: 50%; right: 10px;',
};

export function renderPick(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'pick' }>, go: Go): void {
  const switchRegion = (region: RegionId) => {
    if (region === v.region) return;
    location.replace(viewToHash({ kind: 'pick', region })); // 不留歷史；hashchange 會重畫
  };

  const picker = stationPicker(data, '輸入站名，例：花蓮', (st) => go({ kind: 'station', stationId: st.id }));

  const seg = h('div', 'seg4', undefined, ...REGIONS.map((r) => {
    const b = h('button', r.id === v.region ? 'seg-btn on' : 'seg-btn', r.name);
    b.type = 'button';
    b.addEventListener('click', () => switchRegion(r.id));
    return b;
  }));

  const nameOf = new Map(data.stations.map((s) => [s.id, s.name]));
  const majorIds = new Set(data.stations.filter((s) => s.major).map((s) => s.id));
  const groups = stationsByLine(data.stations, data.lines, v.region).map((g) => h('section', 'sec', undefined,
    h('h2', 'sec-title', g.lineName),
    h('div', 'st-grid', undefined, ...g.stationIds.map((id) => {
      const b = h('button', majorIds.has(id) ? 'st-btn st-major' : 'st-btn', nameOf.get(id) ?? id); // 大站上色，同查火車
      b.type = 'button';
      b.addEventListener('click', () => go({ kind: 'station', stationId: id }));
      return b;
    }))));

  const zoomBtn = h('button', 'btn-small', '放大地圖');
  zoomBtn.type = 'button';
  zoomBtn.addEventListener('click', () => go({ kind: 'region', region: v.region }));
  const mapHead = h('div', 'pick-map-head', undefined, h('h2', 'sec-title', '在地圖上找'), zoomBtn);
  const mapDiv = h('div', 'pick-map');
  const wrap = h('div', 'pick-map-wrap', undefined, mapDiv, ...REGIONS.map((r) => {
    const b = h('button', r.id === v.region ? 'map-region on' : 'map-region', r.name);
    b.type = 'button';
    b.setAttribute('style', REGION_POS[r.id]);
    b.addEventListener('click', () => switchRegion(r.id));
    return b;
  }));

  const mapSec = h('section', 'sec', undefined, mapHead, wrap);
  // 搜尋框右邊：地圖按鈕，直接捲到下方「在地圖上找」
  const toMap = h('button', 'pick-to-map');
  toMap.type = 'button';
  toMap.setAttribute('aria-label', '車站地圖');
  toMap.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></svg>'; // 固定字串
  toMap.append(h('span', undefined, '車站地圖')); // R7-U7：圖示旁寫明用途
  toMap.addEventListener('click', () => mapSec.scrollIntoView({ block: 'start' }));
  const searchRow = h('div', 'pick-search', undefined, picker, toMap);

  const body = h('div', 'body', undefined,
    searchRow, seg, h('div', 'summary', `${REGIONS.find((r) => r.id === v.region)?.name ?? ''} ${data.stations.filter((s) => regionOfStation(s) === v.region).length}/${data.stations.length}`), h('p', 'sb-step', '點站名（黃色是大站）：'), ...groups,
    mapSec,
    h('p', 'note', '小地圖不能拖，避免捲頁面時卡住；要拖曳縮放請按「放大地圖」。'));
  el.replaceChildren(simpleHeader('選車站', () => go({ kind: 'overview' })), body);

  buildPickMap(mapDiv, data, v.region);
}

function buildPickMap(div: HTMLElement, data: CoreData, region: RegionId): void {
  const map = L.map(div, {
    zoomControl: false, attributionControl: false,
    dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false,
  });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  L.control.attribution({ position: 'bottomright', prefix: false }).addAttribution('© OpenStreetMap contributors').addTo(map);
  for (const line of data.lines) {
    for (const path of line.paths) {
      L.polyline(path, { color: line.color, weight: 2, opacity: 0.5, interactive: false }).addTo(map);
    }
  }
  for (const st of data.stations) {
    if (regionOfStation(st) !== region) continue;
    L.circleMarker([st.lat, st.lng], { radius: 4, color: '#2b2520', weight: 1, fillColor: '#2b2520', fillOpacity: 1, interactive: false }).addTo(map);
  }
  const points = data.stations.map((s) => [s.lat, s.lng] as [number, number]);
  const fit = () => {
    if (points.length > 0) map.fitBounds(points, { padding: [12, 12] });
    else map.setView([23.7, 121], 7);
  };
  fit();
  pickMap = map;
  requestAnimationFrame(() => {
    if (pickMap !== map) return;
    map.invalidateSize();
    fit();
  });
}
