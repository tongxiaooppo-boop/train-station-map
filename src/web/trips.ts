// 一日遊路線資料。文字來源 docs/trips/taiwan-v1.md（含查證紀錄）；只放查證過、圖也畫好的路線。
// 圖：public/trips/{id}-{1..6}.webp，由 scripts/slice-trip-art.py 產生。

export interface TripStop {
  time: string;
  name: string;
  note: string;
  /** Google 地圖搜尋文字；沒有就不放地圖按鈕。 */
  q?: string;
}

export interface Trip {
  /** {車站 id}{A、B、C}；進網址，定了不改。 */
  id: string;
  stationId: string;
  title: string;
  sub: string;
  /** 哪天不要去（醒目顯示）。 */
  avoid: string;
  /** 出發前要知道的事。 */
  tips: string[];
  /** 回到車站的時間。 */
  back: string;
  /** 清單縮圖用第幾景（1 起算）。 */
  cover: number;
  /** 查證日期 YYYY-MM-DD。 */
  checkedOn: string;
  stops: TripStop[];
}

export const TRIPS: Trip[] = [
  {
    id: '7360A', stationId: '7360', title: '九份金瓜石', sub: '礦山、老街、看海喝茶',
    avoid: '避開每月第一個週一（黃金博物館休館）',
    tips: ['公車要搭「788」。「788區」只到瑞芳車站，不上山。', '九份石階多，假日人很多。'],
    back: '16:30 搭公車 788 回瑞芳車站', cover: 5, checkedOn: '2026-12-11',
    stops: [
      { time: '09:30', name: '瑞芳車站', note: '搭公車 788 上山' },
      { time: '10:15', name: '黃金博物館', note: '65 歲以上免費，請帶證件', q: '新北市立黃金博物館' },
      { time: '11:30', name: '太子賓館', note: '日式老屋，12:30 吃午餐', q: '金瓜石太子賓館' },
      { time: '13:30', name: '九份豎崎路', note: '搭公車到九份老街，石階慢慢走', q: '九份 豎崎路' },
      { time: '15:00', name: '山坡茶館', note: '坐下來看海', q: '九份 茶館' },
      { time: '15:30', name: '喝茶吃芋圓', note: '休息夠了再下山', q: '九份 芋圓' },
    ],
  },
  {
    id: '4080A', stationId: '4080', title: '嘉義', sub: '檜木老屋、阿里山小火車',
    avoid: '避開週一（美術館休館）',
    tips: ['檜意森活村 10 點才開門，不用太早到。', '公車時刻是預估的，請提早幾分鐘到站牌。', '想逛文化路夜市，可以留到晚上再回家。'],
    back: '16:30 走回嘉義車站，約 5 分鐘', cover: 4, checkedOn: '2026-12-11',
    stops: [
      { time: '09:43', name: '嘉義車站', note: '搭公車，約 10 分鐘' },
      { time: '10:00', name: '檜意森活村', note: '日式木屋', q: '檜意森活村' },
      { time: '11:15', name: '北門驛', note: '阿里山小火車的老車站', q: '嘉義 北門驛' },
      { time: '11:40', name: '林鐵車庫園區', note: '看老火車頭', q: '阿里山林業鐵路車庫園區' },
      { time: '12:40', name: '火雞肉飯', note: '飯後走到噴水池、文化路吃豆花', q: '劉里長火雞肉飯 嘉義市東區光彩街414號' },
      { time: '14:45', name: '市立美術館', note: '可以坐著休息', q: '嘉義市立美術館' },
    ],
  },
  {
    id: '6070A', stationId: '6070', title: '池上', sub: '稻田、便當、大坡池',
    avoid: '避開週一、週二（藝術館休館）',
    tips: ['伯朗大道不能騎機車，電動機車也不行，會罰錢。請租腳踏車。', '稻子剛收割時，看不到稻浪。'],
    back: '16:00 騎回池上車站還車', cover: 3, checkedOn: '2026-12-11',
    stops: [
      { time: '10:00', name: '池上車站', note: '站前租腳踏車', q: '池上車站 腳踏車出租' },
      { time: '10:30', name: '伯朗大道', note: '汽車、機車不能進', q: '池上 伯朗大道' },
      { time: '11:15', name: '稻田大樹', note: '樹下拍照休息', q: '池上 金城武樹' },
      { time: '12:00', name: '池上便當', note: '在老火車廂旁吃', q: '池上飯包文化故事館' },
      { time: '13:30', name: '大坡池', note: '湖邊散步', q: '池上 大坡池' },
      { time: '14:30', name: '穀倉藝術館', note: '老穀倉改的', q: '池上穀倉藝術館' },
    ],
  },
];

export function tripById(id: string): Trip | undefined {
  return TRIPS.find((t) => t.id === id);
}

export function tripsOfStation(stationId: string): Trip[] {
  return TRIPS.filter((t) => t.stationId === stationId);
}
