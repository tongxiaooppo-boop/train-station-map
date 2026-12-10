import { readFile, writeFile, rename, mkdir, rm } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const userAgent = 'train-station-map-research/0.1';
const stationUrl = 'https://ods.railway.gov.tw/tra-ods-web/ods/download/dataResource/0518b833e8964d53bfea3f7691aea0ee';
const overpassUrl = 'https://overpass-api.de/api/interpreter';
const countyByCode = Object.fromEntries(Object.entries({
  CHA: '彰化縣', CYI: '嘉義市', CYQ: '嘉義縣', HSQ: '新竹縣', HSZ: '新竹市',
  HUA: '花蓮縣', ILA: '宜蘭縣', KEE: '基隆市', KHH: '高雄市', KIN: '金門縣',
  LIE: '連江縣', MIA: '苗栗縣', NAN: '南投縣', NWT: '新北市', PEN: '澎湖縣',
  PIF: '屏東縣', TAO: '桃園市', TNN: '臺南市', TPE: '臺北市', TTQ: '臺東縣',
  TXG: '臺中市', YUN: '雲林縣',
}).map(([code, name]) => ['TW-' + code, name]));

// Emitting each county before its market elements gives each match explicit geographic provenance.
const overpassQuery = `[out:json][timeout:90];
relation["boundary"="administrative"]["ISO3166-2"~"^(${Object.keys(countyByCode).join('|')})$"]->.counties;
foreach.counties->.county(
  .county out tags;
  .county map_to_area ->.countyArea;
  (
    node["amenity"="marketplace"](area.countyArea);
    way["amenity"="marketplace"](area.countyArea);
  );
  out center;
);`;

async function readJson(path, fallback) {
  try {
    return JSON.parse((await readFile(resolve(root, path), 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function writeAtomic(path, contents) {
  const target = resolve(root, path);
  const temporary = target + '.' + process.pid + '.tmp';
  try {
    await writeFile(temporary, contents, 'utf8');
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function fetchJson(url, timeout = 30_000) {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    try {
      return JSON.parse(body.replace(/^\uFEFF/, ''));
    } catch (error) {
      const diagnostic = body.match(/<p[^>]*>.*?(?:error|Error).*?<\/p>/s)?.[0] ?? body.slice(0, 360);
      throw new Error(diagnostic.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || error.message);
    }
  } catch (error) {
    throw new Error(`${new URL(url).hostname}：${error.message} ${error.cause?.code ?? ''}`.trim());
  }
}

function coordinates(lat, lng) {
  if (lat == null || lng == null) return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  return point.lat >= 21.8 && point.lat <= 26.5 && point.lng >= 118 && point.lng <= 122.1
    ? point : null;
}

const stationCache = 'data/cache/tra-stations-r1.json';
async function loadStations() {
  const cached = await readJson(stationCache);
  const raw = cached ?? await fetchJson(stationUrl);
  if (!Array.isArray(raw) || !raw.length) throw new Error('台鐵車站資料格式錯誤');
  const stations = new Map();
  for (const row of raw) {
    const [lat, lng] = String(row.gps ?? '').trim().split(/\s+/);
    const point = coordinates(lat, lng);
    if (!point || !row.stationCode || !row.stationName) {
      throw new Error(`無法解析車站 ${row.stationCode} ${row.stationName} 的識別資料或 GPS`);
    }
    const id = String(row.stationCode);
    if (stations.has(id)) throw new Error(`台鐵車站代碼重複：${id}`);
    stations.set(id, { id, name: row.stationName, ...point });
  }
  if (!cached) await writeAtomic(stationCache, JSON.stringify(raw));
  return [...stations.values()];
}

const osmCache = 'data/cache/overpass-r1.json';
async function loadOsm() {
  const cached = await readJson(osmCache);
  if (cached) return parseOsm(cached);
  const url = new URL(overpassUrl);
  url.searchParams.set('data', overpassQuery);
  const firstAttempt = process.argv.includes('--overpass-final-attempt') ? 3 : 1;
  for (let attempt = firstAttempt; attempt <= 3; attempt++) {
    let raw;
    let markets;
    try {
      raw = await fetchJson(url, 120_000);
      markets = parseOsm(raw);
    } catch (error) {
      process.stderr.write(`Overpass 第 ${attempt} 次：${error.message}\n`);
      if (attempt === 3) throw error;
      await sleep(60_000);
      continue;
    }
    await writeAtomic(osmCache, JSON.stringify(raw));
    return markets;
  }
}

function parseOsm(raw) {
  if (raw.remark || !Array.isArray(raw.elements)) {
    throw new Error(raw.remark ?? 'Overpass 回應格式錯誤');
  }
  const counties = new Map(Object.values(countyByCode).map(name => [name, []]));
  const seen = new Set();
  let county;
  for (const element of raw.elements) {
    if (element.type === 'relation') {
      county = countyByCode[element.tags?.['ISO3166-2']];
      if (county) seen.add(county);
      continue;
    }
    const { lat, lon } = element.center ?? element;
    const point = coordinates(lat, lon);
    const tags = element.tags ?? {};
    const names = ['name', 'name:zh-Hant', 'name:zh', 'official_name', 'alt_name', 'loc_name', 'short_name']
      .flatMap(key => (tags[key] ?? '').split(';'))
      .filter(Boolean);
    if (county && point && names.length) {
      counties.get(county).push({ ...point, county, names });
    }
  }
  if (seen.size !== counties.size) {
    const missing = [...counties.keys()].filter(name => !seen.has(name));
    throw new Error(`Overpass 缺少縣市：${missing.join('、')}`);
  }
  return counties;
}

function parseCsv(input) {
  // RFC 4180 quoting, including escaped quotes and newlines within fields.
  const source = input.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      row.push(field);
      if (row.length > 1 || row.some(Boolean)) rows.push(row);
      row = [];
      field = '';
      if (char === '\r' && source[i + 1] === '\n') i++;
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('CSV 的引號欄位未結束');
  row.push(field);
  if (row.length > 1 || row.some(Boolean)) rows.push(row);
  const header = rows.shift();
  return rows.map((values, index) => {
    if (values.length !== header.length) throw new Error(`CSV 第 ${index + 1} 筆欄位數與標頭不符`);
    return Object.fromEntries(header.map((key, column) => [key, values[column].trim()]));
  });
}

const normalize = value => value.normalize('NFKC').replaceAll('台', '臺').trim();
const counties = Object.values(countyByCode);
const countyAtStart = new RegExp('^(?:' + counties.join('|') + ')');
const districtAtStart = /^(新市區|[\p{Script=Han}]{1,3}?[區鎮鄉市])/u;
const roadAtStart = /^([\p{Script=Han}A-Za-z]+?(?:大道|路|街)(?:[一二三四五六七八九十\d]+段)?)/u;
const housePattern = /(?:^|[^\d])(\d+(?:[-之]\d+)?)號/;
const normalizeHouse = value => normalize(value).replace(/\s|號/g, '').replace('之', '-');

function addressParts(record) {
  const input = normalize(record.address)
    .replace(/^[\s\d]{3,6}(?=[\p{Script=Han}])/u, '')
    .replace(/\s+/g, '')
    .replace(/號[.。．].*/, '號')
    .replace(/[（(].*$/, '')
    .replace(/(號)(?:之\d+)?(?:地[下上])?\d+[樓層].*$/, '$1')
    .replace(/[.。•‧]+/g, '')
    .trim();
  const listedCounty = input.match(countyAtStart)?.[0];
  const afterCounty = listedCounty ? input.slice(listedCounty.length) : input;
  const prefix = afterCounty.match(districtAtStart)?.[1] ?? '';
  const district = record.district || prefix;
  const afterDistrict = prefix ? afterCounty.slice(prefix.length) : afterCounty;
  const county = listedCounty ?? record.county;
  const address = county + (prefix || district) + afterDistrict;
  const houseMatch = afterDistrict.match(housePattern);
  const house = houseMatch?.[1] ?? '';
  const addressBeforeNumber = houseMatch
    ? afterDistrict.slice(0, houseMatch.index + houseMatch[0].indexOf(house))
    : '';
  return {
    district,
    address,
    road: afterDistrict.match(roadAtStart)?.[1] ?? '',
    lanes: addressBeforeNumber.match(/(?:\d+巷)?\d+弄$|\d+巷$/)?.[0] ?? '',
    house,
    // Nominatim recognizes the house number as a separate token.
    houseQuery: addressBeforeNumber
      ? [county, prefix || district, addressBeforeNumber + ' ' + normalizeHouse(house)].filter(Boolean).join(', ')
      : address,
  };
}

async function loadRecords() {
  const files = [
    { file: '零售市場基本資料.csv', kind: 'market', id: 'mkt', name: '市集名稱', address: '市集地址', length: 789 },
    { file: '各縣市夜市資料.csv', kind: 'nightmarket', id: 'night', name: '夜市名稱', address: '地址', length: 75 },
  ];
  const records = [];
  for (const file of files) {
    const rows = parseCsv(await readFile(resolve(root, 'data/raw', file.file), 'utf8'));
    if (rows.length !== file.length) throw new Error(`${file.file} 實際 ${rows.length} 筆，預期 ${file.length} 筆`);
    let excluded = 0;
    for (const row of rows) {
      if (file.kind === 'nightmarket' && !row.夜市名稱 && (!row.序號 || row.序號.startsWith('※註'))) {
        excluded++;
        continue;
      }
      const county = normalize(row.縣市);
      const district = normalize(row.鄉鎮市區 ?? '');
      const record = {
        id: file.id + ':' + row.序號,
        kind: file.kind,
        county: ({ 桃園: '桃園市', 宜蘭: '宜蘭縣' })[county] ?? county,
        district: ({ 桃園: '桃園區', 三星: '三星鄉' })[district] ?? district,
        name: row[file.name],
        address: row[file.address],
        hours: row.營業時間,
      };
      if (!counties.includes(record.county) || !record.name || !/^\d+$/.test(row.序號)) {
        throw new Error(`CSV 有缺漏的縣市、名稱或序號：${JSON.stringify(record)}`);
      }
      record.district = addressParts(record).district;
      records.push(record);
    }
    if (excluded) process.stdout.write(`${file.file}：略過 ${excluded} 列空白或填表備註\n`);
  }
  if (new Set(records.map(record => record.id)).size !== records.length) throw new Error('CSV 序號重複');
  return records;
}

function normalizeName(name, county) {
  return normalize(name)
    .replace(new RegExp('^' + county), '')
    .replace(/第([一二三四五六七八九])/g, (_, digit) => '第' + ('一二三四五六七八九'.indexOf(digit) + 1))
    .replace(/(?:臨時)?攤販集中(?:場|區)|公有|零售|傳統|觀光|民營|公營|市場|夜市|市集/g, '')
    .replace(/[\p{P}\p{Z}\s]/gu, '');
}

function nameScore(left, right) {
  if (!left || !right) return 0;
  if (left === right) return 100 + left.length;
  const interchangeable = left.includes(right) || right.includes(left);
  const shorter = Math.min(left.length, right.length);
  return interchangeable && shorter >= 2 ? shorter / Math.max(left.length, right.length) : 0;
}

function matchingMarkets(record, markets) {
  const wanted = normalizeName(record.name, record.county);
  return [...markets.values()].flat()
    .map(candidate => {
      const county = candidate.county;
      const score = Math.max(...candidate.names.map(name => nameScore(wanted, normalizeName(name, county))));
      return { candidate, score };
    })
    .filter(match => match.score > 0)
    .sort((a, b) => b.score - a.score);
}

function pickOsm(matches, county, sameCounty) {
  const candidates = matches.filter(({ candidate }) => (candidate.county === county) === sameCounty);
  const best = candidates[0];
  if (!best) return null;
  const conflicting = candidates.slice(1).some(({ candidate, score }) =>
    score === best.score && haversine(best.candidate, candidate) > 500);
  return conflicting ? null : best.candidate;
}

function haversine(a, b) {
  const radians = Math.PI / 180;
  const angle = Math.sin((b.lat - a.lat) * radians / 2) ** 2
    + Math.cos(a.lat * radians) * Math.cos(b.lat * radians)
    * Math.sin((b.lng - a.lng) * radians / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, angle)));
}

function nearestStations(point, stations) {
  let nearest = null;
  let nearestDistance = Infinity;
  let stationsWithin2km = 0;
  for (const { id, name, lat, lng } of stations) {
    const distance = haversine(point, { lat, lng });
    if (distance <= 2000) stationsWithin2km++;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = { id, name, m: Math.round(distance) };
    }
  }
  return { nearestStation: nearest, stationsWithin2km };
}

const nominatimCache = 'data/cache/nominatim-r1.json';
const nominatimUrl = process.env.R1_NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org/search';

async function openGeocoder() {
  const cache = await readJson(nominatimCache, {});
  const stats = { calls: 0, elapsedMs: 0, error: '' };
  let lastStart = 0;
  return {
    stats,
    async search(query, oldQuery) {
      const url = new URL(nominatimUrl);
      url.search = new URLSearchParams({
        q: query,
        format: 'jsonv2',
        addressdetails: '1',
        countrycodes: 'tw',
        limit: '5',
        'accept-language': 'zh-TW,zh-Hant,zh,en',
      });
      const key = url.href;
      if (Object.hasOwn(cache, key)) return cache[key];
      if (oldQuery) {
        url.searchParams.set('q', oldQuery);
        if (Object.hasOwn(cache, url.href)) return cache[url.href];
        url.searchParams.set('q', query);
      }
      if (stats.error) return null;
      if (process.argv.includes('--cache-only')) {
        stats.error = '本次只讀取既有 Nominatim 快取';
        return null;
      }
      const started = performance.now();
      if (lastStart) await sleep(Math.max(0, 1100 - (started - lastStart)));
      lastStart = performance.now();
      stats.calls++;
      try {
        const found = await fetchJson(url);
        if (!Array.isArray(found)) throw new Error('Nominatim 回應格式錯誤');
        cache[key] = found;
        await writeAtomic(nominatimCache, JSON.stringify(cache));
        return found;
      } catch (error) {
        stats.error = error.message;
        process.stderr.write(`Nominatim 已暫停，將處理其餘快取與 OSM 資料：${stats.error}\n`);
        return null;
      } finally {
        stats.elapsedMs += performance.now() - started;
      }
    },
  };
}

const countyAliases = Object.fromEntries([
  ['Changhua County', '彰化縣'], ['Chiayi City', '嘉義市'], ['Chiayi County', '嘉義縣'],
  ['Hsinchu County', '新竹縣'], ['Hsinchu City', '新竹市'], ['Hualien County', '花蓮縣'],
  ['Yilan County', '宜蘭縣'], ['Keelung', '基隆市'], ['Kaohsiung', '高雄市'], ['Kinmen County', '金門縣'],
  ['Lienchiang County', '連江縣'], ['Miaoli County', '苗栗縣'], ['Nantou County', '南投縣'],
  ['New Taipei', '新北市'], ['Penghu County', '澎湖縣'], ['Pingtung County', '屏東縣'],
  ['Taoyuan', '桃園市'], ['Tainan', '臺南市'], ['Taipei', '臺北市'], ['Taitung County', '臺東縣'],
  ['Taichung', '臺中市'], ['Yunlin County', '雲林縣'],
].map(([key, value]) => [key.toLowerCase(), value]));

function returnedCounty(address) {
  for (const [key, value] of Object.entries(address)) {
    if (key.startsWith('ISO3166-2-') && countyByCode[value]) return countyByCode[value];
  }
  for (const key of ['county', 'state', 'city', 'municipality', 'region']) {
    const value = normalize(address[key] ?? '');
    if (counties.includes(value)) return value;
    const alias = countyAliases[value.toLowerCase()] ?? countyAliases[value.toLowerCase().replace(/ city$/, '')];
    if (alias) return alias;
  }
  return '';
}

function jurisdiction(result, record) {
  const address = result.address ?? {};
  const county = returnedCounty(address);
  const districtFields = ['city_district', 'district', 'town', 'municipality', 'borough', 'suburb', 'city', 'county'];
  const district = districtFields.map(key => normalize(address[key] ?? ''))
    .find(value => !counties.includes(value) && /^[\p{Script=Han}]{1,4}[區鄉鎮市]$/u.test(value));
  if ((county && county !== record.county) || (district && record.district && district !== record.district)) {
    return 'district_mismatch';
  }
  return county ? 'ok' : 'unverified';
}

function pickResult(found, record, accepts) {
  const candidates = (found ?? [])
    .filter(accepts)
    .map(result => ({ point: coordinates(result.lat, result.lon), check: jurisdiction(result, record) }))
    .filter(candidate => candidate.point);
  return candidates.find(candidate => candidate.check === 'ok')
    ?? candidates.find(candidate => candidate.check === 'unverified')
    ?? candidates[0];
}

function normalizedRoad(name) {
  return normalize(name)
    .replace(/(\d+)段/g, (_, section) => ('零一二三四五六七八九'[Number(section)] ?? section) + '段')
    .replace(/\s/g, '');
}

function matchesRoad(result, wanted) {
  const address = result.address ?? {};
  const road = address.road ?? address.pedestrian ?? address.residential ?? address.footway ?? '';
  return normalizedRoad(road || result.name || '') === normalizedRoad(wanted);
}

function matchesHouse(result, parts) {
  const number = result.address?.house_number;
  if (!number || normalizeHouse(number) !== normalizeHouse(parts.house)) return false;
  if (!parts.road) return true;
  const street = parts.road + parts.lanes;
  return matchesRoad(result, street);
}

const asAlternative = (point, src) => ({ lat: point.lat, lng: point.lng, src });
const osmPoint = ({ lat, lng }) => ({ lat, lng });

async function locate(record, matches, geocoder) {
  const parts = addressParts(record);
  const osm = pickOsm(matches, record.county, true);
  const alternativeOsm = osm ?? pickOsm(matches.filter(({ score }) => score >= 100), record.county, false);
  let deferred = false;
  const search = async (query, oldQuery) => {
    const results = await geocoder.search(query, oldQuery);
    if (results === null) deferred = true;
    return results;
  };

  let house;
  if (parts.house) {
    const found = await search(parts.houseQuery, parts.address);
    house = pickResult(found, record, result => matchesHouse(result, parts));
  }

  // Verify an OSM match with a door-number result when available, retaining the OSM coordinates.
  if (osm) {
    const point = osmPoint(osm);
    if (house && haversine(point, house.point) > 500) {
      const check = house.check === 'district_mismatch' ? house.check : 'osm_far';
      return { point, method: 'osm_name', check, alt: asAlternative(house.point, 'nominatim_house'), deferred };
    }
    return { point, method: 'osm_name', check: 'ok', deferred };
  }
  if (house) {
    const far = alternativeOsm && haversine(house.point, alternativeOsm) > 500;
    const check = far && house.check !== 'district_mismatch' ? 'osm_far' : house.check;
    return {
      point: house.point,
      method: 'nominatim_house',
      check,
      ...(far && { alt: asAlternative(alternativeOsm, 'osm_name') }),
      deferred,
    };
  }
  if (parts.road) {
    const result = pickResult(await search(record.county + record.district + parts.road),
      record, candidate => !candidate.address?.house_number && matchesRoad(candidate, parts.road));
    if (result) {
      return {
        point: result.point, method: 'nominatim_street',
        check: result.check === 'district_mismatch' ? result.check : 'unverified', deferred,
      };
    }
  }
  const result = pickResult(await search(record.county + record.name), record, candidate => {
    const wanted = normalizeName(record.name, record.county);
    return nameScore(wanted, normalizeName(candidate.name ?? '', record.county)) > 0;
  });
  if (result) {
    return {
      point: result.point, method: 'nominatim_name',
      check: result.check === 'district_mismatch' ? result.check : 'unverified', deferred,
    };
  }
  return { point: null, method: 'none', check: 'unverified', deferred };
}

if (process.argv.includes('--bootstrap')) {
  await mkdir(resolve(root, 'data/cache'), { recursive: true });
  const [stations, markets] = await Promise.all([loadStations(), loadOsm()]);
  process.stdout.write(`台鐵車站 ${stations.length} 筆，OSM 具名市場 ${[...markets.values()].flat().length} 筆\n`);
}

if (process.argv.includes('--check-input')) {
  const records = await loadRecords();
  process.stdout.write(`已解析 ${records.length} 筆 CSV 資料\n`);
}

const methods = ['osm_name', 'nominatim_house', 'nominatim_street', 'nominatim_name', 'none'];
const checks = ['ok', 'district_mismatch', 'osm_far', 'unverified'];
const isLocated = record => record.method !== 'none';
const isNear = record => record.stationsWithin2km > 0;
const count = (records, by, value) => records.filter(record => record[by] === value).length;
const markdown = value => String(value).replaceAll('|', '\\|').replace(/\r?\n/g, ' ');
const row = values => '| ' + values.map(markdown).join(' | ') + ' |';

function sampleForReview(records) {
  let seed = 42;
  const sample = records.filter(record => record.check === 'ok');
  for (let i = sample.length - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const j = Math.floor(seed / 2 ** 32 * (i + 1));
    [sample[i], sample[j]] = [sample[j], sample[i]];
  }
  return sample.slice(0, 20);
}

function buildReport(records, deferred, stations, osmError, stats) {
  const market = records.filter(record => record.kind === 'market');
  const night = records.filter(record => record.kind === 'nightmarket');
  const summary = [
    ...methods.map(value => ['method', value, count(market, 'method', value), count(night, 'method', value)]),
    ...checks.map(value => ['check', value, count(market, 'check', value), count(night, 'check', value)]),
    ['距離', '最近台鐵站 ≤ 2 km', market.filter(isNear).length, night.filter(isNear).length],
  ];
  const countyRows = [...new Set(records.map(record => record.county))].map(county => {
    const local = records.filter(record => record.county === county);
    return [county, local.length, local.filter(isLocated).length, local.filter(isNear).length];
  });
  const notes = [];
  if (osmError) notes.push(`Overpass 未取得全台市場資料。原因為 ${osmError}。OSM 名稱比對與跨來源核對仍待執行。`);
  if (stats.error) notes.push(`Nominatim 尚有 ${deferred.size} 筆需要重跑。服務錯誤為 ${stats.error}。`);
  const failed = records.filter(record => !isLocated(record) || ['district_mismatch', 'osm_far'].includes(record.check));
  const failures = failed.map(record => {
    let reason;
    if (!isLocated(record)) {
      reason = deferred.has(record.id) ? '定位服務中斷，仍有查詢待執行'
        : osmError ? '地址、街路及名稱查詢皆未定位，OSM 待比對' : '各可用查詢皆未定位';
    } else {
      reason = record.check === 'district_mismatch' ? '回傳縣市或鄉鎮市區與 CSV 不符' : 'OSM 與門牌座標相距逾 500 m';
    }
    if (record.alt) reason += `（${record.lat}, ${record.lng} ／ ${record.alt.src} ${record.alt.lat}, ${record.alt.lng}）`;
    return row([record.id, record.name, record.address, !isLocated(record) ? 'none' : record.check, reason]);
  });
  const sample = sampleForReview(records);
  const google = 'https://www.google.com/maps/search/?api=1&query=';
  const review = sample.map(record => row([
    record.id, record.name, record.address,
    `[座標](${google}${record.lat},${record.lng})`,
    `[地址](${google}${encodeURIComponent(record.address ? addressParts(record).address : record.county + record.name)})`,
  ]));
  return [
    '# R1 市場與夜市定位及台鐵站距離',
    '',
    ...notes.flatMap(note => [note, '']),
    `市場 CSV 有 ${market.length} 筆。夜市 CSV 的 75 個資料列含一列全空白及一列填表備註，有序號的夜市共 ${night.length} 筆。台鐵站點共 ${stations.length} 筆，距離為直線距離，2 km 門檻以取整前的距離判定。`,
    '',
    '座標資料來自 OpenStreetMap 貢獻者，適用 ODbL。批次門牌、街路和名稱查詢依 Nominatim 使用政策採單機、單線程、每秒最多一次，並持續保存快取。 [OpenStreetMap 署名與授權](https://www.openstreetmap.org/copyright) [Nominatim 使用政策](https://operations.osmfoundation.org/policies/nominatim/) [台鐵車站基本資料](https://data.gov.tw/dataset/33425)',
    '',
    '## 總表',
    '',
    '| 類別 | 指標 | 市場 | 夜市 |',
    '| --- | --- | ---: | ---: |',
    ...summary.map(row),
    '',
    '## 各縣市',
    '',
    '| 縣市 | 總數 | 定位成功 | ≤ 2 km |',
    '| --- | ---: | ---: | ---: |',
    ...countyRows.map(row),
    '',
    '## 失敗與需核對清單',
    '',
    '| ID | 名稱 | 原始地址 | 狀態 | 原因 |',
    '| --- | --- | --- | --- | --- |',
    ...failures,
    ...(failures.length ? [] : ['|  |  |  |  | 無 |']),
    '',
    '## 人工抽查',
    '',
    `以種子 42 對 check=ok 的資料做 Fisher–Yates 洗牌，抽出 ${sample.length} 筆供人工比對。`,
    '',
    '| ID | 名稱 | 原始地址 | 座標連結 | 地址搜尋 |',
    '| --- | --- | --- | --- | --- |',
    ...review,
    '',
  ].join('\n');
}

async function run() {
  await Promise.all(['data/cache', 'data/curated', 'docs/research'].map(path =>
    mkdir(resolve(root, path), { recursive: true })));
  const [sources, stations] = await Promise.all([loadRecords(), loadStations()]);
  let osmError = '';
  let markets = new Map();
  try {
    const withoutOverpass = process.argv.includes('--overpass-exhausted') || process.argv.includes('--cache-only');
    markets = withoutOverpass
      ? parseOsm(await readJson(osmCache) ?? { remark: '目前沒有可用的 Overpass 快取' })
      : await loadOsm();
  } catch (error) {
    osmError = error.message;
    process.stderr.write(`將繼續使用其他定位來源：${osmError}\n`);
  }

  const geocoder = await openGeocoder();
  const output = [];
  const deferred = new Set();
  for (const record of sources) {
    const located = await locate(record, matchingMarkets(record, markets), geocoder);
    const point = located.point;
    if (located.deferred) deferred.add(record.id);
    output.push({
      ...record,
      lat: point?.lat ?? null,
      lng: point?.lng ?? null,
      method: located.method,
      check: located.check,
      ...(located.alt && { alt: located.alt }),
      ...(point ? nearestStations(point, stations) : { nearestStation: null, stationsWithin2km: 0 }),
    });
    if (output.length % 50 === 0) {
      process.stdout.write(`已處理 ${output.length}/${sources.length} 筆，定位 ${output.filter(isLocated).length} 筆，Nominatim ${geocoder.stats.calls} 次\n`);
    }
  }
  await writeAtomic('data/curated/markets-geo.json', JSON.stringify(output, null, 2) + '\n');
  await writeAtomic('docs/research/R1-markets-geo.md', buildReport(output, deferred, stations, osmError, geocoder.stats));
  process.stdout.write(JSON.stringify({
    total: output.length,
    located: output.filter(isLocated).length,
    methods: Object.fromEntries(methods.map(value => [value, count(output, 'method', value)])),
    checks: Object.fromEntries(checks.map(value => [value, count(output, 'check', value)])),
    near: {
      market: output.filter(record => record.kind === 'market' && isNear(record)).length,
      nightmarket: output.filter(record => record.kind === 'nightmarket' && isNear(record)).length,
    },
    nominatim: geocoder.stats,
    deferred: deferred.size,
    osmError,
  }) + '\n');
  if (osmError || deferred.size) process.exitCode = 2;
}

if (!process.argv.includes('--bootstrap') && !process.argv.includes('--check-input')) await run();
