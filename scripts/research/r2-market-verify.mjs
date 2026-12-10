import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const inputPath = 'data/curated/markets-geo.json';
const coveragePath = 'data/curated/market-walk-coverage.json';
const cachePath = 'data/cache/osm-marketplace.json';

// Approximate county seats, used as reference points for the 60 km filter.
const countyCenters = {
  基隆市: [25.13, 121.74], 臺北市: [25.04, 121.56], 新北市: [25.01, 121.46],
  桃園市: [24.99, 121.30], 新竹市: [24.81, 120.97], 新竹縣: [24.83, 121.01],
  苗栗縣: [24.56, 120.82], 臺中市: [24.16, 120.65], 彰化縣: [24.08, 120.54],
  南投縣: [23.92, 120.69], 雲林縣: [23.71, 120.54], 嘉義市: [23.48, 120.45],
  嘉義縣: [23.46, 120.29], 臺南市: [22.99, 120.19], 高雄市: [22.62, 120.31],
  屏東縣: [22.68, 120.49], 宜蘭縣: [24.73, 121.76], 花蓮縣: [23.99, 121.62],
  臺東縣: [22.76, 121.14], 澎湖縣: [23.57, 119.57], 金門縣: [24.44, 118.32],
  連江縣: [26.16, 119.95],
};
const countyNames = Object.keys(countyCenters);

async function readText(path) {
  return (await readFile(resolve(root, path), 'utf8')).replace(/^\uFEFF/, '');
}

async function readJson(path) {
  return JSON.parse(await readText(path));
}

async function writeJson(path, value) {
  const temporary = resolve(root, 'data/cache', 'r2-' + process.pid + '-' + path.split('/').at(-1));
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + '\n');
    await rename(temporary, resolve(root, path));
  } finally {
    await rm(temporary, { force: true });
  }
}

function parseReference(csv) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === '') {
      quoted = true;
    } else if (char === ',' || char === '\n') {
      row.push(field);
      field = '';
      if (char === '\n') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (char !== '\r' || csv[i + 1] !== '\n') {
      field += char;
    }
  }
  if (quoted) throw new Error('對照表的引號未結束');
  row.push(field);
  if (row.some(Boolean)) rows.push(row);
  if (rows.shift()?.join(',') !== '車站,走法,市場名,存疑') throw new Error('對照表標頭錯誤');
  return rows.map(([station, , market, uncertain, ...extra], i) => {
    if (!station || !market || uncertain === undefined || extra.length) {
      throw new Error('對照表第 ' + (i + 2) + ' 行欄位錯誤');
    }
    return { station, market };
  });
}

const normalize = value => (value ?? '').normalize('NFKC').replaceAll('台', '臺').replace(/\s+/g, '');
const normalizeStation = value => normalize(value).replace(/站$/, '');

function normalizeMarket(name, county) {
  const text = normalize(name);
  return (county && text.startsWith(county) ? text.slice(county.length) : text)
    .replace(/第([一二三四五六七八九])/g, (_, digit) => '第' + ('一二三四五六七八九'.indexOf(digit) + 1))
    .replace(/(?:臨時)?攤販集中(?:場|區)|公有|零售|傳統|觀光|民營|公營|市場|夜市|市集/g, '')
    .replace(/[\p{P}\p{Z}]/gu, '');
}

function nameScore(left, right) {
  if (!left || !right) return 0;
  if (left === right) return 100 + left.length;
  const shorter = Math.min(left.length, right.length);
  return shorter >= 2 && (left.includes(right) || right.includes(left))
    ? shorter / Math.max(left.length, right.length) : 0;
}

function locationParts(address) {
  const text = normalize(address).replace(/^\d+/, '');
  const county = countyNames.find(name => text.startsWith(name)) ?? '';
  const rest = text.slice(county.length);
  return { county, district: rest.match(/^(?:新市區|[\p{Script=Han}]{1,3}?[區鄉鎮市])/u)?.[0] ?? '' };
}

function haversine(a, b) {
  const radians = Math.PI / 180;
  const angle = Math.sin((b.lat - a.lat) * radians / 2) ** 2
    + Math.cos(a.lat * radians) * Math.cos(b.lat * radians)
    * Math.sin((b.lng - a.lng) * radians / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, angle)));
}

const hasPoint = point => Number.isFinite(point.lat) && Number.isFinite(point.lng);

async function loadOsm() {
  let data;
  try {
    data = await readJson(cachePath);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  if (data.remark || !Array.isArray(data.elements) || !data.elements.length) {
    throw new Error(data.remark ?? 'Overpass 快取無有效 elements');
  }
  return data.elements
    .filter(element => ['node', 'way'].includes(element.type) && element.tags?.amenity === 'marketplace')
    .map(element => {
      const point = element.type === 'way' ? element.center : element;
      const tags = element.tags;
      const names = ['name', 'name:zh-Hant', 'name:zh', 'official_name', 'alt_name', 'loc_name', 'short_name']
        .flatMap(key => (tags[key] ?? '').split(';')).filter(Boolean);
      const county = [tags['addr:county'], tags['addr:city'], tags['addr:province']]
        .map(normalize).find(name => Object.hasOwn(countyCenters, name));
      const district = normalize(tags['addr:district'] ?? tags['addr:suburb'] ?? locationParts(tags['addr:full']).district);
      return { lat: point?.lat, lng: point?.lon, names, county, district };
    })
    .filter(hasPoint);
}

function nearestStations(point, stations) {
  let nearestStation = null;
  let nearestM = Infinity;
  let stationsWithin2km = 0;
  for (const { id, name, lat, lng } of stations) {
    const distance = haversine(point, { lat, lng });
    if (distance <= 2000) stationsWithin2km++;
    if (distance < nearestM) {
      nearestM = distance;
      nearestStation = { id, name, m: Math.round(distance) };
    }
  }
  return { nearestStation, stationsWithin2km };
}

function marketDistrict(record) {
  const district = normalize(record.district);
  return /[區鄉鎮市]$/.test(district) ? district : locationParts(record.address).district;
}

function isGeneric(record) {
  const county = normalize(record.county);
  const district = marketDistrict(record);
  let name = normalize(record.name);
  for (const place of [county, district, district.slice(0, -1)]) {
    if (place && name.startsWith(place)) name = name.slice(place.length);
  }
  const stripped = normalizeMarket(name, '');
  // Numerical, directional and time-of-day labels alone give no specific locality.
  return /^(?:(?:第?[零一二三四五六七八九十百\d]+|甲|乙|丙)(?:號)?|東|西|南|北|中央|中心|中正|中山|民生|綜合|農產|果菜|生鮮|菜|早|午|下午|黃昏|晨|夕|夜)*$/.test(stripped);
}

function pickOsm(record, candidates) {
  const county = normalize(record.county);
  const district = marketDistrict(record);
  const wanted = normalizeMarket(record.name, county);
  const matches = candidates.map(candidate => {
    const score = Math.max(0, ...candidate.names.map(name => nameScore(wanted, normalizeMarket(name, county))));
    const addressScore = Number(candidate.county === county) + Number(Boolean(district) && candidate.district === district) * 2;
    return { candidate, score, addressScore };
  }).filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.addressScore - a.addressScore);
  const best = matches[0];
  if (!best) return null;
  const ambiguous = matches.slice(1).some(match =>
    match.score === best.score && match.addressScore === best.addressScore
    && haversine(match.candidate, best.candidate) > 500);
  return ambiguous ? null : best.candidate;
}

function verify(record, candidates, stations) {
  const result = { ...record };
  const osm = candidates.length && pickOsm(record, candidates);
  if (osm && ['none', 'nominatim_name'].includes(result.method)) {
    const { lat, lng } = osm;
    Object.assign(result, { lat, lng, method: 'osm_name', check: 'ok' });
  } else if (osm && ['nominatim_house', 'nominatim_street'].includes(result.method) && hasPoint(result)) {
    const far = haversine(result, osm) > 500;
    result.check = far ? 'osm_far' : 'ok';
    if (far) result.alt = { lat: osm.lat, lng: osm.lng, src: 'osm_name' };
    else if (result.alt?.src === 'osm_name') delete result.alt;
  }
  if (result.method === 'nominatim_name' && (result.check === 'district_mismatch' || isGeneric(result))) {
    result.alt = { lat: result.lat, lng: result.lng, src: 'nominatim_name_rejected' };
    Object.assign(result, { method: 'none', lat: null, lng: null });
  }
  return Object.assign(result, hasPoint(result)
    ? nearestStations(result, stations) : { nearestStation: null, stationsWithin2km: 0 });
}

function measureCoverage(reference, records, stations) {
  const aliases = { 左營舊城: '左營' };
  const byName = new Map(stations.map(station => [normalizeStation(station.name), station]));
  const markets = records.filter(record => record.kind === 'market');
  const unknown = new Set();
  const rows = reference.map(({ station: label, market }) => {
    const key = normalizeStation(label);
    const station = byName.get(aliases[key] ?? key);
    const missing = { station: label, market, status: 'missing', matchId: null, m: null };
    if (!station) {
      unknown.add(label);
      return missing;
    }
    if (/未具名|很大的跳蚤市場|好逛好買/.test(market) || /^(?:菜市場|早市|下午市|夜市)$/.test(market)) return missing;

    const found = [];
    const noCoord = [];
    for (const record of markets) {
      const county = normalize(record.county);
      if (county !== station.county) continue;
      const score = nameScore(normalizeMarket(market, county), normalizeMarket(record.name, county));
      if (!score) continue;
      if (hasPoint(record)) {
        const m = haversine(station, record);
        if (m <= 2000) found.push({ record, score, m });
      } else if (record.method === 'none' && station.district && marketDistrict(record) === station.district) {
        noCoord.push({ record, score });
      }
    }
    found.sort((a, b) => b.score - a.score || a.m - b.m);
    noCoord.sort((a, b) => b.score - a.score || a.record.id.localeCompare(b.record.id, 'en'));
    if (found.length) {
      return { ...missing, status: 'found', matchId: found[0].record.id, m: Math.round(found[0].m) };
    }
    if (noCoord.length) return { ...missing, status: 'no_coord', matchId: noCoord[0].record.id };
    return missing;
  });
  return { rows, unknown: [...unknown] };
}

function countBy(records, key, options) {
  return Object.fromEntries(options.map(option => [option, records.filter(record => record[key] === option).length]));
}

const [baseline, rawStations, reference, osm] = await Promise.all([
  readJson(inputPath),
  readJson('data/cache/tra-stations-r1.json'),
  readText('data/raw/reference/market-walk.csv').then(parseReference),
  loadOsm(),
]);
const stations = rawStations.flatMap(row => {
  const id = String(row.stationCode);
  const name = row.stationName;
  if (id === '1001' || name.includes('環島')) return [];
  const [lat, lng] = row.gps.trim().split(/\s+/).map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('車站座標錯誤：' + id);
  return [{ id, name, lat, lng, ...locationParts(row.stationAddrTw) }];
});
const osmByCounty = new Map(Object.entries(countyCenters).map(([county, [lat, lng]]) => [
  county,
  osm.filter(point => (!point.county || point.county === county) && haversine({ lat, lng }, point) <= 60_000),
]));
const verified = baseline.map(record => verify(record, osmByCounty.get(normalize(record.county)) ?? [], stations));
const { rows, unknown } = measureCoverage(reference, verified, stations);
await Promise.all([writeJson(inputPath, verified), writeJson(coveragePath, rows)]);
console.log(JSON.stringify({
  markets: verified.length,
  stations: stations.length,
  osm: osm.length,
  methods: countBy(verified, 'method', ['osm_name', 'nominatim_house', 'nominatim_street', 'nominatim_name', 'none']),
  checks: countBy(verified, 'check', ['ok', 'district_mismatch', 'osm_far', 'unverified']),
  coverage: countBy(rows, 'status', ['found', 'no_coord', 'missing']),
  unknownStations: unknown,
}));
