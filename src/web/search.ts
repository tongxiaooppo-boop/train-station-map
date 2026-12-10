// 搜尋框（介面見 ./ui.ts）：#top 的搜尋與車次頁的目的站選擇共用 stationPicker。
import { searchStations } from '../shared/search';
import type { Station } from '../shared/types';
import type { CoreData } from './data';
import { h } from './dom';
import type { Go } from './ui';
import type { View } from './view';

/** 站名輸入框＋最多 8 筆候選；點選呼叫 onPick。 */
export function stationPicker(data: CoreData, placeholder: string, onPick: (st: Station) => void): HTMLElement {
  const input = h('input', 'search-input');
  input.type = 'search';
  input.placeholder = placeholder;
  input.setAttribute('aria-label', placeholder);
  input.autocomplete = 'off';
  const list = h('ul', 'suggest');
  list.hidden = true;
  const update = () => {
    const found = searchStations(data.stations, input.value, 8);
    list.replaceChildren(...found.map((st) => {
      const b = h('button', 'suggest-item', st.name);
      b.type = 'button';
      b.addEventListener('click', () => {
        input.value = '';
        list.hidden = true;
        onPick(st);
      });
      return h('li', undefined, undefined, b);
    }));
    list.hidden = found.length === 0;
  };
  input.addEventListener('input', update);
  return h('div', 'picker', undefined, input, list);
}

export function renderTop(el: HTMLElement, data: CoreData, v: View, go: Go): void {
  const show = v.kind === 'overview' || v.kind === 'region';
  el.hidden = !show;
  if (!show) {
    el.replaceChildren();
    return;
  }
  const picker = stationPicker(data, '搜尋車站', (st) => go({ kind: 'station', stationId: st.id }));
  if (v.kind === 'region') {
    const back = h('button', 'btn-back', '返回');
    back.type = 'button';
    back.setAttribute('aria-label', '返回全台總圖');
    back.addEventListener('click', () => go({ kind: 'overview' }));
    const nearBtn = h('button', 'btn-small near-top', '附近');
    nearBtn.type = 'button';
    nearBtn.addEventListener('click', () => go({ kind: 'near' }));
    el.replaceChildren(h('div', 'top-bar', undefined, back, picker, nearBtn));
  } else {
    el.replaceChildren(h('div', 'top-bar', undefined, picker));
  }
}
