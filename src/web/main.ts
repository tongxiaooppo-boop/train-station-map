// 進入點：載入 CoreData → 建立地圖 → 依 location.hash 設定 View 並 render（hashchange 監聽）。
import 'leaflet/dist/leaflet.css';
import './style.css';
import { loadCore } from './data';
import type { CoreData } from './data';
import { applyViewToMap, createMap, drawLines } from './map';
import { disposeListMap, renderList } from './list';
import { renderTop } from './search';
import { renderNear, renderNearList } from './near';
import { renderStation } from './station';
import { renderTrain } from './train';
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
    disposeListMap();
    applyViewToMap(map, data, v, go);
    renderTop(topEl as HTMLElement, data, v, go);
    const page = pageEl as HTMLElement;
    if (v.kind === 'overview' || v.kind === 'region') {
      page.hidden = true;
      page.replaceChildren();
      return;
    }
    page.hidden = false;
    page.scrollTop = 0;
    if (v.kind === 'station') renderStation(page, data, v.stationId, go);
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

void start();
