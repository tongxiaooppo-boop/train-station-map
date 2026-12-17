// 捷運・輕軌路線查詢（查火車頁的第二個分頁）。不做每站頁面、不放時刻表與票價，只答：怎麼坐、哪裡換車、最晚幾點上車。
// 資料 data/curated/metro.json 由 scripts/research/metro/build.py 產生，直接打包進程式，不經資料管線。
import L from 'leaflet';
import raw from '../../data/curated/metro.json';
import { haversineMeters } from '../shared/geo';
import { metroTime, planMetro, stationServices, traServices } from '../shared/metro';
import type { MetroArea, MetroData, MetroLine, MetroPlan } from '../shared/metro';
import type { CoreData } from './data';
import { h, simpleHeader, stationById } from './dom';
import { getPosition } from './near';
import { setShowXfer, showXfer } from './prefs';
import type { Go } from './ui';
import type { View } from './view';

export const METRO = raw as unknown as MetroData;
const AREAS: { id: MetroArea; name: string }[] = [{ id: 'n', name: '北北桃' }, { id: 'c', name: '臺中' }, { id: 'k', name: '高雄' }];
const lineById = (id: string): MetroLine => METRO.lines.find((l) => l.id === id)!;
const nameOf = (id: string): string => METRO.stations[id]?.n ?? '';
const isStation = (id: string | undefined): id is string => id !== undefined && METRO.stations[id] !== undefined;

function button(cls: string, text: string | undefined, onClick: () => void, ...children: (Node | null)[]): HTMLButtonElement {
  const b = h('button', cls, text, ...children);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function dot(l: MetroLine): HTMLElement {
  const i = h('i', 'mt-dot');
  i.style.background = l.c;
  return i;
}

/** 線牌上的短名（長的線名縮成兩個字）。 */
const SHORT: Record<string, string> = { nY: '環狀', nLB: '三鶯', nA: '機捷', nV: '淡海', nK: '安坑', kC: '輕軌' };

/** 轉乘站的線牌：捷運線用實色，台鐵、高鐵用淡色底加框。skip＝不列的線（選站清單裡就是正在看的那條）。只有一種就回 null。 */
function serviceTags(id: string, skip?: string): HTMLElement | null {
  const all = stationServices(METRO, id);
  const list = all.filter((x) => x !== skip);
  return all.length < 2 || !list.length ? null : tagsOf(list);
}

/** full＝寫完整線名（台鐵查詢結果的轉乘框，位置夠）。 */
function tagsOf(list: string[], full = false): HTMLElement {
  return h('span', 'mt-svc', undefined, ...list.map((x) => {
    if (x === 'tra') return h('span', 'mt-svc-tag mt-svc-tra', '台鐵');
    if (x === 'hsr') return h('span', 'mt-svc-tag mt-svc-hsr', '高鐵');
    const l = lineById(x);
    const t = h('span', 'mt-svc-tag', full ? l.n : SHORT[x] ?? l.n);
    t.style.background = l.c;
    t.style.color = l.ink;
    return t;
  }));
}

/** 台鐵選站按鈕上的線牌：這站可以轉的捷運、高鐵。沒有就回 null。 */
export function traTags(traId: string): HTMLElement | null {
  const list = traServices(METRO, traId);
  return list.length ? tagsOf(list) : null;
}

/** 查火車頁最上面的「台鐵｜捷運・輕軌」。 */
export function modeTabs(on: 'tra' | 'metro', go: Go): HTMLElement {
  const tab = (id: 'tra' | 'metro', text: string, view: View) => {
    const b = button(id === on ? 'seg-btn on' : 'seg-btn', text, () => { if (id !== on) go(view); });
    b.setAttribute('aria-pressed', String(id === on));
    return b;
  };
  return h('div', 'segment mt-tabs', undefined, tab('tra', '台鐵', { kind: 'trainStart' }), tab('metro', '捷運・輕軌', { kind: 'metro' }));
}

/** 台鐵查詢結果下面：到站可以轉哪些捷運、高鐵。都沒有就回 null。 */
export function metroTransfer(data: CoreData, stationId: string, go: Go): HTMLElement | null {
  const ids = METRO.tra[stationId];
  const name = stationById(data, stationId)?.name;
  const list = traServices(METRO, stationId);
  if (!list.length || !name) return null;
  const metro = list.filter((x) => x !== 'hsr');
  const kind = metro.length && metro.every((x) => lineById(x).n.includes('輕軌')) ? '輕軌' : '捷運';
  const what = [metro.length ? kind : '', list.includes('hsr') ? '高鐵' : ''].filter(Boolean).join('、');
  return h('section', 'mt-xfer', undefined,
    h('h2', 'mt-xfer-title', `到${name}站，可以轉${what}`),
    tagsOf(list, true),
    ids ? button('btn-primary', `從${name}查${kind}怎麼坐`, () => go({ kind: 'metro', from: ids[0]! })) : null);
}

/** 一日遊裡的「捷運怎麼坐」按鈕。 */
export function metroButton(from: string, to: string, go: Go): HTMLElement {
  return button('btn-small mt-trip', `捷運怎麼坐：${nameOf(from)} → ${nameOf(to)}`, () => go({ kind: 'metro', from, to }));
}

let map: L.Map | null = null;
export function disposeMetroMap(): void {
  map?.remove();
  map = null;
}

export function renderMetro(el: HTMLElement, data: CoreData, v: Extract<View, { kind: 'metro' }>, go: Go): void {
  const from = isStation(v.from) ? v.from : undefined;
  const to = isStation(v.to) ? v.to : undefined;
  if (from && to) {
    const plans = planMetro(METRO, from, to);
    if (plans.length) { renderPlan(el, data, from, to, plans, go); return; }
  }
  renderPick(el, go, from, to && from && planMetro(METRO, from, to).length === 0 ? undefined : to);
}

const SWAP_SVG = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M7 20l-3-3M7 4l0 0M17 20V4M17 4l3 3M17 4l-3 3M7 20l3-3"/></svg>';
function swapButton(onClick: () => void): HTMLButtonElement {
  const b = button('swap-btn', undefined, onClick);
  b.setAttribute('aria-label', '交換出發站和目的站');
  b.innerHTML = SWAP_SVG; // 固定字串，非外部資料
  b.append(h('span', 'swap-label', '交換'));
  return b;
}

function renderPick(el: HTMLElement, go: Go, from0?: string, to0?: string): void {
  let from = from0 ?? '';
  let to = to0 ?? '';
  let area: MetroArea = ((from || to)[0] as MetroArea | undefined) ?? 'n';
  let open: 'from' | 'to' = from ? 'to' : 'from';
  let line = '';
  let status: { text: string; warn: boolean } | null = null;
  const box = h('div', 'mt-pick');
  el.replaceChildren(simpleHeader('查火車', () => go({ kind: 'overview' })), h('main', 'body train-start', undefined, modeTabs('metro', go), box));

  const choose = (id: string) => {
    status = null;
    if (open === 'from') from = id; else to = id;
    if (from && to && nameOf(from) === nameOf(to)) {
      status = { text: '出發站和目的站一樣，請換一站', warn: true };
      if (open === 'from') from = ''; else to = '';
    }
    if (from && to) { go({ kind: 'metro', from, to }); return; }
    open = from ? 'to' : 'from';
    line = '';
    draw();
    el.scrollTop = 0;
  };

  function field(which: 'from' | 'to', label: string, id: string, hint: string): HTMLElement {
    const name = nameOf(id);
    return h('div', 'ts-field', undefined, button(open === which ? 'ts-btn ts-open' : 'ts-btn', undefined, () => { open = which; line = ''; status = null; draw(); },
      h('span', 'ts-label', label), h('span', name ? 'ts-name' : 'ts-name empty', name || hint)));
  }

  function draw(): void {
    const areas = h('div', 'segment', undefined, ...AREAS.map((a) => button(a.id === area ? 'seg-btn on' : 'seg-btn', a.name, () => {
      if (a.id === area) return;
      area = a.id; from = ''; to = ''; open = 'from'; line = ''; status = null; // 不同區的捷運不相通
      draw();
    })));
    const fields = h('div', 'ts-box', undefined,
      h('div', 'ts-fields', undefined, field('from', '從', from, '點此選出發站'), field('to', '到', to, '點此選目的站')),
      swapButton(() => { [from, to] = [to, from]; open = from ? 'to' : 'from'; draw(); }));

    const lines = METRO.lines.filter((l) => l.area === area);
    const cur = lines.length === 1 ? lines[0]!.id : line;
    const near = button('chip-btn ts-quick', '最近的捷運站', () => {
      status = { text: '定位中…', warn: false };
      draw();
      getPosition().then((pos) => {
        const all = Object.keys(METRO.stations).map((id) => ({ id, m: haversineMeters(pos, METRO.stations[id]!) })).sort((a, b) => a.m - b.m);
        area = all[0]!.id[0] as MetroArea;
        if (to && to[0] !== area) to = '';
        open = 'from';
        choose(all[0]!.id);
      }).catch((e: Error) => { status = { text: e.message, warn: true }; draw(); });
    });
    const search = h('input', 'search-input');
    search.type = 'search';
    search.placeholder = `或直接打站名，例：${area === 'n' ? '三峽' : area === 'c' ? '大慶' : '哈瑪星'}`;
    search.setAttribute('aria-label', '輸入捷運站名');
    const found = h('div', 'mt-stations');
    search.addEventListener('input', () => {
      const q = search.value.trim().replace(/臺/g, '台').replace(/站$/, '');
      const seen = new Set<string>();
      const hit = q ? lines.flatMap((l) => l.s).filter((id) => {
        const n = nameOf(id);
        if (!n.replace(/臺/g, '台').includes(q) || seen.has(n)) return false;
        seen.add(n);
        return true;
      }) : [];
      found.replaceChildren(...hit.slice(0, 12).map((id) => stationChip(id)));
      if (q && !hit.length) found.append(h('p', 'note', '這一區沒有這個站名'));
    });
    // 轉乘線牌開關：和台鐵選站共用同一個設定（prefs.ts）
    const xferRow = () => {
      const on = showXfer();
      const sw = button(on ? 'sb-xfer on' : 'sb-xfer', on ? '轉乘：顯示' : '轉乘：不顯示', () => { setShowXfer(!on); draw(); });
      sw.setAttribute('aria-pressed', String(on));
      return h('div', 'sb-step-row mt-st-head', undefined, h('p', 'sb-step', '點站名：'), sw);
    };
    const stationChip = (id: string) => {
      const tags = showXfer() ? serviceTags(id, METRO.stations[id]!.l) : null;
      return tags ? button('chip-btn mt-st mt-st-x', undefined, () => choose(id), h('span', undefined, nameOf(id)), tags) : button('chip-btn mt-st', nameOf(id), () => choose(id));
    };

    box.replaceChildren(areas, fields,
      ...(status ? [h('p', status.warn ? 'note warn' : 'note', status.text)] : []),
      h('h2', 'ts-guide', `${open === 'from' ? '先選出發站' : '再選目的站'}：${lines.length === 1 ? '點站名' : '先點路線，再點站名'}`),
      ...(open === 'from' ? [near] : []),
      ...(lines.length > 1 ? [h('div', 'mt-lines', undefined, ...lines.map((l) => {
        const b = button(l.id === cur ? 'mt-line on' : 'mt-line', undefined, () => {
          line = l.id === line ? '' : l.id;
          draw();
          if (line) box.querySelector('.mt-st-head')?.scrollIntoView({ block: 'start' }); // 點了線，直接看到站名
        }, dot(l), h('span', undefined, l.n), l.full ? h('small', undefined, l.full.replace(/線$/, '')) : null);
        b.setAttribute('aria-pressed', String(l.id === cur));
        return b;
      }))] : []),
      ...(cur ? [xferRow(), h('div', 'mt-stations', undefined, ...lineById(cur).s.map(stationChip))] : []),
      search, found);
  }
  draw();
}

const lineTag = (l: MetroLine): HTMLElement => {
  const t = h('span', 'mt-tag', l.n);
  t.style.background = l.c;
  t.style.color = l.ink;
  return t;
};

/** 捷運站 → 旁邊的台鐵站。 */
function traOf(data: CoreData, metroId: string) {
  const id = Object.keys(METRO.tra).find((k) => METRO.tra[k]!.some((m) => nameOf(m) === nameOf(metroId) && m[0] === metroId[0]));
  return id ? stationById(data, id) : undefined;
}

function strip(data: CoreData, p: MetroPlan, go: Go): HTMLElement {
  const name = (id: string): HTMLElement => {
    const st = traOf(data, id);
    return h('div', 'mt-name', undefined, h('b', undefined, nameOf(id)),
      st ? button('mt-tra', '轉台鐵', () => go({ kind: 'trainStart', from: st.id })) : null, serviceTags(id));
  };
  const rows = p.legs.map((l, i) => {
    const line = lineById(l.line);
    const n = l.stops.length - 1;
    const prev = p.legs[i - 1];
    const moved = prev && nameOf(prev.to) !== nameOf(l.from); // 新埔 → 新埔民生這種站名不同的換車
    const li = h('li', 'mt-leg', undefined, name(prev ? prev.to : l.from),
      prev ? h('div', 'mt-walk', `下車換車，走約 ${prev.walk} 分${moved ? `到${nameOf(l.from)}站` : ''}`) : null,
      h('div', 'mt-ride', undefined, document.createTextNode('搭 '), lineTag(line),
        document.createTextNode(l.ring ? ` ${l.heads[0]}方向` : ' 往 '), l.ring ? null : h('b', undefined, l.heads.join(' 或 '))),
      h('div', 'mt-ride', l.ring ? `下一站是 ${nameOf(l.stops[1]!)}` : l.kind ? `坐${l.kind}` : undefined),
      h('div', 'mt-ride', `坐 ${n} 站，約 ${Math.max(1, Math.round(l.min))} 分`));
    li.style.setProperty('--lc', line.c);
    return li;
  });
  return h('ol', 'mt-strip', undefined, ...rows, h('li', 'mt-leg mt-end', undefined, name(p.legs[p.legs.length - 1]!.to), h('div', 'mt-walk', '到了')));
}

/** 最晚幾點前上車＋原因。平日假日一樣就只寫一次。 */
export function lastText(p: MetroPlan): { first: string; big: string[]; why: string } {
  const [w, hd] = p.days as [MetroPlan['days'][number], MetroPlan['days'][number]];
  const diff = (f: (x: typeof w) => number) => f(w) !== f(hd);
  const first = diff((x) => x.first) ? `首班車　平日 ${metroTime(w.first)}、假日 ${metroTime(hd.first)}` : `首班車 ${metroTime(w.first)}`;
  const big = diff((x) => x.deadline) ? [`平日最晚 ${metroTime(w.deadline)} 前上車`, `假日最晚 ${metroTime(hd.deadline)} 前上車`] : [`最晚 ${metroTime(w.deadline)} 前上車`];
  const t = w.tight ? w : hd.tight ? hd : undefined;
  let why = '這是最後一班車的時間，請早一點到月台。';
  if (t?.by) {
    why = t.byLast! < t.last
      ? `${nameOf(p.legs[0]!.from)}的末班車雖然是 ${metroTime(t.last)}，但${nameOf(t.by.from)}的${lineById(t.by.line).n} ${metroTime(t.byLast!)} 就開走最後一班，太晚會轉不到車。`
      : `${nameOf(p.legs[0]!.from)}的末班車是 ${metroTime(t.last)}，但換車時間很趕，早一點坐才保險。`;
  }
  return { first, big, why };
}

function renderPlan(el: HTMLElement, data: CoreData, from: string, to: string, plans: MetroPlan[], go: Go): void {
  const body = h('main', 'body');
  el.replaceChildren(simpleHeader('捷運怎麼坐', () => go({ kind: 'metro', from })), body);
  let cur = 0;
  function draw(): void {
    disposeMetroMap();
    const p = plans[cur]!;
    const t = lastText(p);
    const mapBox = h('div', 'mt-map');
    const changes = (x: MetroPlan) => (x.legs.length === 1 ? '不用換車' : `換 ${x.legs.length - 1} 次車`);
    body.replaceChildren(
      h('div', 'tr-route', undefined, h('div', 'tr-route-names', `${nameOf(from)} → ${nameOf(to)}`), swapButton(() => go({ kind: 'metro', from: to, to: from }))),
      ...(plans.length > 1 ? [h('div', 'segment', undefined, ...plans.map((x, i) => {
        const b = button(i === cur ? 'seg-btn on' : 'seg-btn', `${changes(x)}・${x.min} 分`, () => { cur = i; draw(); });
        b.setAttribute('aria-pressed', String(i === cur));
        return b;
      }))] : []),
      h('div', 'mt-sum', undefined, h('b', undefined, `約 ${p.min} 分鐘`), h('span', undefined, changes(p)), h('div', 'note', '不含等車時間')),
      strip(data, p, go),
      h('section', 'mt-last', undefined, h('div', undefined, t.first), ...t.big.map((x) => h('div', 'mt-last-big', x)), h('p', 'note', t.why)),
      ...(p.legs.some((l) => l.kind === '直達車') ? [h('p', 'note', '直達車比較早收班。沒搭到也沒關係，坐普通車一樣會到，只是慢一點。')] : []),
      mapBox,
      button('btn-primary btn-light', '查別的站', () => go({ kind: 'metro' })),
      h('p', 'note', `首末班是 ${METRO.checked.replace(/-/g, '/')} 的資料；颱風、過年和大型活動會調整，以捷運公司公告為準。`));
    drawMap(mapBox, p);
  }
  draw();
}

function drawMap(div: HTMLElement, p: MetroPlan): void {
  map = L.map(div, { zoomControl: false, attributionControl: false, zoomSnap: 0.25, scrollWheelZoom: false });
  const m = map;
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, opacity: 0.55 }).addTo(m);
  L.control.attribution({ position: 'bottomright', prefix: false }).addAttribution('© OpenStreetMap contributors').addTo(m);
  const at = (id: string): L.LatLngTuple => [METRO.stations[id]!.lat, METRO.stations[id]!.lng];
  for (const l of p.legs) {
    const pts = l.stops.map(at);
    L.polyline(pts, { color: '#fffdf9', weight: 11, interactive: false }).addTo(m);
    L.polyline(pts, { color: lineById(l.line).c, weight: 7, interactive: false }).addTo(m);
    for (const x of pts) L.circleMarker(x, { radius: 2.5, stroke: false, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(m);
  }
  m.fitBounds(L.latLngBounds(p.legs.flatMap((l) => l.stops.map(at))), { paddingTopLeft: [40, 44], paddingBottomRight: [40, 30], maxZoom: 15 });
  // 站名：起訖站先放，再放換車站；上下左右找不會蓋到別的站名或站點的位置，都沒空位就不寫（上面的直線圖有）
  const changes = p.legs.slice(1).map((l) => l.from);
  const marks = [p.legs[0]!.from, p.legs[p.legs.length - 1]!.to, ...changes];
  const size = m.getSize();
  const used: number[][] = marks.map((id) => { const c = m.latLngToContainerPoint(at(id)); return [c.x - 8, c.y - 8, c.x + 8, c.y + 8]; });
  marks.forEach((id, i) => {
    const mark = L.circleMarker(at(id), { radius: 7, color: '#2b2520', weight: 3, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(m);
    const text = nameOf(id) + (i > 1 ? ' 換車' : '');
    const tags = serviceTags(id);
    const label = h('div', undefined, undefined, h('div', undefined, text), tags);
    const c = m.latLngToContainerPoint(at(id));
    // 標籤大小：字 14px；線牌一個字約 12px＋左右留白
    const tw = tags ? Array.from(tags.children).reduce((n, t) => n + (t.textContent ?? '').length * 12 + 12, 0) : 0;
    const w = Math.max(text.length * 14, tw) + 14;
    const ht = tags ? 46 : 26;
    const spots: [L.Direction, [number, number], number[]][] = [
      ['top', [0, -8], [c.x - w / 2, c.y - 10 - ht, c.x + w / 2, c.y - 9]],
      ['bottom', [0, 8], [c.x - w / 2, c.y + 9, c.x + w / 2, c.y + 10 + ht]],
      ['right', [10, 0], [c.x + 10, c.y - ht / 2, c.x + 10 + w, c.y + ht / 2]],
      ['left', [-10, 0], [c.x - 10 - w, c.y - ht / 2, c.x - 10, c.y + ht / 2]],
    ];
    const ok = spots.find(([, , r]) => r[0]! >= 0 && r[1]! >= 0 && r[2]! <= size.x && r[3]! <= size.y
      && used.every((u, k) => k === i || r[2]! <= u[0]! || r[0]! >= u[2]! || r[3]! <= u[1]! || r[1]! >= u[3]!));
    if (!ok && i > 1) return;
    const [direction, offset, rect] = ok ?? spots[0]!;
    used.push(rect);
    mark.bindTooltip(label, { permanent: true, direction, offset, className: 'mt-label' });
  });
}
