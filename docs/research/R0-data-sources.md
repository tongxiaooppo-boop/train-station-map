# R0 台鐵地圖資料來源實查

查核日期：2026-12-10（臺灣時間）。實測皆為公開來源的免金鑰請求。「官方」表示依來源機關公布的規格或統計，「估計」表示依已列出的假設推算。指令採 PowerShell，回應片段省略無關欄位。

## Q1

結論：TDX 臺鐵 v3 提供所需的七種資料，其中車站縣市須從地址或行政界補出，程式介接需要會員金鑰。  
來源：[TDX 首頁與免費額度](https://tdx.transportdata.tw/)／[軌道 Swagger](https://tdx.transportdata.tw/api-service/swagger/basic/5fa88b0c-120b-43f1-b188-c379ddb2593d)／[官方 OAS JSON](https://tdx.transportdata.tw/webapi/File/Swagger/V3/5fa88b0c-120b-43f1-b188-c379ddb2593d)／[服務流程](https://tdx.transportdata.tw/about/service)／[訂閱收費](https://tdx.transportdata.tw/pricing)。  
需要金鑰：是，用程式下載須在 [TDX 註冊](https://tdx.transportdata.tw/register)，登入後至會員中心的資料服務建立 Client ID／Client Secret，透過 OAuth 2.0 client credentials 換取權杖。未登入訪客可用瀏覽器查詢基礎服務，每來源 IP 每日 20 次。基礎會員跨服務每月合計 3 點，官網約當 3,000 次。軌道 OAS 另列計次 1,500 次／點、計量 150 MB／點，不能把首頁約值當成固定呼叫上限。  
格式與欄位：以下均為 GET，相對於 `https://tdx.transportdata.tw/api/basic/v3/Rail/TRA/`。以官方 OAS 的 JSON 結構為準。

| 用途 | 路徑尾段 | 回傳欄位與專案對應 |
| --- | --- | --- |
| 車站 | `Station` | `Stations[]` → `StationID`、`StationName.Zh_tw`／`.En`、`StationPosition.PositionLat`／`.PositionLon`。另有 `StationUID`、`ReservationCode`、`StationAddress`、`StationPhone`、`StationClass`、`StationURL`。v3 的 Station 物件沒有獨立縣市欄，用 `StationAddress` 或座標與行政界套疊填 `county`。以站序表反向建立 `lineIds`。 |
| 路線 | `Line` | `Lines[]` → `LineID`、`LineName.Zh_tw`、`LineColor`。另有 `LineNo`、`LineSectionName`、`IsBranch`、`LineGroup`、`LineURL`。 |
| 路線站序 | `StationOfLine` | `StationOfLines[]` → `LineNo`、`LineID`、`Stations[].Sequence`、`StationID`、`StationName`、`CumulativeDistance`。依 `Sequence` 排序。 |
| 線形 | `Shape` | `Shapes[]` → `LineNo`、`LineID`、`LineName`、`Geometry`（WKT）、`UpdateTime`。以 `LineID` 接到路線，解析 WKT 後轉成 Leaflet 的 `[lat,lng]`，保留各段。 |
| 起訖票價 | `ODFare`；單組 `ODFare/{OriginStationID}/to/{DestinationStationID}` | `ODFares[]` → `OriginStationID`、`OriginStationName`、`DestinationStationID`、`DestinationStationName`、`Direction`、`TrainType`、`TravelDistance`、`Fares[].TicketType`／`FareClass`／`CabinClass`／`Price`。全量端點的 OAS 說明為 gzip 檔。 |
| 定期時刻 | `GeneralTrainTimetable` | `TrainTimetables[]` → `TrainInfo.TrainNo`、`RouteID`、`Direction`、`TrainTypeID`、`TrainTypeCode`、`TrainTypeName.Zh_tw`、`StartingStationID`、`EndingStationID`、`OverNightStationID`、`Note`；`StopTimes[].StopSequence`、`StationID`、`ArrivalTime`、`DepartureTime`；`ServiceDay` 含週一至週日、國定假日、假日前後等。外層另有 `EffectiveDate`、`ExpireDate`、`SrcVersion`、`TimetableName`。 |
| 當日時刻 | `DailyTrainTimetable/Today`；指定日期 `DailyTrainTimetable/TrainDate/{TrainDate}` | 外層 `TrainDate`、`TrainTimetables[]`。同樣使用 `TrainInfo`、`StopTimes`，另外檢查兩層的 `SuspendedFlag` 與車次 `ServiceType`。可用 `DailyTrainTimetable/TrainDates` 查供應日。 |

數量：各回應有 `Count`；未取得 TDX 資料本體的筆數。Q2 提供台鐵公開來源的實測基準。  
授權：TDX 基礎服務為免審核提供資料；開放資料按政府資料開放授權條款第 1 版顯名，TDX 指引另要求揭露資料介接交通部 TDX 平臺並放置平臺標章。 [TDX 基礎服務](https://tdx.transportdata.tw/data-service/basic)／[TDX 顯名指引](https://motc-ptx.gitbook.io/tdx-xin-shou-zhi-yin/api-shi-yong-shuo-ming/zi-liao-shi-yong-chang-jian-wen-ti)／[政府資料開放授權條款](https://data.gov.tw/license)。  
更新頻率：讀取外層 `UpdateTime`、`UpdateInterval`、`SrcUpdateTime`、`SrcUpdateInterval`；定期表與票價另按效期及版本判斷。各端點的實際更新秒數未實測。  
證據：

```powershell
$oas = Invoke-RestMethod 'https://tdx.transportdata.tw/webapi/File/Swagger/V3/5fa88b0c-120b-43f1-b188-c379ddb2593d'
$oas.paths.PSObject.Properties.Name | Select-String '/Rail/TRA/'
# HTTP 200，application/json；部分路徑如下
# /v3/Rail/TRA/Station
# /v3/Rail/TRA/StationOfLine
# /v3/Rail/TRA/Shape
# /v3/Rail/TRA/DailyTrainTimetable/Today
curl.exe -sS -w '\n%{http_code}\n' 'https://tdx.transportdata.tw/api/basic/v3/Rail/TRA/Station?$top=1'
# Valid API Key Required
# 401
```

未實測：七種資料的成功會員回應。無金鑰 GET 分別測了 Station、Line、StationOfLine、Shape、指定起訖 ODFare、GeneralTrainTimetable、DailyTrainTimetable/Today，均收到 HTTP 401 與 `Valid API Key Required`。  
風險：`ServiceDay` 的例外與停止營運標誌需要納入日期篩選。四碼站碼應保留前導零。完整票價檔的體積可能較快消耗計量額度。  
信心：高

## Q2

結論：台鐵 ODS 可作為免金鑰的車站、指定日班表和票價來源，仍需另外取得官方路線、站序、線形及定期班表。  
來源：[車站基本資料集 #33425](https://data.gov.tw/dataset/33425)／[鐵路時刻表 #6138](https://data.gov.tw/dataset/6138)／[鐵路票價 #6998](https://data.gov.tw/dataset/6998)／[時刻表開發手冊 V1.5](https://ods.railway.gov.tw/tra-ods-web/ods/download/devDoc/8ae4cac27f4c0348017f4dbdd21d0181)。  
需要金鑰：否。三種 JSON 均實測 HTTP 200；資料頁未公告呼叫額度。  
格式與欄位：

| 資料 | 下載點 | 格式、專案所需欄位、更新頻率 |
| --- | --- | --- |
| 車站 | [JSON](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/0518b833e8964d53bfea3f7691aea0ee) | JSON 陣列，`stationCode`、`stationName`、`stationEName`、`stationAddrTw`，`gps` 為空格分隔的緯度經度。縣市從中文地址或行政界取得。不定期。 |
| 班表 | [JSON 清單](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/railway_schedule/JSON/list)／[XML 清單](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/railway_schedule/XML/list) | 每日一檔，`TrainInfos[].Train`、`CarClass`、`LineDir`、`OverNightStn`、`ExtraTrain`、`Everyday`、`Note`，及 `TimeInfos[].Station`、`Order`、`ARRTime`、`DEPTime`，外層 `UpdateTime`。清單每日更新，實查列出 2026-12-10 至 2027-02-07 共 60 日。 |
| 票價 | [JSON](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/b9acae0f5fbf4e689e6aaff2109241b0)／[XML](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/63bd8eb4f2bc4233954662dc107de979) | `startStaCode`、`endStaCode`、`directionCode`、`specLine`、`mileage`、`details[].trnclassCode`／`adultTktPrice`／`childTktPrice`。不定期。 |

數量：車站 246 筆、76,091 bytes；2026-12-10 班表 908 筆、21,028 筆停靠、2,044,434 bytes；票價 JSON 171,494,567 bytes（實測，詳 Q8）。  
授權：三份資料各自標示政府資料開放授權條款第 1 版。  
更新頻率：車站、票價不定期，班表每日。  
證據：

```powershell
$ods = 'https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource'
(Invoke-RestMethod "$ods/0518b833e8964d53bfea3f7691aea0ee").Count
# 246；首筆 stationCode=0900，stationName=基隆，gps="25.13191 121.73837"
$d = Invoke-RestMethod "$ods/exceptionDataResource/8ae4c983a251f39e01a25c51fa9d66c1"
$d.TrainInfos.Count
# 908；Train=2551，CarClass=1131，LineDir=2；首停靠 Station=1210，ARRTime=19:43:00
curl.exe -sS -o NUL -w '%{http_code} %{size_download}\n' "$ods/b9acae0f5fbf4e689e6aaff2109241b0"
# 200 171494567
```

兩個 XML 下載亦實測 HTTP 200。2026-12-10 的 [XML 班表](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/exceptionDataResource/8ae4c984a251f35a01a25c48cdb565b5) 開頭為 `<TaiTrainList>`，首筆 `<TrainInfo Train="2551" CarClass="1131" …>`；[票價 XML](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/63bd8eb4f2bc4233954662dc107de979) 開頭為 `<document><row>`，首筆起訖 `0900`／`0910`。XML 只核對開頭，筆數採 JSON 實測。  
風險：來源站表與票價涵蓋站數不同。日期清單的檔案 ID 不可從日期推算。ODS `LineDir` 1＝順行、2＝逆行，對應到 TDX 的 0、1。  
信心：高

## Q3

結論：TDX 公開規格列出八種車種簡碼，普通單程孩童票按全票一半四捨五入至元。  
來源：[TDX 軌道 OAS](https://tdx.transportdata.tw/webapi/File/Swagger/V3/5fa88b0c-120b-43f1-b188-c379ddb2593d)／[台鐵旅客運送契約](https://www.railway.gov.tw/tra-tip-web/tip/tip00C/tipC21/view?lang=zh_TW&proCode=8ae4cac3756b7b41017572eb3f941795&subCode=8ae4cac3756b7b41017573ea6f5d195a)／[官方票價說明與試算](https://www.railway.gov.tw/tra-tip-web/tip/tip001/tip114/query)／[ODS 班表開發手冊](https://ods.railway.gov.tw/tra-ods-web/ods/download/devDoc/8ae4cac27f4c0348017f4dbdd21d0181)。  
需要金鑰：TDX `TrainType`、`ODFare` 成功回應需會員金鑰，公開 OAS、ODS 與票價規則免金鑰。  
格式與欄位：

| TDX `TrainTypeCode` | 官方車種 | 專案三級 |
| --- | --- | --- |
| 1 | 太魯閣 | `tze` |
| 2 | 普悠瑪 | `tze` |
| 3 | 自強（含標準座 EMU3000） | `tze` |
| 4 | 莒光 | `chu` |
| 5 | 復興 | `local` |
| 6 | 區間 | `local` |
| 7 | 普快 | `local`，歷史資料若仍有此碼，核對實際票價後再顯示 |
| 10 | 區間快 | `local` |

可用 TDX `TrainInfo.TrainTypeName.Zh_tw` 保留原車種名稱。四碼是 `TrainTypeID`；台鐵 ODS 使用 `CarClass`。下表列官方 ODS V1.5 手冊的常用與特殊子型以及實測新增值，專車是否顯示由服務範圍決定。

| ODS `CarClass` | 子型與三級 |
| --- | --- |
| `1101`、`1107` | 太魯閣、普悠瑪，`tze`。 |
| `1100`、`1102`–`1106`、`1108`–`1109`、`110A`–`110F` | 柴聯、推拉式、自強專車及其他自強子型，`tze`。 |
| `110G`、`110H` | EMU3000，`tze`。 |
| `110K` | 當日第 116、145 次列車使用此碼；台鐵一般票券頁列兩班為西部幹線 EMU3000，三級歸 `tze`。V1.5 手冊未列此碼的正式名稱，保留原碼待車種主檔確認。 |
| `1110`–`1115` | 莒光各子型，`chu`。 |
| `1120` | 歷史復興，`local`。 |
| `1130`、`1131`、`1132`、`1135` | 電車專車、區間車、區間快、區間自行車車廂車種，`local`。 |
| `1140`、`1141`、`1150` | 普快車、柴快車、普通專車，置於 `local` 相容層，須確認是否對外售票。 |

TDX 普通票用 `Fares[].TicketType=1`、`CabinClass=1`，全票用 `FareClass=1`、孩童票用 `FareClass=3`，金額皆為 `Price`。ODS 分別是 `details[].adultTktPrice`、`childTktPrice`。例如全票 35 元，孩童票 18 元。優先採實際孩童票欄，僅需由全票計算時用 `floor((全票+1)/2)`。  

數量：TDX OAS 明列 8 個簡碼；台鐵 12 月 10 日單日時刻表出現 15 個四碼值；ODS 全量票價出現 `1,2,3,4,5,6,7,10,11` 九個票價車種碼。[台鐵一般票券自由座車次](https://tip.railway.gov.tw/tra-tip-web/tip/tip00C/tipC21/view?lang=zh_TW&proCode=8ae4cac3756b7b4101757271e5f71703&subCode=8ae4cac3756b7b41017572737d1a1704)。  
授權：同 Q1、Q2。  
更新頻率：TDX 車種主檔以回應更新欄為準；票價依公告調整，ODS 票價不定期更新。  
證據：

```powershell
$d.TrainInfos | Group-Object CarClass | Sort-Object Count -Descending | Select-Object -First 5 Count,Name
# 678 1131
#  86 1132
#  57 110G
#  21 1108
#  20 1107
```

ODS 票價首組基隆至三坑，`trnclassCode=4` 的全票 26、孩童 13；`trnclassCode=7` 的全票 11、孩童 6。未實測：TDX 即時車種主檔與 ODS 票價碼 11 的正式含義。  
風險：不要將未知四碼自動歸類，亦不可把 ODS 的 `trnclassCode=11` 直接當作已確認的 TDX 車種簡碼。騰雲座艙、電子票證、專車及不同山海線行經路徑可能需要獨立費率或停用顯示。  
信心：高

## Q4

結論：觀光署的 V2.1 JSON ZIP 可免金鑰一次下載全量中文景點，適合靜態批次更新。  
來源：[景點資料集 #7777](https://data.gov.tw/dataset/7777)／[JSON ZIP](https://media.taiwan.net.tw/XMLReleaseALL_public/v2.0/Zh_tw/Attraction-json.zip)／[XML ZIP](https://media.taiwan.net.tw/XMLReleaseALL_public/v2.0/Zh_tw/Attraction-xml.zip)／[觀光資料標準 V2.1](https://media.taiwan.net.tw/Upload/觀光資料標準V2.1.pdf)／[TDX Tourism Swagger](https://tdx.transportdata.tw/api-service/swagger/tourism/0aed433a-9e95-404d-974c-4e70e29ae460)。  
需要金鑰：ZIP 否，無公開下載額度說明；TDX 觀光服務程式介接需會員金鑰。  
格式與欄位：`AttractionList.json` 的 `Attractions[]` 中，`id` 對應 `AttractionID`（加 `tour:`），名稱是 `AttractionName`，座標是 `PositionLat`／`PositionLon`，地址由 `PostalAddress.City`、`Town`、`StreetAddress` 組合，開放時間用 `ServiceTimeInfo` 或依 `AttractionID` 接 `AttractionServiceTimeList.json` 的 `ServiceTimes`，簡介取 `Description` 前 200 字。  
數量：5,944 筆景點、167 筆附有結構化營業時段的景點記錄；ZIP 3,014,578 bytes，主 JSON 解壓後 15,600,825 bytes（實測）。  
授權：政府資料開放授權條款第 1 版。景點卡片可引用來源；如另用圖片，核對圖檔個別權利條件。  
更新頻率：每日。實測檔頭 `UpdateTime=2026-12-10T02:30:03+08:00`、`UpdateInterval=86400`。  
證據：

```powershell
curl.exe -sS -o NUL -w '%{http_code} %{content_type} %{size_download}\n' 'https://media.taiwan.net.tw/XMLReleaseALL_public/v2.0/Zh_tw/Attraction-json.zip'
# 200 application/x-zip-compressed 3014578
# AttractionList.json: Attractions[0].AttractionID=Attraction_345040000G_000001
# AttractionName=太平山國家森林遊樂區；PositionLat=24.5574676798311；PositionLon=121.49949962026885
# 主表該筆 ServiceTimeInfo 為空；附表首筆週一至週五 06:00–20:00，週末等 04:00–20:00
```

XML ZIP 也實測 HTTP 200、3,052,845 bytes，含 `AttractionList.xml`、`AttractionServiceTimeList.xml`、`AttractionFeeList.xml`。主檔開頭為 `<AttractionList>`，首筆景點 ID 及資料更新時間與 JSON 一致。  

未實測：TDX 觀光 API 的成功會員回應及總筆數。[TDX 觀光 OAS](https://tdx.transportdata.tw/webapi/File/Swagger/V3/0aed433a-9e95-404d-974c-4e70e29ae460) 列出 `https://tdx.transportdata.tw/api/tourism/service/odata/V2/Tourism/Attraction` 與 `/Attraction/ServiceTime`。前者免金鑰 GET `?$top=1` 實測回 `401 Valid API Key Required`。同採 V2.1，適合需伺服器端篩選或空間查詢的應用；一次離線建置採公開 ZIP 即可。  
風險：下載路徑仍含 `v2.0`，資料頁和 ZIP 結構已採 V2.1。地址或時段可空，應核對座標範圍、景點營運狀態及子景點關係。  
信心：高

## Q5

結論：商業發展署有全國公有零售市場名冊，官統可建立涵蓋率分母，民有市場及攤集區仍需地方與 OSM 補充。  
來源：[公有零售市場基本資料 #59855](https://data.gov.tw/dataset/59855)／[全國名冊直接下載 CSV](https://www.cto.moea.gov.tw/OD/零售市場基本資料.csv)／[經濟部資料目錄](https://service.moea.gov.tw/EE501/content?pid=94F4016349B145ED87B1C35125D468AA)／[商業發展署統計表](https://www.aoc.gov.tw/browserFile/a00029_p)／[公開 Overpass 實例](https://wiki.openstreetmap.org/wiki/Overpass_API)。  
需要金鑰：否；官方名冊標示免費，Overpass 公開實例各有服務政策。  
格式與欄位：名冊 CSV 欄位為序號、縣市、市集名稱、營業時間、市集地址、備註，無座標。以縣市、市場名稱與地址比對地方名冊及 OSM，餘下的地址再定位。OSM 節點可取 `lat`、`lon`，面應保留幾何用於去重與定位，名稱和時間可取 `name` 與 `opening_hours`。  
數量：商業發展署 2025 年第 4 季統計中公有傳統市場 434 家、民有 147 家，合計 581 家；另列公有／民有攤集區共 286 家及列管夜市 170 家。OSM 實測 980 個物件（205 個節點、760 條 ways、15 個 relations）。若 434 家公有市場均可取得並定位，等於列管傳統市場約 75%。若從 OSM 或地方名冊確認、定位並去重後另補 `m` 家同口徑的民有市場，估計覆蓋率為 `(434 + m) / 581`，上限 100%。例如確認補到 50 家時為約 83%；此為情境估計。  
授權：全國名冊採政府資料開放授權條款第 1 版；OSM 採 [ODbL](https://www.openstreetmap.org/copyright)，標示 © OpenStreetMap contributors。把政府名冊與 OSM 分開保存來源，發布衍生 OSM 資料庫時按 ODbL 履行相關義務。  
更新頻率：全國名冊目錄列每年；官統按季；OSM 快照時間取查詢回應。  
證據：

```powershell
curl.exe -sS -w '\n%{http_code}\n' 'https://www.cto.moea.gov.tw/OD/%E9%9B%B6%E5%94%AE%E5%B8%82%E5%A0%B4%E5%9F%BA%E6%9C%AC%E8%B3%87%E6%96%99.csv'
# 本次回應 HTTP 403；資料集頁可開啟並列出 CSV 欄位。
```

```overpassql
[out:json][timeout:25];
area["ISO3166-1"="TW"]["boundary"="administrative"]->.tw;
nwr["amenity"="marketplace"](area.tw);
out count;
```

```powershell
curl.exe -sSG 'https://ovp.dresel.systems/api-as/interpreter' --data-urlencode 'data=[out:json][timeout:25];area["ISO3166-1"="TW"]["boundary"="administrative"]->.tw;nwr["amenity"="marketplace"](area.tw);out count;'
# HTTP 200；timestamp_osm_base=2026-12-08T21:21:32Z
# {"type":"count","tags":{"nodes":"205","ways":"760","relations":"15","areas":"0","total":"980"}}
```

未實測：中央名冊 CSV 的完整記錄與合併後的去重覆蓋率。已有全國公有名冊，逐縣市清冊只在補缺或查核現況時需要。  
風險：OSM 物件數不能直接當市場家數，同一市場可能同時有節點、建物、關聯。標籤可能含夜市、跳蚤市場等，還須排除歇業、以經緯度與名稱地址去重，最後再算車站 2 km 內的涵蓋率。  
信心：中

## Q6

結論：TGOS 的核准批次額度足以處理 3,000 筆，公開 Nominatim 宜用於少量人工補漏。  
來源：[TGOS 批次申辦](https://www.gov.tw/News_Content_2_371654)／[TGOS 地址服務規格](https://addr.tgos.tw/AddrWS/v40/QueryAddr.asmx)／[國土測繪圖資服務雲](https://maps.nlsc.gov.tw/S09SOA/homePage.action?Language=ZH)／[國土測繪中心使用條款](https://maps.nlsc.gov.tw/pro/use_clause.jsp)／[115 年商用訂閱](https://www.nlsc.gov.tw/NLSC_Content.aspx?n=1454&s=335358&sms=9680)／[公共 Nominatim 使用政策](https://operations.osmfoundation.org/policies/nominatim/)。  
需要金鑰：TGOS 批次須註冊、提出申請並經審核取得金鑰；國土測繪中心批次或 API 依身分、用途申請；公共 Nominatim 不需帳號或金鑰。  
格式與欄位：

| 來源 | 額度與批次可行性 | 授權與輸出 |
| --- | --- | --- |
| TGOS 批次地址比對 | 每日最多 10,000 筆，3,000 筆在額度內；工作完成以郵件通知，官方申辦說明列作業天數 72 小時。未見每秒限制。 | 取得門牌比對與座標；統一輸出 WGS84，保留完整／近似命中資訊。公開申辦頁未明示批次成果再散布條件，使用者應依核准條款確認。 |
| 國土測繪中心 NLSC | 公開地圖可人工定位。免費全國門牌定位服務公開說明限政府、國營及符合短期研究的學術單位申請，另有商用訂閱。未核實一般開發者免費的批次額度或固定限速。 | 依核准及服務條款使用；網站人工顯示的門牌坐標只供套疊參考。公開靜態 JSON 前確認成果再發布權。 |
| OSM 公共 Nominatim | 絕對上限每秒 1 次，須有可識別 User-Agent 或 Referer。政策偏向避免批次，大型或定期作業應找有相應政策的服務或自行部署；允許的小型一次性作業須單機單執行緒、快取；定期或逾一日的腳本另限每分鐘 4 次。 | 常用 JSON `lat`、`lon`、`display_name`、`osm_type`、`osm_id`；資料 ODbL、需顯名。自行部署可處理 3,000 筆，涵蓋率取決於所匯入的 OSM 門牌。 |

數量：約 3,000 筆為預估工作量，TGOS 官方日額度 10,000 筆。  
授權：依上表。  
更新頻率：公開服務依各自底層圖資更新，未查得可比較的門牌更新週期。離線資料保留來源與定位日期。  
證據：公共 Nominatim 實測單筆基隆市查詢，HTTP 200。這筆城市結果同時顯示行政區中心點不能代替門牌定位。未實測 3,000 筆批次。TGOS 與 NLSC 須申請，公共 Nominatim 的政策不適合此規模。  

```powershell
curl.exe -sS -A 'R0-Taiwan-open-data-research/1.0' 'https://nominatim.openstreetmap.org/search?city=Keelung&countrycodes=tw&format=jsonv2&limit=1'
# [{"osm_type":"relation","osm_id":1296154,"lat":"25.1317232","lon":"121.7446520","addresstype":"city","name":"基隆市",...}]
```

風險：模糊比對可能落到道路中心、隔壁門牌或行政區代表點，需人工抽查，尤其是接近車站 2 km 邊界的地點。  
信心：中

## Q7

結論：TDX Shape 的支線覆蓋仍待會員回應驗證，OSM 已實測五條指定支線及六家支線的軌道皆能從起端連通到迄端。  
來源：[TDX 軌道 OAS](https://tdx.transportdata.tw/webapi/File/Swagger/V3/5fa88b0c-120b-43f1-b188-c379ddb2593d)／[台鐵官方營運支線列表](https://www.railway.gov.tw/tra-tip-web/tip/file/13f8b702-7b9b-4452-b05a-466051312746)／[OSM 臺灣鐵路維護頁](https://wiki.openstreetmap.org/wiki/Taiwan/railway)／[Geofabrik 臺灣 OSM 快照](https://download.geofabrik.de/asia/taiwan/)。  
需要金鑰：TDX Shape 對程式需要；Geofabrik 和公共 Overpass 不需。  
格式與欄位：以 TDX 形狀 `LineID` 對照 `Line` 及 `StationOfLine`，再核對營運兩端有連通幾何。OSM 用 `railway=rail` 的 ways 或路線 relations，從共享節點串線，剪去非營運側線與折返岔道。  
數量：用下表的關聯成員與同名 ways 聯集，按共享 OSM 節點建圖；將 ODS 起迄站座標各自 250 m 內的軌道節點加入檢查，六條均找到連通路徑。ways 數包含入選的軌道物件，尚未去除平行股道。

| 支線與兩端 | OSM relation ID | 聯集 ways | 兩端最近軌道節點 |
| --- | --- | ---: | ---: |
| 平溪（三貂嶺—菁桐） | 5149859 | 48 | 8 m、10 m |
| 內灣（新竹—內灣） | 5207992 | 91 | 43 m、11 m |
| 集集（二水—車埕） | 5224252 | 142 | 43 m、35 m |
| 沙崙（中洲—沙崙） | 4252440、4252441 | 12 | 56 m、31 m |
| 深澳（瑞芳—八斗子） | 5149860 | 11 | 76 m、3 m |
| 六家（竹中—六家） | 5224213、5224214 | 24 | 23 m、4 m |

授權：TDX 依 Q1；OSM 依 ODbL，保留原始物件 ID、擷取日期與來源。  
更新頻率：TDX 讀回應更新欄；Geofabrik 各快照頁列下載檔及日期。  
證據：

```powershell
curl.exe -sS -w '\n%{http_code}\n' 'https://tdx.transportdata.tw/api/basic/v3/Rail/TRA/Shape?$top=1'
# Valid API Key Required
# 401
```

下例為平溪的 OSM 幾何請求，其餘按上表替換名稱與 relations。回應的 `elements` 有 48 筆 `way`，各有 `nodes` 與 `geometry`。

```powershell
$q = '[out:json][timeout:20];area["ISO3166-1"="TW"]["boundary"="administrative"]->.tw;rel(id:5149859)->.r;(way(r.r)["railway"="rail"];way["railway"="rail"]["name"="平溪線"](area.tw););out geom;'
$u = 'https://ovp.dresel.systems/api-as/interpreter?data=' + [uri]::EscapeDataString($q)
(Invoke-RestMethod $u).elements.Count
# 48
```

未實測：TDX 五條支線的完整幾何與全線連通性，以及 OSM 路徑與各中途車站的逐站配準。車站服務和停駛日期仍以台鐵資料為準。  
風險：OSM 的客運 relation 可能涵蓋幹線延伸段；平溪與深澳有跨線行駛，不能用服務關聯的起迄當作實體支線邊界。雙線、側線或歷史段也可能把同一路段畫兩次。  
信心：中

## Q8

結論：單日客運班表實測 908 筆、原始 JSON 約 2.04 MB，票價則約 5.8 萬個有方向的異站組合，可拆成 241 個起站檔。  
來源：[台鐵班表下載清單](https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/railway_schedule/JSON/list)／[台鐵票價資料集](https://data.gov.tw/dataset/6998)／[114 年台鐵統計年報](https://www.railway.gov.tw/tra-tip-web/tip/file/727d6d90-c4c4-46f6-a4d2-d234ba4f3563#page=6)／[台鐵統計月報](https://www.railway.gov.tw/tra-tip-web/tip/file/1fc0e078-5a5a-43dc-85b9-ab35c2613f41#page=22)。  
需要金鑰：ODS 不需；TDX 定期時刻全量需要。  
格式與欄位：依 `Timetable` 保留車次、車種、方向、站碼、到離站分鐘與備註；依 `FareTable` 使用每起站一份 `目的站 ID → tze／chu／local 全票` 的 JSON。跨午夜累加 1,440 分鐘；保留帶前導零的站碼。  
數量：

- 2026-12-10 下載檔 908 個車次記錄、21,028 筆停靠，原檔 2,044,434 bytes。官方 2025 年營運統計每日平均 1,146 列次是全列車統計口徑。客運單日先用約 900 班作容量基準，以各日下載檔量產後再更新平假日範圍。
- 按單日約 21,000 筆停靠、每筆約 40–47 bytes，加上車次頭資料，壓縮空白的專案單日 JSON 約 0.9–1.1 MB。若定期版有 1,000–1,300 個週期車次／停靠樣式、每車約 23 站，推估約 1.0–1.5 MB。是未 gzip 的專案格式估計，TDX 原始定期回應的實際大小未測。
- 全量 ODS 票價原始 JSON 171,494,567 bytes，實測 114,900 筆資料列、57,841 個不同有向起訖鍵、241 個起站，含 1 個同站鍵。扣除同站有 57,840 個異站方向組合。多筆資料可能反映山海線或方向等票價條件。
- 若每目的站存三種全票，含四碼鍵與分隔符估約 38–48 bytes，平均每起站約 9–12 kB，241 檔合計約 2.2–2.8 MB（未 gzip）。不同等級缺額及實際票價位數會使檔案小幅變動。

授權：政府資料開放授權條款第 1 版。  
更新頻率：每日換班表，定期表按效期，票價有新版本再更新。  
證據：

```powershell
$d.TrainInfos.Count
($d.TrainInfos.TimeInfos | Measure-Object).Count
# 908
# 21028
$fare = Invoke-RestMethod "$ods/b9acae0f5fbf4e689e6aaff2109241b0"
$uniquePairs = [System.Collections.Generic.HashSet[string]]::new()
foreach ($row in $fare) { [void]$uniquePairs.Add("$($row.startStaCode)/$($row.endStaCode)") }
$fare.Count
$uniquePairs.Count
# 114900
# 57841（含 1 個同站組合）
```

票價以 HTTP 串流掃描 `startStaCode`／`endStaCode` 並以字串組合去重，結果為 `bytes=171494567, rows=114900, distinct directed=57841, origins=241, same_station=1`。未實測：專案轉檔後的大小、TDX 全量定期表的實際車次與週期分布。  
風險：現有票價結構只能表示每級一個數值；遇到同級車次因行駛路徑而不同價時，應先決定顯示方式，避免任選一筆造成報價錯誤。  
信心：中

## 建議

- 車站、指定日班表與起訖票價採台鐵 ODS；以站碼相互核對，保留原始班表日期與票價版本。日期查詢以逐日班表為準。
- 路線 ID、站序、線形及真正的定期班表採 TDX v3。若產品採此來源，由使用者自行註冊與配置建置端憑證。取得資料後比對五條支線及六家線，缺段再以 OSM 補製圖用線形。
- 景點採觀光署 V2.1 JSON ZIP；讀取中文主表及時段附表，並保留來源與抓取時間。
- 市場先取商業發展署全國公有名冊，以主管機關可下載的副本或地方清單補缺，再比對 OSM 及定位。若採 TGOS 批次，由使用者自行申請並確認定位結果可公開再利用。是否納入民有市場、常態攤集區或夜市應先確定，才能以同一口徑計算涵蓋率。
- 上線前確認未知車種、不同路徑票價的顯示規則，以及定期表如何保留星期和假日的行駛條件。
