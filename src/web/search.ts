// 搜尋框（介面見 ./ui.ts）：#top 的搜尋與車次頁的目的站選擇共用 stationPicker。
import { BRANCH_LINES, REGIONS } from '../shared/regions';
import type { RegionId } from '../shared/regions';
import { searchStations } from '../shared/search';
import type { Station } from '../shared/types';
import type { CoreData } from './data';
import { h } from './dom';
import { setShowXfer, showXfer } from './prefs';
import { stationsInCounty } from './rank';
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
  el.hidden = v.kind !== 'region';
  if (v.kind !== 'region') {
    el.replaceChildren();
    return;
  }
  const picker = stationPicker(data, '搜尋車站', (st) => go({ kind: 'station', stationId: st.id }));
  const back = h('button', 'btn-back', '返回');
  back.type = 'button';
  back.setAttribute('aria-label', '返回選車站');
  back.addEventListener('click', () => go({ kind: 'pick', region: v.region }));
  const nearBtn = h('button', 'btn-small near-top', '附近');
  nearBtn.type = 'button';
  nearBtn.addEventListener('click', () => go({ kind: 'near' }));
  el.replaceChildren(h('div', 'top-bar', undefined, back, picker, nearBtn));
}

/**
 * 選站（長輩版）：上面打字搜尋，下面「北中南東 → 縣市 → 站名大按鈕」逐層點。
 * 分區、縣市只在這個元件裡切換，不改網址。initialRegion 例如另一個欄位已選站的分區，省一次點按。
 */
export function stationBrowser(
  data: CoreData,
  placeholder: string,
  onPick: (st: Station) => void,
  initialRegion: RegionId = 'north',
  /** 站名按鈕下面加的東西（查火車：可以轉的捷運、高鐵線牌） */
  extra?: (id: string) => HTMLElement | null,
  /** 縣市後面加「或點支線」（查火車選站用） */
  branches = false,
): HTMLElement {
  let region: RegionId = initialRegion;
  let county = '';
  let line = '';
  const byId = new Map(data.stations.map((s) => [s.id, s]));
  const levels = h('div', 'sb-levels');
  /** 站名格子（縣市、支線共用）：步驟字、轉乘開關、大站上色、自動捲動。 */
  const showStations = (stepText: string, ids: string[], nodes: HTMLElement[], anchor: HTMLElement) => {
    const step = h('p', 'sb-step', stepText);
    if (extra) {
      // 轉乘線牌的開關（大字時按鈕會變高，不想看可以關掉；記在這支手機）
      const on = showXfer();
      const sw = h('button', on ? 'sb-xfer on' : 'sb-xfer', on ? '轉乘：顯示' : '轉乘：不顯示');
      sw.type = 'button';
      sw.setAttribute('aria-pressed', String(on));
      sw.addEventListener('click', () => { setShowXfer(!on); draw(); });
      nodes.push(h('div', 'sb-step-row', undefined, step, sw));
    } else nodes.push(step);
    nodes.push(h('div', 'st-grid', undefined, ...ids.map((id) => {
      const st = byId.get(id)!;
      const more = extra && showXfer() ? extra(id) : null;
      const b = h('button', (st.major ? 'st-btn st-major' : 'st-btn') + (more ? ' st-x' : ''), more ? undefined : st.name, ...(more ? [h('span', undefined, st.name), more] : [])); // 大站上色（縣市政府所在、山海交會、自強大站）
      b.type = 'button';
      b.addEventListener('click', () => onPick(st));
      return b;
    })));
    requestAnimationFrame(() => anchor.nextElementSibling?.nextElementSibling?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const draw = () => {
    const seg = h('div', 'seg4', undefined, ...REGIONS.map((r) => {
      const b = h('button', r.id === region ? 'seg-btn on' : 'seg-btn', r.name);
      b.type = 'button';
      b.addEventListener('click', () => { region = r.id; county = ''; line = ''; draw(); });
      return b;
    }));
    const counties = REGIONS.find((r) => r.id === region)!.counties
      .filter((c) => stationsInCounty(data.stations, data.lines, c).length > 0);
    const countyRow = h('div', 'sb-counties', undefined, ...counties.map((c) => {
      const b = h('button', c === county ? 'chip-btn sb-county on' : 'chip-btn sb-county', c);
      b.type = 'button';
      b.addEventListener('click', () => { county = c; line = ''; draw(); });
      return b;
    }));
    const nodes: HTMLElement[] = [seg, h('p', 'sb-step', '點縣市：'), countyRow];
    const branchList = branches ? BRANCH_LINES[region] : [];
    let anchor: HTMLElement = countyRow;
    if (branchList.length > 0) {
      const branchRow = h('div', 'sb-counties', undefined, ...branchList.map((l) => {
        const b = h('button', l.id === line ? 'chip-btn sb-county sb-branch on' : 'chip-btn sb-county sb-branch', l.name);
        b.type = 'button';
        b.addEventListener('click', () => { line = l.id; county = ''; draw(); });
        return b;
      }));
      nodes.push(h('p', 'sb-step', '或點支線：'), branchRow);
      anchor = branchRow;
    }
    const lineName = branchList.find((l) => l.id === line)?.name;
    if (county) {
      showStations('點站名（黃色是大站）：', stationsInCounty(data.stations, data.lines, county), nodes, anchor);
    } else if (line && lineName) {
      const ids = (data.lines.find((l) => l.id === line)?.stationIds ?? []).filter((id) => byId.has(id));
      showStations(`${lineName}，照沿線順序：`, ids, nodes, anchor);
    }
    levels.replaceChildren(...nodes);
  };
  draw();
  // 點選在上、輸入站名在最下面（使用者 12-11：長輩多用點的）
  return h('div', 'station-browser', undefined,
    levels,
    h('p', 'sb-step', '或輸入站名：'),
    stationPicker(data, placeholder, onPick));
}
