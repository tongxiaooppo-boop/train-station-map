/**
 * 吉祥車票（查火車頁「吉祥車票」那一塊）：兩個站名連起來是吉祥話。2026-12-15 整理。
 * 來源：英文維基 Auspicious train ticket（https://en.wikipedia.org/wiki/Auspicious_train_ticket），站代號都對過 stations.json。
 */
export interface LuckyTicket {
  /** 吉祥話，例：永保安康 */
  words: string;
  fromId: string;
  toId: string;
  from: string;
  to: string;
  note: string;
}

export const LUCKY_SRC = 'https://en.wikipedia.org/wiki/Auspicious_train_ticket';

export const LUCKY: LuckyTicket[] = [
  { words: '永保安康', fromId: '4200', toId: '4250', from: '永康', to: '保安', note: '最有名的一張，祝平安健康' },
  { words: '追分成功', fromId: '2260', toId: '3350', from: '追分', to: '成功', note: '送考生，兩站只隔一站' },
  { words: '榮華富貴', fromId: '1202', toId: '1207', from: '榮華', to: '富貴', note: '內灣線，富貴站就是為了配榮華改的名' },
  { words: '吉安壽豐', fromId: '6250', toId: '6220', from: '吉安', to: '壽豐', note: '吉祥、平安、長壽、豐收' },
  { words: '加祿東海', fromId: '5130', toId: '5110', from: '加祿', to: '東海', note: '加官晉祿、福如東海' },
  { words: '慶中台大', fromId: '3320', toId: '3300', from: '大慶', to: '臺中', note: '慶祝考上台大' },
  { words: '成功歸來', fromId: '3350', toId: '5010', from: '成功', to: '歸來', note: '送去當兵的人' },
  { words: '大肚成功', fromId: '2250', toId: '3350', from: '大肚', to: '成功', note: '祝懷孕順利' },
  { words: '林北台大', fromId: '4050', toId: '1000', from: '大林', to: '臺北', note: '台語玩笑話：「你爸讀台大」' },
];
