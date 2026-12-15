/**
 * 台鐵優惠（查火車頁「台鐵優惠」那一塊）。2026-12-15 整理，來源寫在各筆 src。
 * 常態的不寫期間；促銷、季節性的一定要填 from／to，過了 to 自動不顯示，剩 30 天內標「剩幾天」。
 * 改票價或期間：改這裡＋改 CHECKED；不確定的寫「以車站公告為準」，不要猜。
 */
export interface Deal {
  name: string;
  price: string;
  note: string;
  /** 促銷期間 YYYY-MM-DD（含當天）；常態優惠不填。 */
  from?: string;
  to?: string;
  /** 期間的白話說明（有 from／to 時必填）。 */
  period?: string;
  src: string;
}

export const DEALS_CHECKED = '2026-12-15';
export const TRA_URL = 'https://www.railway.gov.tw/';

export const DEALS: Deal[] = [
  {
    name: '敬老票、愛心票', price: '半價',
    note: '65 歲以上、身心障礙朋友買票半價，帶證件；刷敬老卡、愛心卡進站也是半價。',
    src: 'https://www.railway.gov.tw/tra-tip-web/tip/tip00C/tipC21/view?proCode=8ae4cac279f232440179f503099400b1&subCode=8ae4cac29272a98d01927ad963af13c6&lang=zh_TW',
  },
  {
    name: '悠遊卡、一卡通常客回饋', price: '回饋 10%–20%',
    note: '同一張卡一個月搭 11–20 次回饋 10%、21–40 次 15%、41 次以上 20%，下個月第一次出站自動加值。敬老卡、愛心卡、TPASS 月票不適用。',
    src: 'https://www.railway.gov.tw/tra-tip-web/tip/tip00C/tipC21/view?proCode=8ae4cac279f232440179f503099400b1&subCode=8ae4cac29272a98d01927ad963af13c6&lang=zh_TW',
  },
  {
    name: 'TR-PASS 周遊券', price: '3 日 2,400 元、5 日 3,200 元（優惠票半價）',
    note: '期限內各級列車不限次數；普悠瑪、太魯閣、EMU3000 自強號要先劃位。實名制，帶證件到車站窗口買，乘車日前 30 天起可買。本國學生另有 5 日 800 元、7 日 1,050 元。',
    src: 'https://www.railway.gov.tw/tra-tip-web/tip/tip00C/tipC21/view?proCode=8ae4cac3756b7b41017572e76e08178d&subCode=8ae4cac290dbd31e0190df32215903b5&lang=zh_TW',
  },
  {
    name: '平溪、深澳線一日週遊券', price: '全票 120 元、優惠票 60 元',
    note: '八斗子到菁桐之間一天內不限次數上下車，在車站買。票價以車站公告為準。',
    src: 'https://funpass.travel.taipei/product/info/6wlM?desc=AqZ8',
  },
  {
    name: 'Taiwan PASS 台鐵版', price: '半價 1,250 元（原價 2,500 元）',
    note: '含台鐵 3 日周遊券，加四大都會捷運、景區接駁各選一項。在 Klook、KKday、ibon 等通路買，限量，賣完為止。',
    from: '2026-09-01', to: '2026-12-31', period: '賣到 2026/12/31；要在 12/31 前用 APP 開通，開通後 365 天內使用',
    src: 'https://www.bnext.com.tw/article/92072/taiwan-pass-2026',
  },
  {
    name: '大學生優惠車票', price: '對號車 5 折、7 折或 8 折',
    note: '大專在學學生，坐 50 公里以上的指定對號車次，在官網、APP、超商、車站都能買，賣完為止。',
    from: '2026-08-17', to: '2027-08-16', period: '乘車日 2026/8/17–2027/8/16',
    src: 'https://www.railway.gov.tw/tra-tip-web/tip/tip00C/tipC21/view?proCode=8ae4cac29f6728ef019f6a9b514f0ceb&subCode=8ae4cac29f6728ef019f6a9e06f70cf0&lang=zh_TW',
  },
];

/** today（YYYY-MM-DD）看得到的優惠：常態的都在；促銷的在期間內才在，daysLeft＝到期還剩幾天（含當天）。 */
export function activeDeals(today: string, list: Deal[] = DEALS): (Deal & { daysLeft?: number })[] {
  const day = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  return list
    .filter((d) => (!d.from || d.from <= today) && (!d.to || today <= d.to))
    .map((d) => (d.to ? { ...d, daysLeft: day(d.to) - day(today) + 1 } : d));
}
