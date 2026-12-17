# 坐火車逛逛

**手機用的台鐵車站周邊地圖。** 選一個車站，就看到走路 2 公里內有什麼景點、宮廟、小吃、菜市場和夜市，也能查直達車次、票價和捷運怎麼坐。另外有 60 條排好時間的火車一日遊。

### 👉 直接使用：<https://twtrain.pages.dev>

不用安裝、不用註冊、沒有廣告。用手機開，可以「加到主畫面」當 App 用。（備用網址：<https://tongxiaooppo-boop.github.io/train-station-map/>）

程式碼全部開放，採 MIT 授權：歡迎下載、修改、架自己的版本。

## 畫面

| 首頁 | 一日遊 | 照著走的行程 |
|:---:|:---:|:---:|
| <img src="docs/screenshots/home.webp" width="250" alt="首頁：選車站、我附近、查火車、一日遊、菜市場、出站就逛"> | <img src="docs/screenshots/trips.webp" width="250" alt="一日遊清單，分北中南東"> | <img src="docs/screenshots/trip.webp" width="250" alt="嘉義一日遊行程，每一站有時間和插圖"> |
| **選車站** | **車站周邊** | **查火車** |
| <img src="docs/screenshots/pick.webp" width="250" alt="依分區選車站"> | <img src="docs/screenshots/station.webp" width="250" alt="臺南站附近的景點、宮廟、小吃、市場數量，下面接一日遊"> | <img src="docs/screenshots/train.webp" width="250" alt="臺南到臺北的下一班車與票價，下面寫到臺北站可以轉哪些捷運"> |
| **吃東西** | **宮廟** | **出站就逛** |
| <img src="docs/screenshots/food.webp" width="250" alt="臺南站附近的名店地圖與清單"> | <img src="docs/screenshots/temple.webp" width="250" alt="臺南站附近的宮廟地圖與清單"> | <img src="docs/screenshots/stroll.webp" width="250" alt="出站走幾分鐘就到的景點"> |

## 功能

- **242 個車站**：景點、宮廟、小吃與名店、菜市場、夜市，依距離排序，每個地點都能開 Google 地圖或步行導航。
- **一日遊 60 條**：每一站幾點到、怎麼走、要避開星期幾。
- **查火車**：直達班次、行車時間、全票與優待票價，有 7 天內的時刻表，每天自動更新。到站可以轉哪些捷運、高鐵也會寫出來。
- **捷運・輕軌**：北北桃、臺中、高雄共 14 條線。選起訖站，告訴你怎麼坐、在哪一站換車、最晚幾點前要上車，並畫在地圖上。轉乘站用線牌標出可以換的捷運、台鐵、高鐵（選站時可以開關）。
- **台灣好行・觀光公車**：車站可以轉搭的觀光公車路線、沿途景點和服務電話。
- **我附近**：找最近的車站和店家。位置只在你的手機裡計算，不會上傳，也不會存下來。
- **大字模式**：給長輩用。

## 自己架一份

需要 [Node.js](https://nodejs.org/) 22 以上。不用申請任何金鑰。

```
git clone https://github.com/tongxiaooppo-boop/train-station-map.git
cd train-station-map
npm install
npm run data   # 下載台鐵開放資料並整理，約 1–5 分鐘
npm run dev    # 開啟畫面上顯示的網址
```

其他指令：`npm test` 跑測試，`npm run build` 產生可以放到任何靜態空間的 `dist/`。

### 放到自己的 GitHub Pages（免費、每天自動更新）

1. 按右上角 **Fork**。
2. 在你的 repo：**Settings → Pages → Source** 選 **GitHub Actions**。
3. 到 **Actions** 分頁按同意啟用，再選 **build-and-deploy**，同意啟用後按 **Run workflow**。

完成後網址是 `https://你的帳號.github.io/train-station-map/`。想同時放 Cloudflare Pages，在 Secrets 加 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`，並在 Variables 加 `CF_PROJECT`（你的專案名稱）。

## 想改內容，看這裡

| 想改什麼 | 檔案 |
|---|---|
| 一日遊路線（時間、說明、提醒） | `src/web/trips.ts`，插圖在 `public/trips/` |
| 捷運・輕軌（路線、首末班、轉乘站） | `data/curated/metro.json` |
| 台灣好行・觀光公車 | `data/curated/shuttles.json` |
| 補小吃店 | `data/curated/snacks-extra.json` |
| 補市場 | `data/curated/markets-extra.json` |
| 宮廟 | `data/curated/temples.json` |
| 畫面與樣式 | `src/web/`（TypeScript，沒有用框架；地圖是 Leaflet） |
| 距離、票價、時刻表計算 | `src/shared/` |
| 資料下載與整理 | `scripts/` |
| 設計決定與原因 | `docs/DECISIONS.md` |

改完 `data/` 的檔案要重跑 `npm run data`。

發現店家歇業、資料寫錯，或想推薦路線，歡迎開 [Issue](https://github.com/tongxiaooppo-boop/train-station-map/issues) 或送 Pull Request。

## 資料來源

| 資料 | 來源 | 授權 |
|---|---|---|
| 車站、逐日時刻表、票價 | 國營臺灣鐵路公司 開放資料（ODS） | 政府資料開放授權條款第 1 版 |
| 路線、站序、線形 | 交通部 TDX 運輸資料流通服務 | 政府資料開放授權條款第 1 版 |
| 捷運、輕軌的路線、站間時間、首末班 | 交通部 TDX 運輸資料流通服務、臺北大眾捷運公司；淡海、安坑輕軌的時刻查自新北捷運公司官網 | 政府資料開放授權條款第 1 版（新北捷運官網只取用時刻） |
| 台灣好行・觀光公車 | 交通部觀光署台灣好行網站、各縣市政府網站 | 只取用路線、停靠站、電話等事實資訊 |
| 宮廟 | 內政部全國宗教資訊網、文化部文化資產局、OpenStreetMap | 政府資料開放授權條款第 1 版／ODbL |
| 景點、餐飲 | 交通部觀光署 觀光資訊資料庫 | 政府資料開放授權條款第 1 版 |
| 傳統小吃 | © OpenStreetMap contributors，加上人工補充 | ODbL |
| 零售市場、夜市名冊 | 經濟部商業發展署（2024-11 版） | 政府資料開放授權條款第 1 版 |
| 市場座標 | © OpenStreetMap contributors、Nominatim | ODbL |
| 底圖 | © OpenStreetMap contributors | ODbL |

「名店」標示的 500 碗、500 盤、500 甜、米其林必比登等名稱屬於各主辦單位，本站只標示入選，與主辦單位無關。一日遊插圖以 AI 繪製，和實景會有出入。

時刻與票價以台鐵官網為準；店家公休、營業時間可能變動，出發前請再確認。本站不是台鐵官方網站。

## 授權

程式碼採 MIT 授權（見 [LICENSE](LICENSE)）：可以自由使用、修改、散布，包含商業用途，保留授權聲明即可。資料不在 MIT 範圍內，依上表各來源的授權條款使用。
