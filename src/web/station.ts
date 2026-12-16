// 車站首頁（設計稿 C，介面見 ./ui.ts）。
import { NEARBY_KEYWORDS, nearbySearchUrl } from '../shared/gmaps';
import type { CoreData } from './data';
import { h, link, stationById, stationHeader } from './dom';
import { namesText, shuttleCard, stationShuttles } from './shuttle';
import { tripCard } from './trip';
import { TONGXIAO_MAP, TONGXIAO_STATIONS, tripsOfStation } from './trips';
import type { Go } from './ui';
import { isNoiseSpot } from './rank';
import { countByGroup } from './view';
import type { PoiGroup } from './view';

export const GROUP_LABEL: Record<PoiGroup, string> = { spot: '景點', temple: '宮廟', food: '吃東西', market: '市場' };
const GROUP_DESC: Record<PoiGroup, string> = {
  spot: '古蹟、博物館、公園',
  temple: '有名的大廟、古廟',
  food: '傳統小吃、名店、觀光署推薦',
  market: '菜市場、夜市',
};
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
    const card = h('button', `group-card g-${g}`, undefined,
      h('div', 'gc-text', undefined,
        h('div', 'gc-title', GROUP_LABEL[g]),
        h('div', 'gc-desc', GROUP_DESC[g])),
      h('div', 'gc-right', undefined,
        h('div', 'gc-count', undefined, document.createTextNode(String(counts[g])), h('span', 'gc-unit', GROUP_UNIT[g])),
        h('div', 'gc-go', '查看 ›')));
    card.type = 'button';
    card.setAttribute('aria-label', `${GROUP_LABEL[g]}，2 公里內 ${counts[g]} ${GROUP_UNIT[g]}`);
    card.addEventListener('click', () => go({ kind: 'list', stationId, group: g, sub: 'all' }));
    return card;
  });

  // 觀光巴士：在這站上車、現在有開的才出現
  const buses = stationShuttles(stationId).filter((s) => s.state !== 'stop');
  if (buses.length) cards.push(shuttleCard(namesText(buses), buses.length, () => go({ kind: 'shuttle', stationId })));

  const nearby = h('section', 'sec', undefined,
    h('h2', 'sec-title', 'Google 找附近'),
    h('div', 'chip-row', undefined,
      ...NEARBY_KEYWORDS.map((k) => link(k, nearbySearchUrl(st?.name ?? stationId, k), 'chip'))));

  const train = h('button', 'btn-primary', '查直達車次與票價');
  train.type = 'button';
  train.addEventListener('click', () => go({ kind: 'train', stationId }));

  el.replaceChildren(
    stationHeader(data, stationId, go),
    h('main', 'body', undefined,
      h('p', 'st-scope', `${st?.name ?? ''}車站附近 2 公里內（走路約 30 分鐘）`),
      h('div', 'cards', undefined, ...tripsOfStation(stationId).map((t) => tripCard(data, t, go)), ...cards),
      TONGXIAO_STATIONS.includes(stationId) ? link('通霄旅遊地圖', TONGXIAO_MAP, 'btn-primary btn-light') : null,
      nearby,
      train),
  );
}
