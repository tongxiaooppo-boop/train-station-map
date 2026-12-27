// DOM 小工具：一律用 createElement／textContent，不用 innerHTML（資料內容來自外部）。
import type { RegionId } from '../shared/regions';
import { REGIONS, regionOfStation } from '../shared/regions';
import type { Station } from '../shared/types';
import type { CoreData } from './data';
import type { Go } from './ui';
import { hashToView, parentView } from './view';

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
  ...children: (Node | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  for (const child of children) if (child) node.append(child);
  return node;
}

export function link(text: string, href: string, cls = 'link'): HTMLAnchorElement {
  const a = h('a', cls, text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

export function stationById(data: CoreData, id: string): Station | undefined {
  return data.stations.find((s) => s.id === id);
}

export function regionNameOf(id: RegionId | null): string {
  return REGIONS.find((r) => r.id === id)?.name ?? '';
}

/** 一行字，右邊靠邊放小小的「這區/全台」數量（分區頁共用）。 */
export function countLine(tag: 'h2' | 'p', cls: string, text: string, n: number, total: number): HTMLElement {
  return h(tag, `${cls} count-line`, undefined, h('span', undefined, text), h('span', 'count-n', `${n}/${total}`));
}

/** 車站頁共用標頭：返回鍵、站名、副標、右側額外元件。 */
export function stationHeader(
  data: CoreData,
  stationId: string,
  go: Go,
  opts: { title?: string; right?: HTMLElement } = {},
): HTMLElement {
  const st = stationById(data, stationId);
  const back = h('button', 'btn-back', '返回');
  back.type = 'button';
  back.setAttribute('aria-label', '返回上一層');
  const regionOf = (id: string) => {
    const s = stationById(data, id);
    return s ? regionOfStation(s) : null;
  };
  // 返回鍵依目前畫面決定上一層；呼叫端傳入的 stationId 就是目前畫面的車站。
  back.addEventListener('click', () => {
    const current = hashViewForBack(stationId);
    go(parentView(current, regionOf));
  });
  const lineName = st ? data.lines.find((l) => l.id === st.lineIds[0])?.name : undefined;
  const region = st ? regionNameOf(regionOfStation(st)) : '';
  const sub = [region, lineName].filter(Boolean).join('・');
  const titleBox = h('div', 'hd-title', undefined,
    h('h1', 'hd-name', opts.title ?? st?.name ?? stationId),
    sub ? h('div', 'hd-sub', sub) : null);
  return h('header', 'hd', undefined, back, titleBox, opts.right ?? null);
}

function hashViewForBack(stationId: string) {
  const v = hashToView(location.hash);
  return v.kind === 'list' || v.kind === 'train' || v.kind === 'station' ? v : ({ kind: 'station', stationId } as const);
}

/** 一般標頭（返回鍵＋標題＋可選副標／右側元件），樣式同 stationHeader；我附近兩頁用。 */
/** 使用者的「海水」簽名（12-27）：首頁標題旁、設定頁右下角。樣式 .sign。 */
export function signMark(cls: string): HTMLElement {
  const s = h('span', `sign ${cls}`);
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', '署名：海水');
  return s;
}

export function simpleHeader(
  title: string,
  onBack: () => void,
  opts: { sub?: string; right?: HTMLElement; beside?: HTMLElement } = {},
): HTMLElement {
  const back = h('button', 'btn-back', '返回');
  back.type = 'button';
  back.setAttribute('aria-label', '返回上一層');
  back.addEventListener('click', onBack);
  const titleBox = h('div', 'hd-title', undefined,
    opts.beside ? h('div', 'hd-row', undefined, h('h1', 'hd-name', title), opts.beside) : h('h1', 'hd-name', title),
    opts.sub ? h('div', 'hd-sub', opts.sub) : null);
  return h('header', 'hd', undefined, back, titleBox, opts.right ?? null);
}

/**
 * 圖卡圓形圖示：先放線條 SVG（固定字串，非外部資料），public/illustrations/<name>.png 載入成功才換成插圖；
 * 圖檔不存在或載入失敗就維持線條圖。
 */
export function illustIcon(cls: string, name: string, svg: string): HTMLSpanElement {
  const ic = h('span', cls);
  ic.innerHTML = svg;
  const img = new Image();
  img.alt = '';
  img.addEventListener('load', () => ic.replaceChildren(img));
  img.src = `${import.meta.env.BASE_URL}illustrations/${name}.png`;
  return ic;
}
