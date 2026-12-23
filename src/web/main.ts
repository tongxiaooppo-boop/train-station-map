// 進入點：載入 CoreData → 建立地圖 → 依 location.hash 設定 View 並 render（hashchange 監聽）。
import 'leaflet/dist/leaflet.css';
import './style.css';
import { loadCore } from './data';
import type { CoreData } from './data';
import { applyViewToMap, createMap, drawLines } from './map';
import { disposeListMap, renderList } from './list';
import { renderTop } from './search';
import { renderHome } from './home';
import { renderHub } from './hub';
import { renderGoHome, renderNear, renderNearList, renderNearStroll } from './near';
import { disposeMetroMap, renderMetro } from './metro';
import { disposePickMap, renderPick } from './pick';
import { applyBig } from './prefs';
import { mountDeskFrame } from './desk';
import { renderShuttles, renderStationShuttles } from './shuttle';
import { renderSettings } from './settings';
import { renderStation } from './station';
import { renderTrain, renderTrainStart } from './train';
import { renderTrip, renderTrips } from './trip';
import { tripById } from './trips';
import { renderCalendar } from './calendar';
import type { Go } from './ui';
import { hashToView, viewToHash } from './view';
import type { View } from './view';

function showError(message: string): void {
  const box = document.getElementById('page');
  if (!box) return;
  box.hidden = false;
  box.className = 'page';
  box.replaceChildren(Object.assign(document.createElement('p'), { className: 'error', textContent: message }));
}

async function start(): Promise<void> {
  const mapEl = document.getElementById('map');
  const topEl = document.getElementById('top');
  const pageEl = document.getElementById('page');
  if (!mapEl || !topEl || !pageEl) return;

  let data: CoreData;
  try {
    data = await loadCore();
  } catch {
    showError('資料載入失敗，請重新整理頁面再試一次。');
    return;
  }

  applyBig();
  const map = createMap(mapEl);
  drawLines(map, data);
  const go: Go = (v: View) => {
    const hash = viewToHash(v);
    if (location.hash === hash) render();
    else location.hash = hash;
  };

  function render(): void {
    const v = hashToView(location.hash);
    if ('stationId' in v && !data.stations.some((s) => s.id === v.stationId)) {
      go({ kind: 'overview' });
      return;
    }
    if (v.kind === 'trip' && !tripById(v.tripId)) {
      go({ kind: 'trips' });
      return;
    }
    disposeListMap();
    disposePickMap();
    disposeMetroMap();
    mapEl!.hidden = v.kind !== 'region';
    applyViewToMap(map, data, v, go);
    renderTop(topEl as HTMLElement, data, v, go);
    const page = pageEl as HTMLElement;
    if (v.kind === 'region') {
      page.hidden = true;
      page.replaceChildren();
      return;
    }
    page.hidden = false;
    page.className = 'page';
    page.scrollTop = 0;
    if (v.kind === 'overview') renderHome(page, data, go);
    else if (v.kind === 'pick') renderPick(page, data, v, go);
    else if (v.kind === 'markets' || v.kind === 'stroll') renderHub(page, data, v, go);
    else if (v.kind === 'nearStroll') renderNearStroll(page, data, go).catch(() => showError('清單載入失敗，請重新整理頁面再試一次。'));
    else if (v.kind === 'goHome') renderGoHome(page, data, go).catch(() => showError('回家頁載入失敗，請重新整理頁面再試一次。'));
    else if (v.kind === 'settings') renderSettings(page, data, go);
    else if (v.kind === 'trainStart') renderTrainStart(page, data, go, v.from, v.to);
    else if (v.kind === 'metro') renderMetro(page, data, v, go);
    else if (v.kind === 'trips') renderTrips(page, data, v, go);
    else if (v.kind === 'calendar') renderCalendar(page, go);
    else if (v.kind === 'trip') renderTrip(page, data, tripById(v.tripId)!, go);
    else if (v.kind === 'shuttles') renderShuttles(page, v.region, go);
    else if (v.kind === 'shuttle') renderStationShuttles(page, data, v.stationId, go);
    else if (v.kind === 'station') renderStation(page, data, v.stationId, go);
    else if (v.kind === 'list') renderList(page, data, v, go);
    else if (v.kind === 'near') renderNear(page, data, go).catch(() => showError('我附近載入失敗，請重新整理頁面再試一次。'));
    else if (v.kind === 'nearList') renderNearList(page, data, v, go).catch(() => showError('清單載入失敗，請重新整理頁面再試一次。'));
    else {
      renderTrain(page, data, v, go).catch(() => showError('車次頁載入失敗，請重新整理頁面再試一次。'));
    }
  }

  window.addEventListener('hashchange', render);
  render();
}

// 桌面：只放手機框（iframe 內再跑一次本程式，帶 ?app=1），外層不啟動 App
if (!mountDeskFrame()) void start();
