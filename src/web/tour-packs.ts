// 一日遊套票：FunTOUR 固定發車、一人就能訂的巴士。放在觀光公車頁最下面，條數不算進觀光公車。
// 只收「從火車站走得到的地方上車」的；不寫票價時刻（常變動），哪天有位子看訂購頁。12-23 查訂購頁。
import type { ShuttleRegion } from './view';

export interface TourPack {
  id: string;
  name: string;
  /** 依目的地歸縣市。 */
  county: string;
  region: ShuttleRegion;
  /** 走得到上車地點的台鐵站 id。 */
  stationId: string;
  /** 上車地點，要看得出從哪個車站怎麼走。 */
  board: string;
  spots: string[];
  /** 哪幾天開；訂購頁沒寫清楚就不放。 */
  days?: string;
  note?: string;
  url: string;
}

export const TOUR_TEL = '03-591-0052';

const TAICHUNG = '臺中轉運中心 1 樓南投客運櫃台上車，台中火車站走 2 樓空橋就到';

export const TOUR_PACKS: TourPack[] = [
  {
    id: 'sml-classic', name: '日月潭一日遊（經典路線）', county: '南投縣', region: 'central', stationId: '3300',
    board: TAICHUNG, spots: ['日月町', '日月潭', '妮娜巧克力夢想城堡'], days: '週日、週一、週二',
    url: 'https://funtour.funpass.app/tour/7ykd',
  },
  {
    id: 'sml-checheng', name: '日月潭一日遊（車埕路線）', county: '南投縣', region: 'central', stationId: '3300',
    board: TAICHUNG, spots: ['車埕老街', '日月潭', '日月老茶廠'], days: '週四、週五、週六',
    url: 'https://funtour.funpass.app/tour/Zpg2',
  },
  {
    id: 'alishan', name: '嘉義到阿里山（單程）', county: '嘉義縣', region: 'south', stationId: '4080',
    board: '嘉義市立美術館旁上車，嘉義火車站前站沿中山路走約 5 分鐘', spots: ['二延平步道', '阿里山森林遊樂區'],
    note: '只有去程，回程要另外買', url: 'https://funtour.funpass.app/tour/bQyD',
  },
  {
    id: 'yilan', name: '宜蘭一日遊', county: '宜蘭縣', region: 'east', stationId: '1000',
    board: '台北轉運站 4 樓葛瑪蘭客運櫃台上車，在台北車站旁邊', spots: ['傳統藝術園區', '噶瑪蘭威士忌酒廠', '礁溪溫泉公園'],
    days: '週二不開，其他天都有', url: 'https://funtour.funpass.app/tour/kvqd',
  },
];
