// 設定頁（12-16 使用者定）：首頁右上只留純文字「設定」，大字、安裝、下載、家裡的車站都放這裡。
import type { CoreData } from './data';
import { h, signMark, simpleHeader, stationById } from './dom';
import { getHome, setHome } from './near';
import { isInstalled, offlineBlock } from './offline';
import { HOME_TRAINS, type TrainMode, isBig, isPlainHome, pickedTrain, setBig, setPlainHome, setTrainMode, trainMode } from './prefs';
import { stationBrowser } from './search';
import type { Go } from './ui';

/** 兩顆鈕選一個：off 在左（預設）、on 在右。 */
function twoWay(title: string, off: string, on: string, get: () => boolean, set: (v: boolean) => void, onCls = ''): HTMLElement {
  const choice = (text: string, v: boolean) => {
    const b = h('button', 'seg-btn', text);
    b.type = 'button';
    b.addEventListener('click', () => { set(v); sync(); });
    return b;
  };
  const left = choice(off, false);
  const right = choice(on, true);
  if (onCls) right.classList.add(onCls);
  const sync = () => {
    for (const [b, sel] of [[left, !get()], [right, get()]] as const) {
      b.classList.toggle('on', sel);
      b.setAttribute('aria-pressed', String(sel));
    }
  };
  sync();
  return h('section', 'sec', undefined, h('h2', 'sec-title', title), h('div', 'seg4 seg2', undefined, left, right));
}

const sizeBox = () => twoWay('字的大小', '一般', '大字', isBig, setBig, 'set-big');
const plainBox = () => twoWay('首頁六張圖的字', '有車票底色', '沒有底色', isPlainHome, setPlainHome);

const DAYS = '一二三四五六日';
const MODES: [TrainMode, string][] = [['daily', '每天換一台'], ['fixed', '固定一台'], ['off', '不顯示']];

/** 首頁火車（使用者 12-18 定）：每天換一台（預設）／固定一台（展開七張小圖點選）／不顯示。 */
function trainBox(): HTMLElement {
  const sec = h('section', 'sec');
  const draw = () => {
    const mode = trainMode();
    const seg = h('div', 'seg4 seg3');
    for (const [m, text] of MODES) {
      const b = h('button', m === mode ? 'seg-btn on' : 'seg-btn', text);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(m === mode));
      b.addEventListener('click', () => { setTrainMode(m); draw(); });
      seg.append(b);
    }
    const parts: HTMLElement[] = [h('h2', 'sec-title', '首頁上面的火車'), seg];
    if (mode === 'daily') {
      parts.push(h('p', 'note', HOME_TRAINS.map((t, i) => `週${DAYS[i]}${t.name}`).join('、') + '。'));
    } else if (mode === 'fixed') {
      const pick = pickedTrain();
      parts.push(h('p', 'note', '點一台，首頁就一直用這台。'));
      const grid = h('div', 'train-pick');
      for (const t of HOME_TRAINS) {
        const b = h('button', t.id === pick ? 'tp-btn on' : 'tp-btn');
        b.type = 'button';
        b.setAttribute('aria-pressed', String(t.id === pick));
        const img = new Image(760, 365);
        img.alt = '';
        img.loading = 'lazy';
        img.src = `${import.meta.env.BASE_URL}illustrations/train-${t.id}.webp`;
        b.append(img, h('span', undefined, t.name));
        b.addEventListener('click', () => { setTrainMode('fixed', t.id); draw(); });
        grid.append(b);
      }
      parts.push(grid);
    }
    sec.replaceChildren(...parts);
  };
  draw();
  return sec;
}

function phoneBox(): HTMLElement | null {
  const parts: HTMLElement[] = [];
  // 從桌面圖示打開＝已經裝好：不放大按鈕，但留一行說明，不然會以為「安裝」壞了（使用者 12-16）。
  const url = `${import.meta.env.BASE_URL}install.html`;
  if (isInstalled()) {
    const how = h('a', 'link', '看安裝方法');
    how.href = url;
    parts.push(h('div', 'set-done', undefined, h('span', undefined, '已經放到手機桌面了'), how));
  } else {
    const add = h('a', 'btn-primary btn-light set-link', '安裝到手機桌面');
    add.href = url;
    parts.push(add, h('p', 'note', '像 App 一樣，點圖示就打開。'));
  }
  const save = offlineBlock();
  if (save) parts.push(save);
  return parts.length > 0 ? h('section', 'sec', undefined, h('h2', 'sec-title', '放到手機'), ...parts) : null;
}

function homeBox(data: CoreData): HTMLElement {
  const box = h('section', 'sec');
  const title = () => h('h2', 'sec-title', '家裡的車站');
  const showPicker = () => {
    box.replaceChildren(title(), h('p', 'note', '選一個車站（只存在這支手機）'),
      stationBrowser(data, '輸入家裡的車站', (st) => { setHome(st.id); show(); }));
  };
  const show = () => {
    const id = getHome(data);
    const st = id ? stationById(data, id) : undefined;
    const btn = h('button', 'btn-primary btn-light', st ? '換家裡的車站' : '設定家裡的車站');
    btn.type = 'button';
    btn.addEventListener('click', showPicker);
    box.replaceChildren(title(),
      st ? h('p', 'set-home', st.name) : '',
      btn,
      h('p', 'note', '設好以後，在「我附近」就能查回家的火車。只存在這支手機。'));
  };
  show();
  return box;
}

export function renderSettings(el: HTMLElement, data: CoreData, go: Go): void {
  el.replaceChildren(
    simpleHeader('設定', () => go({ kind: 'overview' })),
    h('main', 'body', undefined, sizeBox(), plainBox(), trainBox(), phoneBox(), homeBox(data), signMark('sign-end')));
}
