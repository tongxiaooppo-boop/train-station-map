// 使用者偏好：大字（介面見 ./ui.ts）。
/** localStorage key：'1' 表示開啟大字。 */
export const BIG_KEY = 'train.bigText' as const;

/** 讀設定（localStorage 例外時回 false）。 */
export function isBig(): boolean {
  try {
    return localStorage.getItem(BIG_KEY) === '1';
  } catch {
    return false;
  }
}

/** 存設定並 applyBig()。localStorage 例外忽略。 */
export function setBig(on: boolean): void {
  try {
    localStorage.setItem(BIG_KEY, on ? '1' : '0');
  } catch {
    // 忽略
  }
  applyBig();
}

/** 依設定切換 html.big（CSS 只放大 #page）。 */
export function applyBig(): void {
  document.documentElement.classList.toggle('big', isBig());
}

/** localStorage key：'1' 表示首頁六個選項的字不要車票底色（預設有底色）。 */
export const PLAIN_KEY = 'train.homePlain' as const;

export function isPlainHome(): boolean {
  try {
    return localStorage.getItem(PLAIN_KEY) === '1';
  } catch {
    return false;
  }
}

/** 首頁每次打開都重畫，存起來就好。localStorage 例外忽略。 */
export function setPlainHome(on: boolean): void {
  try {
    localStorage.setItem(PLAIN_KEY, on ? '1' : '0');
  } catch {
    // 忽略
  }
}

/** localStorage key：'1' 表示查火車選站時顯示轉乘線牌（預設不顯示，使用者 12-17 定）。 */
export const XFER_KEY = 'train.xferTags' as const;

export function showXfer(): boolean {
  try {
    return localStorage.getItem(XFER_KEY) === '1';
  } catch {
    return false;
  }
}

export function setShowXfer(on: boolean): void {
  try {
    localStorage.setItem(XFER_KEY, on ? '1' : '0');
  } catch {
    // 忽略
  }
}

/** localStorage key：'1' 表示首頁不顯示上面那台火車（預設顯示，使用者 12-17 定）。 */
export const NO_TRAIN_KEY = 'train.homeNoTrain' as const;

export function isNoTrain(): boolean {
  try {
    return localStorage.getItem(NO_TRAIN_KEY) === '1';
  } catch {
    return false;
  }
}

export function setNoTrain(on: boolean): void {
  try {
    localStorage.setItem(NO_TRAIN_KEY, on ? '1' : '0');
  } catch {
    // 忽略
  }
}

/** 首頁每天換一台（使用者 12-18 定）：第 0 個是週一，依序到週日。圖在 public/illustrations/train-{id}.webp。 */
export const HOME_TRAINS = [
  { id: 'kuanghua', name: '光華號' },
  { id: 'puyuma', name: '普悠瑪' },
  { id: 'taroko', name: '太魯閣' },
  { id: 'emu3000', name: '新自強' },
  { id: 'blue', name: '藍皮' },
  { id: 'ck124', name: 'CK124' },
  { id: 'mingri', name: '鳴日號' },
] as const;
export type HomeTrainId = (typeof HOME_TRAINS)[number]['id'];
export type TrainMode = 'daily' | 'fixed' | 'off';

/** localStorage key：固定用哪一台（HomeTrainId）；沒有或不認得＝每天換。「不顯示」仍存在 NO_TRAIN_KEY，舊設定照用。 */
export const TRAIN_PICK_KEY = 'train.homeTrain' as const;

function isTrainId(v: string | null): v is HomeTrainId {
  return HOME_TRAINS.some((t) => t.id === v);
}

export function pickedTrain(): HomeTrainId | null {
  try {
    const v = localStorage.getItem(TRAIN_PICK_KEY);
    return isTrainId(v) ? v : null;
  } catch {
    return null;
  }
}

export function trainMode(): TrainMode {
  if (isNoTrain()) return 'off';
  return pickedTrain() ? 'fixed' : 'daily';
}

/** 這一天的星期該出哪一台（不看設定）。 */
export function dailyTrain(d: Date): HomeTrainId {
  return HOME_TRAINS[(d.getDay() + 6) % 7].id;
}

/** 首頁要顯示的那台：固定的優先，否則照星期。 */
export function homeTrain(d: Date): HomeTrainId {
  return pickedTrain() ?? dailyTrain(d);
}

/** 切模式。固定一台沒給 id 時，沿用已選的，沒選過就用今天那台。localStorage 例外忽略。 */
export function setTrainMode(mode: TrainMode, id?: HomeTrainId, today: Date = new Date()): void {
  setNoTrain(mode === 'off');
  if (mode === 'off') return;
  try {
    if (mode === 'daily') localStorage.removeItem(TRAIN_PICK_KEY);
    else localStorage.setItem(TRAIN_PICK_KEY, id ?? pickedTrain() ?? dailyTrain(today));
  } catch {
    // 忽略
  }
}
