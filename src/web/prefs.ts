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
