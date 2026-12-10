# R0 資料來源實查（Sonnet 版，2026-12-10 實測）

說明：所有「實測」都是 2026-12-10 在本機以 curl／Python 實際呼叫的結果；樣本在 `data/samples-sonnet/`。TDX 需金鑰的端點無法呼叫（不准註冊），其欄位來自 TDX 官方公開的 Swagger JSON（不需金鑰，`https://tdx.transportdata.tw/webapi/File/Swagger/V3/{群組GUID}`）。

重大發現（先講）：
1. **台鐵自己的 OpenData（ods.railway.gov.tw）完全不需金鑰，且實測有車站（含座標）、60 天逐日時刻表、全部起訖票價（含孩童票）**，足以取代 TDX 的車站／時刻表／票價。但**沒有線形（Shape）、沒有路線與站序（只有里程檔的路線名＋站）、沒有縣市欄位（要由地址前三字推）**。
2. TDX v3 `Station` **沒有縣市欄位**（Swagger 確認），縣市只能從 `StationAddress` 推。
3. ODS 時刻表的「方向」編碼是 1 順／2 逆，**與 TDX 的 0／1 不同**；`types.ts` 的 `direction: 0|1` 要換算。
4. 孩童票**不是**全票的固定進位半價（見 Q3），要直接用資料裡的 `childTktPrice`。
5. 全票資料裡同一對起訖站有「順行／逆行」兩列（環島兩個方向，里程差很多，例如臺北→中壢 39 km 與 836.9 km），要取較短里程那列。

---

## Q1 TDX 台鐵 API

結論：註冊（含 email 驗證與人工審核）後免費的「基礎會員」每月 3 點、每把金鑰 5 次／分，足夠一次性下載建置用資料；不帶金鑰實測直接 401，網頁「訪客模式」只限瀏覽器、每 IP 每日 20 次，不適用腳本。
來源：TDX 公共運輸-軌道 v3 Swagger（`https://tdx.transportdata.tw/webapi/File/Swagger/V3/5fa88b0c-120b-43f1-b188-c379ddb2593d`）；訂閱方案 `https://tdx.transportdata.tw/webapi/pricing/` 與 `/webapi/pricing/explanation/`（收費要點）；`https://github.com/tdxmotc/SampleCode`；data.gov.tw 資料集 161154 等。
需要金鑰：是。免費額度：基礎會員 0 元／月、虛擬點數 3 點／月、存取頻率 5 次／分／金鑰（銅級起 5 次／秒，200 元／月）；每帳號最多 3 把金鑰；取 token 端點每 IP 每分 20 次，token 效期 86400 秒。計點：Swagger 寫「計次 1,500 次／1 點、計量 150 MB／1 點」，收費要點寫次數與資料量「同時合併計算」，點數用到 105% 即停用。訪客模式：「限以瀏覽器存取、限基礎服務、每個來源 IP 每日至多 20 次」。
格式與欄位：（我們要的 → TDX v3 欄位；路徑前綴 `https://tdx.transportdata.tw/api/basic`，皆為 Swagger 內的實際 path）
- 車站 `GET /v3/Rail/TRA/Station`：回傳外層 `Stations[]`；id → `StationID`（也有 `StationUID`、`ReservationCode`）；name → `StationName.Zh_tw`、nameEn → `StationName.En`；lat/lng → `StationPosition.PositionLat/PositionLon`；`StationAddress`、`StationPhone`、`StationClass`（0特等…X非車）、`StationURL`。**無縣市欄位**。
- 路線 `GET /v3/Rail/TRA/Line`：`LineNo`、`LineID`、`LineName`、`LineSectionName`、`LineColor`、`IsBranch`、`LineGroup`、`LineURL`。
- 路線車站順序 `GET /v3/Rail/TRA/StationOfLine`：`StationOfLines[]`：`LineNo`、`LineID`、`Stations[]`：`Sequence`、`StationID`、`StationName`、`CumulativeDistance`（公里）。
- 線形 `GET /v3/Rail/TRA/Shape`：`Shapes[]`：`LineNo`、`LineID`、`LineName`、`Geometry`（WKT）。
- 起訖票價 `GET /v3/Rail/TRA/ODFare`（回 gzip 檔，只有 `health` 參數，無 OData 篩選）；另有單一 OD `GET /v3/Rail/TRA/ODFare/{OriginStationID}/to/{DestinationStationID}`。欄位見 Q3。
- 定期時刻表 `GET /v3/Rail/TRA/GeneralTrainTimetable`（單車次 `/TrainNo/{TrainNo}`）：`EffectiveDate`、`ExpireDate`、`SrcVersion`、`TimetableName`、`ValidityDesciption`；`TrainTimetables[]`：`TrainInfo`（`TrainNo`、`Direction`、`TrainTypeID`、`TrainTypeCode`、`TrainTypeName`、`TripHeadSign`、`StartingStationID/EndingStationID`、`OverNightStationID`、`TripLine`、`DailyFlag`、`ExtraTrainFlag`、`Note`…）、`StopTimes[]`（`StopSequence`、`StationID`、`ArrivalTime`「HH:mm」、`DepartureTime`）、`ServiceDay`（週一～日、國定假日、颱風日等 0/1）。
- 當日／指定日時刻表 `GET /v3/Rail/TRA/DailyTrainTimetable/Today`、`/DailyTrainTimetable/TrainDate/{TrainDate}`（說明：含今日起 60 天）、`/DailyTrainTimetable/TrainDates`（可用日期）；欄位同上，另有 `SuspendedFlag`、`ServiceType`，`StopTimes` 另有 `SuspendedFlag`。
- 車種 `GET /v3/Rail/TRA/TrainType`：`TrainTypeID`、`TrainTypeCode`、`TrainTypeName`。
數量：官方：Swagger 路徑 52 條（TRA 約 36 條）；Station 資料集頁標「每 4 小時」更新。實際筆數未實測（需金鑰）。
授權：data.gov.tw 資料集 161154 標「政府資料開放授權條款第 1 版」（WebFetch 取得）。TDX 另有服務使用原則：要建中繼／快取機制，不宜由網站端直接打 TDX（正符合本專案「預先下載成靜態 JSON」）。
更新頻率：Station 頁面標每 4 小時（官方）；其他端點未逐一確認。
證據：
```
$ curl -s -w "%{http_code}" https://tdx.transportdata.tw/api/basic/v3/Rail/TRA/Station
Valid API Key Required      -> HTTP 401   （不帶金鑰實測）
$ curl -s https://tdx.transportdata.tw/webapi/pricing/   （節錄）
基礎  "TWD 0 元/月| 虛擬點數：3 點/月| 存取頻率：5 次/分/金鑰| 預設會員等級"
銅級  "TWD 200~800 元/月| ... 存取頻率：5 次/秒/金鑰"
```
Swagger 說明原文：「…訪客模式，包含：限以瀏覽器存取，限使用【基礎服務】，且限制每個呼叫來源端IP每日存取至多20次」。GitHub README：「每個IP來源每分鐘最多呼叫20次」（token 端點）。
風險：①點數換算細節（資料服務定價表是圖片，未讀到逐端點點數）；一次性建置約數十次呼叫、數 MB～數十 MB，預估遠低於 3 點，但**未實測**。②5 次／分的限速需在腳本加 sleep。③2024 年起 TDX 才收費／限速，之後政策可能再改。④不得把金鑰放進前端或 repo。
信心：高（端點與欄位、方案、401 皆實測或官方原文）；點數實耗為中。

---

## Q2 台鐵自己的開放資料

結論：ODS（`ods.railway.gov.tw`）免金鑰、可直接 curl，車站（含座標與地址）、60 天逐日時刻表、全部起訖票價都有，可取代 Q1 的車站／時刻表／票價；取代不了線形、路線站序與縣市欄位（縣市要用地址推）。
來源：臺鐵 OpenData `https://ods.railway.gov.tw/tra-ods-web/ods`；data.gov.tw 資料集 33425（車站）、6138（時刻表）、6998（票價）、6999（里程）。
需要金鑰：否（全部實測 HTTP 200，無金鑰、無登入）。**無頻率上限公告**（頁面未載明；本次為各一次性下載）。
格式與欄位：
- 車站 `https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/0518b833e8964d53bfea3f7691aea0ee`（JSON，76 KB，246 筆）：`stationCode`（→ id，與 TDX 的 `StationID` 為同一套 4 碼，臺北=1000）、`stationName`、`stationEName`、`stationAddrTw`、`stationAddrEn`、`stationTel`、**`gps`（字串 "緯度 經度"，如 "25.04775 121.51711"，→ lat/lng）**、`haveBike`。無縣市欄位；地址前 3 字即縣市（245 筆有，僅 `1998 樹林調車場` 地址為空）。含非旅客站：`1001 臺北-環島`、`1998 樹林調車場`、`5170 枋野`、`5999 潮州基地`、`7140 新馬`（這 5 站沒有票價資料）。
- 里程 `.../f0906cb8dcee4dfd9eb5f8a9a2bd0f5a`（JSON，19 KB，298 列）：`lineName`、`fkSta`、`staMil`（km）。**這是唯一的「路線→站」資料**：路線 25 個，含西部幹線(119 站列)、東部幹線、南迴線、西部幹線(海線)、內灣線、六家線、平溪線、集集線、深澳線、沙崙線、成追線、舊山線、臺中港線等；無 TDX 那種 LineID／顏色。
- 時刻表 索引頁 `http://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/railway_schedule/JSON/list`（HTML，列出 60 個 `yyyyMMdd.json`，2026-12-10～2027-02-07，每天 03:40 左右更新）；單日檔例 `.../exceptionDataResource/8ae4c983a251f39e01a25c51fa9d66c1`（20261210.json）。**只有逐日檔，沒有「定期（general）」版本**。欄位：`TrainInfos[]`：`Train`（車次）、`CarClass`（車種碼，見 Q3）、`LineDir`（**1 順、2 逆**，開發手冊 v1.6 p.2）、`Line`（0 不經山海線、1 山線、2 海線、3 成追、4 山海）、`OverNightStn`、`Everyday`(Y/N)、`ExtraTrain`、`Type`(1定期/2加開/3郵輪/4專列)、`Bike`、`Cripple`、`Dinning`、`FoodSrv`、`Package`、`BreastFeed`、`Note`、`NoteEng`、`TimeInfos[]`：`Station`、`Order`、`ARRTime`、`DEPTime`（"HH:mm:ss"，跨午夜時刻重回 00:xx，**不是 >24:00**，需自行加 1440）。外層 `UpdateTime`。
- 票價 `.../b9acae0f5fbf4e689e6aaff2109241b0`（JSON，**171 MB**；官方說明「不定期更新」，data.gov.tw 修改日 2025-06-11）：見 Q3。
數量：實測：車站 246、里程 298 列、時刻表 60 天各一檔、票價 114,900 列。
授權：data.gov.tw 四個資料集欄位 `license: "1"`（= 政府資料開放授權條款第 1 版）、`cost: free`；ODS 站「使用規範」寫明可重製改作、不須另取得授權，**使用時應註明出處**。
更新頻率：時刻表每日（data.gov.tw 6138 `regularupdate 1 日`）；車站、里程、票價「不定期」。
證據：
```
$ curl -sL https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/0518b833e8964d53bfea3f7691aea0ee | head -c 300
[{"stationCode":"0900","stationName":"基隆","stationEName":"Keelung","name":"基隆","ename":"Keelung","stationAddrTw":"基隆市中山區中山一路 16 之 1 號","stationAddrEn":"No. 16-1, Zhongshan 1st Rd, ...","stationTel":"02-24263743","gps":"25.13191 121.73837","haveBike":"Y"},...
$ （同檔）臺北 1000 gps "25.04775 121.51711"；平溪 7335、菁桐 7336、內灣 1208、集集 3434、沙崙 4272、海科館 7361、八斗子 7362 皆在內
$ 20261210.json 開頭：{"TrainInfos":[{"Type":"1","Train":"2551","BreastFeed":"N",...,"LineDir":"2","Line":"2",...,"CarClass":"1131","Everyday":"Y","Note":"每日行駛。","TimeInfos":[{"Route":"","Station":"1210","Order":"1","DEPTime":"19:43:00","ARRTime":"19:43:00"},...
```
風險：①ODS 時刻表是逐日檔、最多 60 天，沒有 TDX 的 `ServiceDay` 星期型態；若網站要顯示「平日／假日」要自行用 `Everyday`＋`Note` 文字（例「逢週六、日及例假日停駛」）判斷，或每次重建只放當日／未來數日。②票價檔 171 MB 要流式處理，ODS 下載速度與穩定度未壓測。③無 SLA；`http://` 與 `https://` 兩種網址並存。④時刻表檔名 ID（GUID）會隨每日更新改變，必須先抓索引頁解析 `yyyyMMdd.json` 的連結。⑤索引頁是 HTML，格式改版會壞。
信心：高（全部實測）。

---

## Q3 車種與票價

結論：官方車種碼表（ODS 開發手冊 v1.6）與 TDX 的 `TrainTypeCode`（1太魯閣 2普悠瑪 3自強 4莒光 5復興 6區間 7普快 10區間快）都可歸成 tze／chu／local，票價資料已證實「自強級四碼相同價、復興＝區間快＝區間同價、普快另一檔更低價」；孩童票是 `childTktPrice` 欄位，**約半價但有 6% 的列比 ceil(全票/2) 多 1 元**，不能自己算。
來源：①ODS 時刻表開發手冊 V1.6 PDF `https://ods.railway.gov.tw/tra-ods-web/ods/download/devDoc/8ae4cac27f4c0348017f4dbdd21d0181`（p.8–9 CarClass 代碼表；文字層無中文，我是轉成圖片閱讀）；②TDX v3 Swagger（TrainType、ODFare）；③ODS 票價檔（實測）。
需要金鑰：否（ODS）／是（TDX）。
格式與欄位：
**(a) ODS `CarClass` → 三級（官方碼表，p.8–9）**
- tze（自強級）：1100 自強；1101 自強(太,障)＝太魯閣；1102 自強(腳,障)（推拉式）；1103 自強(障)（DMU3100 型柴聯）；1104 自強(專)；1105 自強(郵)；1106 自強(商專)；1107 自強(普,障)＝普悠瑪；1108 自強(PP障)；1109 自強(PP親)；110A 自強(PP障12)；110B 自強(E12)；110C 自強(E3)；110D 自強(D28)；110E 自強(D29)；110F 自強(D31)；110G 自強(3000障)；110H 自強(3000親障)。**110K 不在 v1.6 碼表內，但 2026-12-10 時刻表有 2 班（116、145，備註「第9~11節車廂為自由座車廂」），名稱為自強，歸 tze（信心中）。**
- chu（莒光級）：1110 莒光；1111 莒光(障)；1112 莒光(專)；1113 莒光(郵)；1114 莒光(腳)；1115 莒光(腳,障)。
- local（區間級）：1120 復興；1121 復興(專)；1122 復興(郵)；1130 電車(專)；1131 區間車；1132 區間快；1133 電車(郵)；1134 兩鐵(專)；1135 區間車(腳,障)；1140 普快車；1141 柴快車；1150 普通車(專)；1151 普通車；1152 行包專車；1154 柴客(專)；1155 柴客(郵)。
- 不載客（排除）：1270 普通貨車、1280 客迴、1281 柴迴、1282 臨時客迴、12A0 調車列車、12A1 單機迴送、12B0 試運轉、4200 特種(戰)、5230 特種(警)。
- 2026-12-10 時刻表實際出現的碼與班數（908 班）：1131×678、1132×86、110G×57、1108×21、1107×20、110H×11、1110×7、110A×7、1109×6、110F×4、1101×4、1150×2、1130×2、110K×2、1104×1。
- 注意：**普快車(1140/1141)的票價比區間低一檔**（見 (c)），三級分類會把它併入 local 而失真；目前時刻表中沒有 1140 班次（0 班），暫不影響，但程式碼要容許。
- 注意：舊版第三方整理表（GitHub DepickereSven/TRA-Information）把 1102 當太魯閣、1107 當普悠瑪、1108 當自強等，與官方 v1.6 不符（官方 1101=太魯閣、1107=普悠瑪），**不要用第三方表**。
**(b) TDX `TrainTypeCode` → 三級**（Swagger 列舉）：1太魯閣、2普悠瑪、3自強 → tze；4莒光 → chu；5復興、6區間、10區間快 → local；7普快 → local（同上注意）。TDX 的 `TrainTypeID` 欄位應與 ODS `CarClass` 為同一套 4 碼（外部第三方貼文有 TrainTypeID "1132"＝區間快，與 ODS 一致；**未用金鑰驗證**），建議以 `TrainTypeID`＋官方碼表為準。
**(c) 票價檔欄位（ODS 票價 JSON）**：每列 = 一對起訖站＋方向：`startStaCode`、`endStaCode`、`startStaName`、`endStaName`、`directionCode`（1／2）、`specLine`（全 null）、`mileage`、`trnClassTypeCount`（全為 9）、`details[]`：`trnclassCode`、**`adultTktPrice`（全票）**、**`childTktPrice`（孩童票）**、`iChildTktPrice`／`adultTkt9Price`／`childTkt9Price`／`discountPrice`（實測全為 null）。`trnclassCode` 九種：11、1、2、3（四者同價）→ tze；4 → chu；5、10、6（三者同價）→ local；7 → 普快（更低價）。TDX `ODFare` 對應：`TrainType`（同上簡碼）、`Fares[]`：`TicketType`（1一般票…）、`FareClass`（1成人、**3孩童**、2學生、4敬老、5愛心、6愛心孩童…）、`CabinClass`、`Price`。
**(d) 孩童票**：實測全部 1,034,100 筆（全票、孩童票皆非空）的 `childTktPrice` 相對 `adultTktPrice`：等於 `ceil(全票/2)` 的 972,162 筆（94.0%），多 1 元的 61,938 筆（6.0%），沒有少於者。例：全票 338 → 孩童 170（ceil=169）；全票 1894 → 948（ceil=947）；全票 34 → 17；全票 11 → 6。**找不到官方明文的進位規則**（未能取得運送規則原文）；推測是由未四捨五入前的原始票價取半再進位，不是由已取整的全票推導。**結論：不要自己算，直接取 `childTktPrice`；若只存全票（types.ts 只有全票），顯示孩童票時最多差 1 元，需標示「約」或另存。**
數量：票價 114,900 列（241 起站 × 241 迄站；每一對在兩個方向各一列，共 782 對只有一列）；去重取較短里程後 57,841 組有序起訖對。
授權：政府資料開放授權條款第 1 版（data.gov.tw 6998，`license: 1`）。
更新頻率：不定期（data.gov.tw 修改日 2025-06-11）。
證據：
```
票價首列：{"startStaCode":"0900","endStaCode":"0910","startStaName":"基隆","endStaName":"三坑","directionCode":2,"specLine":null,"mileage":1.5,"trnClassTypeCount":9,"details":[{"trnclassCode":11,"adultTktPrice":34,"childTktPrice":17,"iChildTktPrice":null,...},{"trnclassCode":4,"adultTktPrice":26,"childTktPrice":13,...},{"trnclassCode":5,"adultTktPrice":22,...},{"trnclassCode":7,"adultTktPrice":11,"childTktPrice":6,...}]}
臺北1000→中壢1100 兩列：mileage 39（價 132/102/85/41）與 mileage 836.9（價 2018/1558/1301/887）
```
風險：①三級分類遺漏「普快」低價檔，及 110K 等新碼；建議程式遇到未知碼時停下警示而非默默歸類。②方向兩列要取最短里程（驗證：臺北↔臺中里程與價格雙向相同（164.6 km／500 元）；但是否永遠等於實際搭乘價——比如搭東部線繞行，臺鐵以實際行駛路徑計價——**未驗證**，環島跨東西部的票價有疑義時要查官方售票規則）。③TDX 的 `FareClass` 與 ODS `childTktPrice` 是否完全一致未驗證。④孩童票進位規則缺官方出處。
信心：碼表高（官方 PDF 原文）；三級歸類中；孩童票欄位高、進位規則低。

---

## Q4 景點

結論：觀光署「觀光資訊資料庫」的景點 JSON 免金鑰可直接下載，5,944 筆、全部有座標與描述與縣市；開放時間只有 1,596 筆有簡短文字（`ServiceTimeInfo`），結構化營業時間只有 167 筆；TDX Tourism 是同一批資料的 API 版，需金鑰、沒有比較好。
來源：data.gov.tw 資料集 7777「景點－觀光資訊資料庫」；下載 `https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Attraction-json.zip`（V2.1 標準；注意目錄是 `XMLReleaseAll_public/v2.0/`，舊網址 `XMLReleaseALL_public/scenic_spot_C_f.json` 已 404）。
需要金鑰：否（實測 HTTP 200，3.0 MB zip）。
格式與欄位：zip 內 `AttractionList.json`（15.6 MB，UTF-8 BOM）、`AttractionServiceTimeList.json`（126 KB）、`AttractionFeeList.json`、schema CSV。我們要的 → `AttractionList.json` 的 `Attractions[]`：id → `AttractionID`（格式為 `Attraction_345040000G_000001`，**與 types.ts 範例 `C1_315080500H_000001` 不同**）；name → `AttractionName`；lat/lng → `PositionLat`/`PositionLon`（5,944 筆全有值，皆在台灣範圍內）；address → `PostalAddress`{`City`,`Town`,`ZipCode`,`StreetAddress`}（`StreetAddress` 有值 5,422 筆）；縣市 → `PostalAddress.City`；desc → `Description`（5,944 筆有，平均約 223 字，要截到 200 字）；hours → `ServiceTimeInfo`（文字，1,596 筆有，例「每日開放」）或 `AttractionServiceTimeList.json` 的 `ServiceTimes[]`（星期、起訖時間，只有 167 個景點）；另有 `AttractionClasses`（類別碼）、`Images`、`WebsiteURL`、`Telephones`、`TrafficInfo`、`ParkingInfo`、`FeeInfo`、`UpdateTime` 等。**沒有 Google place id**。
數量：實測 5,944 筆（外層 `UpdateTime` 2026-12-10T02:30:03+08:00，`ProviderID` A15010000H）。縣市分布：新北 634、臺南 519、新竹縣 499、臺中 492、雲林 381、臺北 375、高雄 322、彰化 304、花蓮 286、桃園 279、臺東 253、嘉義縣 241、金門 224、苗栗 209、宜蘭 168、南投 168、澎湖 143、屏東 122、基隆 98、連江 85、嘉義市 79、新竹市 63。名稱含「市場／夜市」的有 69 筆（會與 Q5 重複）。
授權：政府資料開放授權條款第 1 版（data.gov.tw 7777 `license: 1`、免費）。
更新頻率：每日（data.gov.tw 與檔內 `UpdateInterval: 86400`）。
證據：
```
$ curl -sL https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Attraction-json.zip -o a.zip  -> 200, 3014578 bytes
manifest.csv: AttractionList.json 景點基本資料 /Attractions；AttractionServiceTimeList.json /AttractionServiceTimes；AttractionFeeList.json /AttractionFees
{"UpdateTime":"2026-12-10T02:30:03+08:00","UpdateInterval":86400,"Language":"Zh_tw","ProviderID":"A15010000H","Attractions":[{"AttractionID":"Attraction_345040000G_000001","AttractionName":"太平山國家森林遊樂區","PositionLat":24.5574676798311,"PositionLon":121.49949962026885,"PostalAddress":{"City":"宜蘭縣","Town":"大同鄉","ZipCode":"267","StreetAddress":"太平巷58之1號"},...
```
TDX Tourism：未實測（需金鑰）。Swagger 清單中有「觀光-POI v3」「觀光-住宿 v3」（advanced 分類），欄位命名與上面完全相同（`AttractionID`…），判斷是同源資料；TDX 的優點只有 OData 篩選與 API 形式，對「一次性下載整包」沒有好處，且需金鑰。
風險：①景點品質參差（含「天仁便利商行」這類非景點的情形在 OSM；觀光署資料中也有餐廳／商店型 POI，需用 `AttractionClasses` 過濾，未逐類驗證）。②景點含離島（金門 224、澎湖 143、連江 85）與台鐵無關，建站半徑 2 km 內自然過濾。③15.6 MB 原檔較大，只留需要欄位後可降至數 MB。④`AttractionID` 格式與 types.ts 範例不同，不影響功能但文件範例要改。
信心：高。

---

## Q5 菜市場

結論：**全國性名冊有，但沒有座標，且我這邊下載失敗（被 Cloudflare 擋）**；縣市層級的名冊多為 CSV／JSON 只有名稱與地址（實測臺北、臺南、高雄皆無座標），需地址轉座標；OSM 的 `amenity=marketplace` 約 973 筆（含夜市與非傳統市場），單靠它不夠但可補座標與缺漏。
來源：①經濟部中部辦公室「公有零售市場基本資料」data.gov.tw 59855（CSV `https://www.cto.moea.gov.tw/OD/零售市場基本資料.csv`）。②各縣市（見下表）。③Overpass。
需要金鑰：否。
格式與欄位：
- ①全國名冊：欄位（官方）`序號、縣市、市集名稱、營業時間、市集地址、備註`，**無座標**；修改日 2023-09-25、更新「不定期」。**實測 curl 回 HTTP 403（Cloudflare 擋，頁面訊息稱 SQL command or malformed data）**，我沒有用偽造 User-Agent 等方式繞過（依規定不繞過），所以**筆數與內容未驗證**。可請使用者用瀏覽器下載該 CSV，或改試 data.gov.tw 的 `resourceDownloadUrl` 對應的鏡像。
- ②縣市層級（只實查可取得者；其餘未逐一查）：
  - 臺北市：data.gov.tw 130556「108年臺北市各區公有零售市場面積、租金及員工人數」（data.taipei CSV；欄位 `行政區、市場別、市場地址、…`），**實測 47 筆**；另 130555 攤位數（有市場名稱）、132159 臺北市民有市場（名稱、地址、攤鋪位數）。**無座標**。
  - 臺南市：53576「臺南市公有零售市場名冊」（JSON `https://soa.tainan.gov.tw/Api/Service/Get/672b1e66-1460-48f0-9e5f-62b7a4fc9e44`；欄位 `市集名稱、CountyCode、AreaCode、Village、StreetDoorPlate、營業狀況、規劃攤鋪位數、連絡電話`），**實測 59 筆**（58 營業中、1 重建中）。無座標。
  - 高雄市：47007「高雄市公有零售市場」（JSON `https://openapi.kcg.gov.tw/Api/Service/Get/daec9f26-fb4a-4448-9389-3c4a291a5c44`；欄位 `Seq、行政區域代碼、市場名稱、市場地址、電話`），**實測 41 筆**。無座標。
  - 桃園市：26075「桃園市內公有零售市場」（CSV；欄位 `各區、市場名稱、地址、市場介紹、特色說明、休市日`）。僅確認資料集存在，內容與筆數未下載；搜尋結果稱最後更新較舊，data.gov.tw 顯示修改日 2026-12-05。
  - 新北市：搜尋結果提到 89843「新北市公有零售市場」，但 data.gov.tw API 回「Not Available」，**查無可用結果**；125838「新北市公有攤販集中場清冊」存在（CSV，欄位 `item、public_open－air_market、county、countycode、town、areacode、address、phone、types`），但是攤販集中場。
  - 臺中市：搜尋結果指經發局網站只有市場名單頁，開放資料有蔬果價格與民有市場名冊（84357，API 回 Not Available），**公有零售市場開放資料集：查無**。
  - 其餘 16 縣市：**未查（時間與範圍所限，未逐縣市驗證）**。
- ③OSM（Overpass，bbox 台灣本島 `(21.8,119.9,25.4,122.1)`，離島如澎湖不在內）：`nwr["amenity"="marketplace"]` 共 **973 個元素（node 203、way 756、relation 14）**，其中有 `name` 893；名稱含「市場」588、「夜市」155、「黃昏」100、「菜市」51、「果菜」32、「魚市」20、「早市」7、「花市」5；不含「夜市」的有名稱者 738。含少量非市場（例：「李連商號」「天仁便利商行」「旺旺來金紙大賣場」）；也含已歇業標注（「大同夜市(已歇業)」）。way/relation 需取 `center` 才有點座標。`market=*` 子類型幾乎沒人填（僅 4 筆）。
數量：見上；全國公有市場總數無官方數字可引（**未驗證**；僅實查三市合計 147 筆）。
授權：政府名冊多為政府資料開放授權條款第 1 版（59855、53576、47007 的 `license: 1`）；OSM 為 ODbL（需標註 © OpenStreetMap contributors，且衍生資料庫有相同方式分享義務）。
更新頻率：全國名冊不定期（修改日 2023-09）；臺南 2026-04（每年）、高雄 2025-06（不定期）、臺北 2026-10（不定期）；OSM 持續。
證據：
```
$ curl -sL https://www.cto.moea.gov.tw/OD/%E9%9B%B6...csv -> HTTP 403 text/html （Cloudflare "you have been blocked"）
$ Overpass（https://maps.mail.ru/osm/tools/overpass/api/interpreter）
  data=[out:json][timeout:60];nwr["amenity"="marketplace"](21.8,119.9,25.4,122.1);out count;
  -> "nodes":"203","ways":"756","relations":"14","total":"973"
臺南 JSON 首筆：{"市集名稱":"頂洲市場公有零售市場","CountyCode":"67000","AreaCode":"67000130","Village":"三慶里","StreetDoorPlate":"頂洲路114號",...}
```
（`overpass-api.de` 在本機連線逾時；`overpass.kumi.systems` 回錯誤；只有 `maps.mail.ru` 的鏡像可用。正式腳本建議重試多個端點、並加快取。）
合併後涵蓋估計：**未能量化**（缺全國名冊筆數與其他縣市資料）。僅能說：公有名冊（約 3 市就 147 筆，全國預期數百筆）＋OSM（973，含夜市／民有／重複）合併去重後，應涵蓋大多數有名稱的傳統／公有市場，但名冊要經 Q6 地址轉座標，轉不到的需手動處理；OSM 的缺漏（沒被標註的市場）無法估計。信心：低。
風險：①全國名冊 403 無法驗證；②座標全要自己轉；③OSM 含夜市與非市場；④OSM 與名冊需用名稱＋距離去重；⑤`amenity=marketplace` 不等於「菜市場」，需用名稱關鍵字過濾（「市場」「菜市」「黃昏」…）；⑥Overpass 公共端點不穩。
信心：中（個別資料集實測、整體涵蓋低）。

---

## Q6 地址轉座標

結論：三個免費選項都不理想：TGOS 全國門牌地址定位需申請帳號與審核（細節與配額我查不到官方現行文字）；Nominatim 免申請但實測對台灣門牌地址命中差，且 3,000 筆批次違反使用政策精神；國土測繪中心我查無公開的免申請地址定位 API。建議：先用 TGOS 申請，備案是用市場名稱＋區在 OSM 比對。
來源：TGOS MAP API 文件 `https://api.tgos.tw/TGOS_MAP_API/docs/site/web/Application`、`.../AddrLocate`；Nominatim 政策 `https://operations.osmfoundation.org/policies/nominatim/`；Nominatim 實呼叫。
需要金鑰：TGOS 是（APPId＋APIKey，需 TGOS 帳號，線上申請審核通過；以網域或 IP 驗證，IP 變更須重新申請）；Nominatim 否；國土測繪中心：查無。
格式與欄位：TGOS 地址定位（Web API 的 `locator.locateTWD97`，回傳 TWD97 座標，可指定 `oSRS`：EPSG:4326／3825～3828）；「若無精確符合，回傳相似度最高之地址位置」（官方文件原文）——**這意味著可能回傳錯誤位置，需檢查比對層級**。批次與每日配額：官方頁面**未載明**；第三方文章稱舊的「批次門牌地址比對服務」每日 10,000 筆，但 2025 年更新的文章稱舊批次服務 API Key 已失效，須改申請「全國門牌地址定位服務」；**現行配額未驗證**。
數量：約 3,000 筆：Nominatim 在 1 次／秒下約 50 分鐘，但政策要求一次性小批次、單執行緒、需本地快取；是否算「小批次」是模糊的。
授權：Nominatim：ODbL，須標註出處；禁止轉售地理編碼結果。TGOS：未查到結果資料的再利用條款（未驗證）。
更新頻率：不適用。
證據：
```
Nominatim（UA 為一般研究用名稱，間隔 2 秒，共 5 次一次性測試）
q=臺北市松山區八德路四段679號   -> []
q=松山市場, 松山區, 臺北市        -> []
q=八德路四段 679號, 松山區, 臺北市 -> []
q=楠梓區 楠梓路 116號 高雄市      -> 回傳 postcode 116（臺北文山區的郵遞區號點，lat 24.99,lon 121.56）→ 完全錯誤
```
風險：①Nominatim 台灣門牌覆蓋極差，錯誤命中比空結果更危險；②TGOS 申請審核時間與條款未知；③地址轉座標準確度需抽查；④國土測繪中心服務：**查無**（搜尋結果僅有圖層資訊 API `api.nlsc.gov.tw/other/MapLayerInfo`，與門牌無關）。⑤Google Geocoding 不在題目範圍，且費用與條款不同，未評估。
信心：低～中（Nominatim 實測；TGOS 細節查不到官方原文）。

---

## Q7 線形資料

結論：TDX `Shape`（WKT）是否涵蓋五條支線**無法驗證（需金鑰）**，但 TDX 的 `Line` 資料有 `IsBranch` 欄位且 ODS 里程檔證實這五線都存在；OSM 以 `name` 標註的 `railway=rail` way 五條支線都有，足以當補線來源。
來源：TDX Swagger `/v3/Rail/TRA/Shape`；ODS 里程檔；Overpass（`maps.mail.ru` 鏡像）。
需要金鑰：TDX 是；OSM 否。
格式與欄位：TDX：`Shapes[]`：`LineNo`、`LineID`、`LineName`、`Geometry`（WKT，需自行解析成 [lat,lng] 折線，WKT 為 lng lat 順序，要對調）。OSM：`way` 的 `geometry` 為點列表。
數量：OSM 實測（以 `name` 精確比對，way 數與粗估長度；長度為點對距離總和，含雙線／側線時會高估）：平溪線 45 way（~13.8 km；實際約 12.9 km）、內灣線 84 way（~35.5 km；內灣線約 27.9 km）、六家線 24 way（~6.8 km）、沙崙線 12 way（~11.9 km，實際約 5.3 km，疑含重複或側線）、深澳線 9 way（~5.0 km）、集集線 142 way（~31.0 km；實際 29.7 km）。bbox 內 `railway=rail` way 共 6,486 條（含高鐵、側線、調車場）。
授權：TDX：政府資料開放授權；OSM：ODbL（須標註出處與相同方式分享）。
更新頻率：TDX 未查；OSM 持續。
證據：
```
Overpass: way["railway"="rail"]["name"="平溪線"](21.8,119.9,25.4,122.1);out geom;  -> 45 ways
         ...["name"="內灣線"] 84、["name"="六家線"] 24、["name"="沙崙線"] 12、["name"="深澳線"] 9、["name"="集集線"] 142
深澳線 bbox(25.10,121.78,25.14,121.86) 內：宜蘭線 44 way、深澳線 9 way（usage=branch）、另有廢棄的瑞猴自行車道等 abandoned 軌道
TDX Shape：未實測：需金鑰
```
風險：①TDX Shape 若只有幹線＋少數支線，需要以 OSM 補，且兩者坐標精度不同、接合處會有微小錯位；②OSM 的 way 含雙線、側線、調車場、廢線（`abandoned`/`disused` 要排除），需用 `railway=rail`＋`name`＋`usage` 過濾；③OSM 以 way 為單位，要自己串接成連續折線，並簡化點數；④我只實測了名稱比對，沒有逐條檢查是否全線連通（例如深澳線是否到海科館）。
信心：中（OSM 部分）／低（TDX 部分，未實測）。

---

## Q8 資料量估計

結論：ODS 單日時刻表 908 班、21,028 個停靠點，原檔 2.0 MB；轉成我們的格式約 0.4 MB（gzip 約 113 KB）。票價去重後 57,841 組有序起訖對，每起站一檔共 241 檔，總計約 2.4 MB（平均約 9.8 KB／檔，gzip 約 2.3 KB／檔）。
來源：本次實測（ODS 20261210.json、ODS 票價檔）。
需要金鑰：否。
格式與欄位：時刻表以 ODS 實測；TDX 的 GeneralTrainTimetable 大小**未實測（需金鑰）**。
數量：
- 每天班次：2026-12-10 共 908 班（`Everyday=Y` 864、`N` 44），停靠點 21,028 個（平均每班 23 站）；原檔 2,044,434 bytes（gzip 199,168）。
- 轉成 types.ts 的 `Timetable` 簡化格式（車次、車種碼、方向、[stationId, arr分, dep分]），保守估計單日約 410 KB、gzip 約 113 KB（實際 `Train`／`TrainStop` 物件含欄位名後約 1.5～2 倍；若用陣列壓縮格式則如上）。若存 60 天逐日檔約 25 MB（未壓縮）。
- 票價：ODS 114,900 列，去重（同一起訖取較短里程）後 57,841 組有序對；每起站一個檔 `{迄站: {tze, chu, local}}`：241 檔，單檔 約 9.8 KB（最大 9.9 KB），合計 2.36 MB，gzip 合計 560 KB。
- 其他：車站 246 筆（76 KB）；景點 5,944 筆（只留欄位後預估 2～4 MB，未實際輸出）。
授權／更新頻率：同 Q2。
證據：Python 對下載檔計算（以上數字均為實測輸出）：`908 trains`、`21028 stoptimes`、`our-format day json 410585 gz 113223`、`origins 241 avg 9811 max 9877 total 2364605 gzip total 560429`、`unique OD 57841`。
風險：①「定期時刻表」在 ODS 不存在，只有逐日檔，網站若要顯示每日差異需要每日重建或存多天；②跨午夜車次時刻要加 1440；③ODS 的車站集合（240 站有班次）比票價（241 站）少 1 站，與車站清單 246 的差異是非旅客站與調車場。
信心：高（實測）；TDX 版大小未知。

---

## 建議

資料來源選擇（以「不用金鑰、可重現」為優先）：
1. **車站**：ODS 車站 JSON（246 筆，濾掉 `1001`、`1998`、`5170`、`5999`、`7140`；座標用 `gps` 字串拆開；縣市取 `stationAddrTw` 前 3 字，如「基隆市」、「新北市」，轉成 `county`）。與 TDX 的 `StationID` 相同編碼，之後可不用 TDX。
2. **路線／站序**：ODS 里程檔提供「路線名→站」與里程，可建 `RailLine.stationIds`；但**沒有顏色**（要自己定）、沒有 LineID（要自訂 id）。若要 TDX 的 `LineID`／`LineColor`／`StationOfLine`，才需要註冊 TDX。
3. **線形**：TDX Shape（需金鑰，是否涵蓋支線待驗證）為主、OSM 補支線；若不想註冊，改用 OSM 全部自行抽取（需處理 way 串接與過濾）。
4. **時刻表**：ODS 逐日檔（免金鑰、60 天、含 `Note`、`Everyday`）。要注意方向碼（1順／2逆 ↔ types.ts 的 0/1）、跨午夜、車種碼歸類。若要「定期（general）」版本才需要 TDX。
5. **票價**：ODS 票價檔（171 MB，流式處理）；取較短里程那列；tze＝`trnclassCode` 3（或 1、2、11 皆同價）、chu＝4、local＝6（5、10 同價）；普快 7 另論。孩童票用 `childTktPrice`，不要自己算半價。
6. **景點**：觀光署 `Attraction-json.zip`（免金鑰），用 `PostalAddress`、`PositionLat/Lon`、`Description`（截 200 字）、`ServiceTimeInfo`。
7. **菜市場**：全國名冊（經濟部）＋縣市名冊＋OSM 合併；全國名冊需由使用者手動下載（我被 403 擋）；座標需 Q6。

還缺的資料：
- 全國公有零售市場名冊的實際內容與筆數（403，未驗證）；其餘 16 縣市名冊；各名冊的座標。
- TDX Shape 是否涵蓋五條支線；TDX `LineID`／`LineColor`；TDX 一般時刻表大小。
- TGOS 現行配額與是否有每日上限；內政部國土測繪中心有無免申請的地址定位 API。
- 孩童票進位的官方規則與出處。
- 110K 等新車種碼的官方名稱（v1.6 碼表之後新增）。

需要使用者做的事：
1. 決定是否要註冊 TDX（免費基礎會員；需 email 驗證＋人工審核）：只有要線形（Shape）、LineID／顏色、定期時刻表時才需要；僅靠 ODS＋OSM 也能做出 MVP。我（研究員）依規定沒有註冊也沒有使用金鑰。
2. 用瀏覽器下載經濟部「公有零售市場基本資料」CSV（`https://www.cto.moea.gov.tw/OD/零售市場基本資料.csv`），因為腳本被 Cloudflare 擋 403。
3. 申請 TGOS 帳號與「全國門牌地址定位服務」API（需審核，且確認每日配額）；若不想申請，需決定市場座標改用 OSM 名稱比對、或接受缺座標的市場不顯示。
4. 決定 `types.ts` 的 `Train.direction` 與 ODS 的 `LineDir`（1順/2逆）如何對應，以及是否需要 `普快` 這個第四級票價。
