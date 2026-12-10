// R3：OSM 市場嚴格比對（Opus 2026-12-10）。取代 R2 的 OSM 部分（R2 規則「互相包含」配錯太多）。
// 輸入：data/cache/markets-geo.before-osm.json（R2 產出、尚未套 OSM）、data/cache/osm-marketplace.json（Overpass mail.ru 鏡像）
// 輸出：data/curated/markets-geo.json（同格式），stdout 統計。
// 規則：
// 1. 名稱核心＝去掉縣市、鄉鎮區、括號內容、「公有／零售／市場／攤販／集中場／集中區／臨時／黃昏／觀光／商場／俗稱」等字；
//    核心長度 >= 2、不是通用詞（第一～第十、中央、中正、中山、民生、民族、復興、和平…一律要求同時距離檢查）。
// 2. 核心必須「完全相等」；OSM 名稱含「夜市」只配 nightmarket，否則只配 market。
// 3. 位置檢查：OSM 點與該縣市已確定（nominatim_house）點的中位數距離 <= 縣市半徑（直轄市 25 km，其他 40 km）。
// 4. 同核心多個 OSM 候選：有已知座標時取最近；沒有已知座標時，多於一個候選 → 不採用（無法判斷）。
// 5. method none／nominatim_name：採用 OSM → osm_name、check ok。
//    house／street：OSM 距離 <= 500 m → check ok；500 m–3 km → street 層級改用 OSM（原座標放 alt），house 層級保留並標 osm_far；> 3 km 視為同名不同地，不動。
import fs from 'node:fs';

const geo = JSON.parse(fs.readFileSync('data/cache/markets-geo.before-osm.json', 'utf8'));
const osm = JSON.parse(fs.readFileSync('data/cache/osm-marketplace.json', 'utf8')).elements;

const R = 6371000;
const hav = (a, b) => {
  const r = (x) => (x * Math.PI) / 180;
  const d = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, d)));
};

const COUNTIES = ['臺北市', '新北市', '桃園市', '臺中市', '臺南市', '高雄市', '基隆市', '新竹市', '嘉義市', '新竹縣', '苗栗縣', '彰化縣', '南投縣', '雲林縣', '嘉義縣', '屏東縣', '宜蘭縣', '花蓮縣', '臺東縣'];
const STOP = /公有|零售|市場|攤販|集中場|集中區|臨時|黃昏|觀光|商場|俗稱|攤棚|超級|傳統|早市|假日/g;
const GENERIC = /^(第[一二三四五六七八九十]+|[一二三四五六七八九十]+|中央|中正|中山|中華|民生|民族|民權|復興|和平|光復|自由|信義|仁愛|忠孝|建國|成功|新興|公園|東門|西門|南門|北門|大同)$/;

function core(name, county = '', district = '') {
  let s = String(name).replace(/台/g, '臺').replace(/[（(][^)）]*[)）]/g, '');
  for (const c of COUNTIES) s = s.replace(c, '').replace(c.replace(/[市縣]$/, '市'), '');
  if (district) s = s.replace(district, '').replace(district.replace(/[區鄉鎮市]$/, ''), '');
  s = s.replace(/^.{1,3}[區鄉鎮]/, (m) => (m.length >= 3 ? '' : m));
  return s.replace(STOP, '').replace(/\s/g, '');
}

const osmPts = osm
  .filter((e) => e.tags?.amenity === 'marketplace')
  .map((e) => {
    const p = e.center ?? e;
    const t = e.tags;
    const names = ['name', 'name:zh-Hant', 'name:zh', 'official_name', 'alt_name', 'loc_name', 'short_name']
      .flatMap((k) => String(t[k] ?? '').split(';')).filter(Boolean);
    return { id: `osm:${e.type}/${e.id}`, lat: p.lat, lng: p.lon, names, night: names.some((n) => n.includes('夜市')) };
  })
  .filter((p) => Number.isFinite(p.lat));

// 縣市中心＝該縣市 nominatim_house 點的中位數
const center = {};
for (const c of COUNTIES) {
  const pts = geo.filter((x) => x.county.replace(/台/g, '臺') === c && x.method === 'nominatim_house');
  if (!pts.length) continue;
  const med = (arr) => arr.sort((a, b) => a - b)[arr.length >> 1];
  center[c] = { lat: med(pts.map((p) => p.lat)), lng: med(pts.map((p) => p.lng)) };
}
const radiusOf = (c) => (/市$/.test(c) && !['基隆市', '新竹市', '嘉義市'].includes(c) ? 25000 : 40000);

const stat = { matched: 0, newCoord: 0, ok: 0, moved: 0, far: 0, sameNameElsewhere: 0, ambiguous: 0 };
for (const x of geo) {
  const county = x.county.replace(/台/g, '臺');
  const k = core(x.name, county, x.district);
  if (k.length < 2) continue;
  const wantNight = x.kind === 'nightmarket';
  let cands = osmPts.filter((p) => p.night === wantNight && p.names.some((n) => core(n, county, x.district) === k));
  const cen = center[county];
  if (cen) cands = cands.filter((p) => hav(p, cen) <= radiusOf(county));
  else cands = [];
  if (!cands.length) continue;
  const hasCoord = x.lat != null && ['nominatim_house', 'nominatim_street'].includes(x.method);
  if (!hasCoord && (cands.length > 1 || GENERIC.test(k))) { stat.ambiguous++; continue; }
  stat.matched++;
  if (!hasCoord) {
    if (x.lat != null) x.alt = { lat: x.lat, lng: x.lng, src: x.method };
    x.lat = cands[0].lat; x.lng = cands[0].lng; x.method = 'osm_name'; x.check = 'ok';
    stat.newCoord++;
    continue;
  }
  const best = cands.map((p) => ({ p, d: hav(x, p) })).sort((a, b) => a.d - b.d)[0];
  if (best.d <= 500) { x.check = 'ok'; stat.ok++; }
  else if (best.d <= 3000) {
    if (x.method === 'nominatim_street') {
      x.alt = { lat: x.lat, lng: x.lng, src: 'nominatim_street' };
      x.lat = best.p.lat; x.lng = best.p.lng; x.method = 'osm_name'; x.check = 'ok'; stat.moved++;
    } else { x.check = 'osm_far'; x.alt = { lat: best.p.lat, lng: best.p.lng, src: best.p.id }; stat.far++; }
  } else stat.sameNameElsewhere++;
}

for (const x of geo) {
  if (x.lat != null) { x.lat = Math.round(x.lat * 1e7) / 1e7; x.lng = Math.round(x.lng * 1e7) / 1e7; }
}
fs.writeFileSync('data/curated/markets-geo.json', JSON.stringify(geo, null, 2) + '\n');
const count = (k) => geo.reduce((m, x) => ((m[x[k]] = (m[x[k]] || 0) + 1), m), {});
console.log(JSON.stringify({ stat, method: count('method'), check: count('check') }));
