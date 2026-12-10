// 出站就逛的個別排除景點（R6、R6-2 清查，使用者 2026-12-10 拍板；來源 docs/research/R6-noise.json，私人研究檔不同步公開版）。
// 新增或移除請同步改 R6-noise.json。

/** 名稱規則（R6 建議的 7 條，對全部 1,518 筆 spot 測過無誤殺）。 */
export const NOISE_SPOT_EXTRA_RE = new RegExp("轉運站$|航空站$|直銷(?:驛)?站$|行政大樓$|市政中心$|高爾夫球場$|國民運動中心$");

/** 個別排除的景點 id（商場、機關、閉園施工、需預約等，63 筆）。 */
export const NOISE_SPOT_IDS: ReadonlySet<string> = new Set([
  'tour:Attraction_345040000G_110037', // 阿里山林業鐵路
  'tour:Attraction_376440000A_000280', // 綠點子花藝生活館
  'tour:Attraction_376440000A_000281', // 想想拾花竹北六家門市總店
  'tour:Attraction_376440000A_000417', // 內灣吊橋
  'tour:Attraction_376440000A_000418', // 內灣派出所
  'tour:Attraction_376440000A_000473', // 享平方
  'tour:Attraction_376440000A_000485', // 6Plaza廣場
  'tour:Attraction_376440000A_000512', // 湖口鄉農會農民社區小舖
  'tour:Attraction_376440000A_000551', // Oliven花藝工作室
  'tour:Attraction_376470000A_000296', // 新穎藝術坊
  'tour:Attraction_376490000A_000197', // 樂耕農室內樂團
  'tour:Attraction_376490000A_000311', // 燚茶咖啡
  'tour:Attraction_376540000A_001369', // 金崙大橋
  'tour:Attraction_376550000A_003073', // 太魯閣大橋
  'tour:Attraction_376600000A_000018', // 交趾陶館（閉館整修中）
  'tour:Attraction_379000000A_002654', // CITYLINK南港店
  'tour:Attraction_379000000A_002655', // 東湖哈拉影城
  'tour:Attraction_382000000A_109644', // 東北角及宜蘭海岸國家風景區
  'tour:Attraction_382000000A_110804', // 山宛然客家布袋戲團
  'tour:Attraction_387000000A_000267', // 中友百貨
  'tour:Attraction_387000000A_000780', // 豐原太平洋百貨
  'tour:Attraction_387000000A_000781', // 大魯閣新時代
  'tour:Attraction_387000000A_000834', // 摘星山莊
  'tour:Attraction_387000000A_001640', // Mitsui Shopping Park LaLaport 台中
  'tour:Attraction_395000000A_000522', // 太康綠色隧道
  'tour:Attraction_395000000A_000553', // 南部科學園區
  'tour:Attraction_397000000A_000186', // 海軍明德訓練班(原日本海軍鳳山無線電信所)(施工閉園中)
  'tour:Attraction_A15011300H_010073', // 龜山島
  'tour:Attraction_A15011300H_020555', // 古道客棧-護管所
  'tour:Attraction_376430000A_001164', // 養樂多工廠
  'tour:Attraction_376440000A_000022', // 有助牧場
  'tour:Attraction_376440000A_000027', // 新竹縣托育資源中心
  'tour:Attraction_376440000A_000186', // 鼎蜂養蜂場
  'tour:Attraction_376440000A_000544', // 湖口服務區-北站
  'tour:Attraction_376440000A_000552', // 艾可花弄 Acolin S
  'tour:Attraction_376440000A_000557', // 紅葉玩藝工作室
  'tour:Attraction_376440000A_000558', // 貳二號藝文工作室
  'tour:Attraction_376440000A_000562', // 絜廸畫室
  'tour:Attraction_376470000A_000033', // 展壯台大蘭園
  'tour:Attraction_376470000A_000360', // 新和春醬油漬物工廠
  'tour:Attraction_376490000A_000063', // 斗六棒球場
  'tour:Attraction_376490000A_000205', // 玉山碾米廠
  'tour:Attraction_376530000A_000033', // 青葉部落
  'tour:Attraction_376550000A_000236', // 鳳凰山莊(賽斯村)
  'tour:Attraction_376600000A_000038', // 嘉義市身心障礙綜合園區─再耕園
  'tour:Attraction_379000000A_000088', // 北門_承恩門(目前暫停開放)
  'tour:Attraction_379000000A_000394', // 三創生活
  'tour:Attraction_379000000A_000417', // 捷運北門站_台北鐵道局
  'tour:Attraction_379000000A_000420', // 臺北迪化街郵局
  'tour:Attraction_382000000A_403480', // 板樹體育館
  'tour:Attraction_387000000A_000073', // 東協廣場
  'tour:Attraction_387000000A_001502', // 臺灣府儒考棚(整修中)
  'tour:Attraction_387000000A_001650', // 梧樂新創園區
  'tour:Attraction_387000000A_002001', // 烏日溫泉
  'tour:Attraction_395000000A_000752', // 農田水利署嘉南管理處(原嘉南大圳組合事務所)
  'tour:Attraction_397000000A_000667', // 立德棒球場
  'tour:Attraction_397000000A_001048', // 舊城傳統美食（城隍廟旁）
  'tour:Attraction_397000000A_001374', // 東華皮影戲
  'tour:Attraction_A13020000G_000191', // 吉比鮮釀識酒館
  'tour:Attraction_A15010300H_000208', // 鹿野遊客中心
  'tour:Attraction_A15010600H_000015', // 明潭發電廠
  'tour:Attraction_A15011300H_010085', // 蘇澳港
  'tour:Attraction_A25000000E_000016', // 大林慢城發展協會
]);
