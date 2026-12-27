// 車站首頁（設計稿 C，介面見 ./ui.ts）。
import { NEARBY_KEYWORDS, nearbySearchUrl } from '../shared/gmaps';
import type { CoreData } from './data';
import { h, link, stationById, stationHeader } from './dom';
import { namesText, shuttleCard, stationShuttles } from './shuttle';
import { tripCard } from './trip';
import { TWMAP_TOWNS, twmapUrl } from './twmap-towns';
import { tripsOfStation } from './trips';
import type { Go } from './ui';
import { isNoiseSpot } from './rank';
import { countByGroup } from './view';
import type { PoiGroup } from './view';

export const GROUP_LABEL: Record<PoiGroup, string> = { spot: '景點', temple: '宮廟', food: '吃東西', market: '市場' };
const GROUPS: PoiGroup[] = ['spot', 'temple', 'food', 'market'];
/** R7-U9：數字加單位，長輩不用找下方說明。 */
const GROUP_UNIT: Record<PoiGroup, string> = { spot: '處', temple: '座', food: '家', market: '處' };

export function renderStation(el: HTMLElement, data: CoreData, stationId: string, go: Go): void {
  const st = stationById(data, stationId);
  // 車站本身、自行車道等雜訊景點不算（同清單頁、出站就逛）
  const entries = (data.nearby[stationId] ?? []).filter((e) => {
    const poi = data.pois.get(e.poiId);
    return !poi || !isNoiseSpot(poi, st?.name ?? '');
  });
  const counts = countByGroup(entries, data.pois);

  const cards = GROUPS.map((g) => {
    const card = h('button', `group-card gc-half g-${g}`, undefined,
      h('div', 'gc-title', GROUP_LABEL[g]),
      h('div', 'gc-count', undefined, document.createTextNode(String(counts[g])), h('span', 'gc-unit', GROUP_UNIT[g])));
    card.type = 'button';
    card.setAttribute('aria-label', `${GROUP_LABEL[g]}，2 公里內 ${counts[g]} ${GROUP_UNIT[g]}`);
    card.addEventListener('click', () => go({ kind: 'list', stationId, group: g, sub: 'all' }));
    return card;
  });

  // 觀光巴士：在這站上車、現在有開的才出現
  const buses = stationShuttles(stationId).filter((s) => s.state !== 'stop');
  const bus = buses.length ? shuttleCard(namesText(buses), buses.length, () => go({ kind: 'shuttle', stationId }), true) : null;

  const nearby = h('section', 'sec', undefined,
    h('h2', 'sec-title', 'Google 找附近'),
    h('div', 'chip-row', undefined,
      ...NEARBY_KEYWORDS.map((k) => link(k, nearbySearchUrl(st?.name ?? stationId, k), 'chip'))));

  const train = h('button', 'btn-primary', '查直達車次與票價');
  train.type = 'button';
  train.addEventListener('click', () => go({ kind: 'train', stationId }));

  // 12-16 使用者定：四個分類＋觀光公車在上面，一日遊全部接在下面，條數多也不會把分類擠下去。
  const trips = tripsOfStation(stationId).map((t) => tripCard(data, t, go));

  // 12-22 使用者要的：連到「台灣旅遊地圖」；只寫鄉鎮名，不加縣市。12-27 改：只連車站所在的鄉鎮，縣市首府的車站連整個縣市。
  const place = TWMAP_TOWNS[stationId];
  // 固定用同一個分頁：旅遊地圖已經從這裡開過就換那一頁，不再開新的（使用者 12-27）。有 noopener 會每次都開新的，所以拿掉；是自己的網站。
  const toMap = place && link(place[1] ?? place[0], twmapUrl(place), 'chip');
  if (toMap) {
    toMap.target = 'twmap';
    toMap.rel = '';
    // 由最外層視窗去開：電腦版在手機框裡，從框裡開的話，火車重新整理後就認不得那個分頁。按著 Ctrl 等照瀏覽器原本的
    toMap.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const w = (window.top ?? window).open(toMap.href, 'twmap');
      if (w) { e.preventDefault(); w.focus(); }
    });
  }
  const twmap = !toMap ? null : h('section', 'sec', undefined,
    h('h2', 'sec-title', '連結到旅遊地圖'),
    h('div', 'chip-row', undefined, toMap));

  el.replaceChildren(
    stationHeader(data, stationId, go),
    h('main', 'body', undefined,
      h('p', 'st-scope', `${st?.name ?? ''}車站附近 2 公里內（走路約 30 分鐘）`),
      h('div', 'cards', undefined, h('div', 'gc-grid', undefined, ...cards), bus),
      trips.length > 0 ? h('section', 'sec', undefined, h('h2', 'sec-title', '一日遊'), ...trips) : null,
      twmap,
      nearby,
      train),
  );
}
