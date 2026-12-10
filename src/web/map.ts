// 主地圖：OSM 圖磚、鐵道線、分區按鈕、分區站點（介面見 ./ui.ts）。
import L from 'leaflet';
import type { Map as LeafletMap } from 'leaflet';
import { REGIONS, regionBounds, regionOfStation } from '../shared/regions';
import type { CoreData } from './data';
import { h } from './dom';
import type { Go } from './ui';
import type { View } from './view';

let stationLayer: L.LayerGroup | null = null;
let regionBox: HTMLElement | null = null;
let labelsBound = false;

/** 地圖 zoom 達此值才顯示站名標籤。 */
const LABEL_MIN_ZOOM = 10;

function syncLabels(map: LeafletMap): void {
  map.getContainer().classList.toggle('labels-on', map.getZoom() >= LABEL_MIN_ZOOM);
}

export function createMap(el: HTMLElement): LeafletMap {
  const map = L.map(el, { zoomControl: false, attributionControl: false });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  L.control.attribution({ position: 'bottomright', prefix: false })
    .addAttribution('© OpenStreetMap contributors')
    .addTo(map);
  map.setView([23.7, 121], 8);
  return map;
}

export function drawLines(map: LeafletMap, data: CoreData): void {
  for (const line of data.lines) {
    for (const path of line.paths) {
      L.polyline(path, { color: line.color, weight: 3, opacity: 0.9, interactive: false }).addTo(map);
    }
  }
}

function ensureRegionBox(map: LeafletMap): HTMLElement {
  if (!regionBox) {
    regionBox = h('nav', 'region-box');
    regionBox.setAttribute('aria-label', '分區');
    map.getContainer().parentElement?.append(regionBox);
  }
  return regionBox;
}

export function applyViewToMap(map: LeafletMap, data: CoreData, v: View, go: Go): void {
  const box = ensureRegionBox(map);
  if (v.kind !== 'overview' && v.kind !== 'region') {
    box.hidden = true;
    return;
  }
  stationLayer?.remove();
  stationLayer = null;
  map.invalidateSize();
  if (!labelsBound) {
    labelsBound = true;
    map.on('zoomend', () => syncLabels(map));
  }

  if (v.kind === 'overview') {
    const points = data.stations.map((s) => [s.lat, s.lng] as [number, number]);
    if (points.length > 0) map.fitBounds(points, { padding: [24, 24] });
    map.getContainer().classList.remove('labels-on');
    const nearBtn = h('button', 'near-btn', '📍 我附近：最近車站・回家・買菜');
    nearBtn.type = 'button';
    nearBtn.addEventListener('click', () => go({ kind: 'near' }));
    box.replaceChildren(nearBtn, ...REGIONS.map((r) => {
      const b = h('button', 'region-btn', r.name);
      b.type = 'button';
      b.addEventListener('click', () => go({ kind: 'region', region: r.id }));
      return b;
    }));
    box.hidden = false;
    return;
  }

  box.hidden = true;
  const bounds = regionBounds(data.stations, v.region);
  if (bounds) map.fitBounds(bounds);
  syncLabels(map);
  const layer = L.layerGroup();
  for (const st of data.stations) {
    if (regionOfStation(st) !== v.region) continue;
    const hit = L.circleMarker([st.lat, st.lng], { radius: 22, stroke: false, fillOpacity: 0, fillColor: '#000' });
    const dot = L.circleMarker([st.lat, st.lng], {
      radius: 7, color: '#faf6ef', weight: 2, fillColor: '#2b2520', fillOpacity: 1, interactive: false,
    });
    dot.bindTooltip(st.name, { permanent: true, direction: 'right', offset: [10, 0], className: 'st-label', interactive: false });
    hit.on('click', () => go({ kind: 'station', stationId: st.id }));
    layer.addLayer(dot);
    layer.addLayer(hit);
  }
  layer.addTo(map);
  stationLayer = layer;
  syncLabels(map);
}
