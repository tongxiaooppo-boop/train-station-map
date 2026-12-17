// 捷運・輕軌路線查詢。資料：data/curated/metro.json（scripts/research/metro/build.py 產生）。
// 時間都是「當天 0 點起的分鐘數」，過半夜的加 1440。

export interface MetroLine { id: string; n: string; full: string; c: string; ink: string; area: MetroArea; s: string[] }
export type MetroArea = 'n' | 'c' | 'k';
export interface MetroStation { n: string; lat: number; lng: number; l: string }
/** 一個方向的車：s 停靠站、m 從第一站起算的分鐘；w／h 各站平日／假日 [首班, 末班]（沒有 h＝假日相同；不含終點站）。 */
export interface MetroRun { l: string; to: string; kind?: string; ring?: 1; s: string[]; m: number[]; w: number[][]; h?: number[][] }
export interface MetroData {
  checked: string;
  lines: MetroLine[];
  stations: Record<string, MetroStation>;
  runs: MetroRun[];
  /** [站, 站, 步行分鐘, 1＝估計] */
  walks: (number | string)[][];
  /** 台鐵站 id → 走得到的捷運站 */
  tra: Record<string, string[]>;
  /** 走得到高鐵站的捷運站 */
  hsr: string[];
  /** 和高鐵同站或連通的台鐵站 id */
  hsrTra: string[];
}

export interface MetroLeg {
  /** 環狀的輕軌：heads 是「順時針」「逆時針」，不是站名 */
  ring?: 1;
  line: string; from: string; to: string;
  /** 終點（往哪裡）；同一段有兩種車都能坐時會有兩個 */
  heads: string[]; kind?: string;
  stops: string[]; min: number;
  /** 到站後換車要走幾分鐘（最後一段是 0） */
  walk: number;
}
export interface MetroPlan {
  legs: MetroLeg[]; min: number;
  /** [平日, 假日]：首班、最晚上車；last 是第一段自己的末班；tight＝最晚時間是被後面的車卡住的 */
  days: { first: number; deadline: number; last: number; tight: boolean; by?: MetroLeg; byLast?: number }[];
}

const SAME_STATION = 3; // 同站換另一種車（北投、七張、大橋頭）
const WAIT = 4; // 排路線時每上一次車加的等車時間，不算進顯示的分鐘
const BUFFER = 5; // 末班換車多留的時間

/** 同一區、同站名視為同一站（台北車站從哪條線點都一樣）。 */
export function sameStation(d: MetroData, id: string): string[] {
  const s = d.stations[id];
  return s ? Object.keys(d.stations).filter((k) => k[0] === id[0] && d.stations[k]!.n === s.n) : [];
}

/**
 * 這一站可以換的：捷運線 id（照路線表順序），再加 'tra' 台鐵、'hsr' 高鐵。
 * 同區同名的站算同一站；站名不同的換車（新埔↔新埔民生）只算官方的或走 5 分鐘以內的。
 */
export function stationServices(d: MetroData, id: string): string[] {
  const same = sameStation(d, id);
  const all = new Set(same);
  for (const [a, b, m, guess] of d.walks) {
    const x = String(a), y = String(b);
    if (guess && Number(m) > 5) continue;
    if (same.includes(x)) all.add(y);
    if (same.includes(y)) all.add(x);
  }
  const ids = [...all];
  const lines = d.lines.filter((l) => ids.some((k) => d.stations[k]!.l === l.id)).map((l) => l.id);
  if (Object.values(d.tra).some((v) => v.some((m) => same.includes(m)))) lines.push('tra');
  if (d.hsr.some((m) => same.includes(m))) lines.push('hsr');
  return lines;
}

/** 台鐵站可以換的：走得到的捷運站的線（照路線表順序），再加 'hsr' 高鐵。 */
export function traServices(d: MetroData, traId: string): string[] {
  const got = new Set((d.tra[traId] ?? []).flatMap((m) => stationServices(d, m)));
  const lines = d.lines.map((l) => l.id).filter((x) => got.has(x));
  if (got.has('hsr') || d.hsrTra.includes(traId)) lines.push('hsr');
  return lines;
}

interface Ride { run: MetroRun; i: number; j: number }

/** 環狀線第 k 個停靠（可以超過一圈）的站與累計分鐘。 */
function at(run: MetroRun, k: number): { s: string; m: number } {
  const n = run.s.length;
  if (!run.ring) return { s: run.s[k]!, m: run.m[k]! };
  return { s: run.s[k % n]!, m: run.m[k % n]! + Math.floor(k / n) * run.m[n]! };
}

/** 可以從 a 坐到 b 的車（同一條線）。 */
function rides(d: MetroData, a: string, b: string): Ride[] {
  const out: Ride[] = [];
  for (const run of d.runs) {
    const i = run.s.indexOf(a);
    let j = run.s.indexOf(b);
    if (i < 0 || j < 0 || i === j) continue;
    if (j < i) { if (!run.ring) continue; j += run.s.length; }
    out.push({ run, i, j });
  }
  return out;
}

/** 算首末班時可以一起看的車：環狀線只看同方向，不把反方向繞遠路的車算進來。 */
function sameWay(d: MetroData, leg: MetroLeg): Ride[] {
  return rides(d, leg.from, leg.to).filter((r) => !r.run.ring || r.run.to === leg.heads[0]);
}

const rideMin = (r: Ride) => at(r.run, r.j).m - at(r.run, r.i).m;
const dayRows = (run: MetroRun, day: number) => (day === 1 && run.h) || run.w;

/** 坐這種車、要在 by 之前到，最晚幾點上車。by＝Infinity 就是末班。 */
function latest(r: Ride, day: number, by: number): number {
  const rows = dayRows(r.run, day);
  const n = r.run.s.length;
  const last = rows[r.i]![1]!;
  const t0 = at(r.run, r.i).m;
  // 中途每一站的末班都要趕得上（環狀線末班不會再繞一圈）
  let cap = last;
  for (let k = r.i + 1; k < r.j; k++) cap = Math.min(cap, rows[k % n]![1]! - (at(r.run, k).m - t0));
  if (cap >= last - 8) cap = last; // 差幾分鐘是站間時間取整的誤差
  if (by === Infinity) return cap;
  const ride = rideMin(r);
  // 臺北的末班車會在換車站等人，到站比平常晚：末班用前一站的末班時間推到站
  const prev = r.j - 1;
  const lastArr = Math.max(last + ride, prev > r.i ? rows[prev % n]![1]! + (at(r.run, r.j).m - at(r.run, prev).m) : 0);
  if (cap === last && lastArr <= by) return last;
  return Math.min(cap, by - ride, last - 10);
}

function search(d: MetroData, from: string[], to: string[], perBoard: number): { legs: { a: string; b: string; ride: Ride; walk: number }[] } | null {
  interface Node { cost: number; prev?: string; ride?: Ride; walk: number }
  // 節點：站＋「剛下車（x）」或「可以上車（o）」
  const best = new Map<string, Node>();
  const done = new Set<string>();
  for (const f of from) best.set('o' + f, { cost: 0, walk: 0 });
  const relax = (key: string, n: Node) => { const o = best.get(key); if (!o || n.cost < o.cost - 1e-9) best.set(key, n); };
  const goal = new Set(to.map((t) => 'x' + t));
  for (;;) {
    let key = '';
    let min = Infinity;
    for (const [k, n] of best) if (!done.has(k) && n.cost < min) { min = n.cost; key = k; }
    if (!key) return null;
    done.add(key);
    const cur = best.get(key)!;
    const id = key.slice(1);
    if (goal.has(key)) {
      const legs: { a: string; b: string; ride: Ride; walk: number }[] = [];
      let walk = 0;
      for (let k: string | undefined = key; k; k = best.get(k)!.prev) {
        const n = best.get(k)!;
        if (n.ride) { legs.unshift({ a: n.prev!.slice(1), b: k.slice(1), ride: n.ride, walk }); walk = 0; } else if (n.prev) walk = n.walk;
      }
      return { legs };
    }
    if (key[0] === 'x') {
      relax('o' + id, { cost: cur.cost + SAME_STATION, prev: key, walk: SAME_STATION });
      for (const [a, b, t] of d.walks) {
        const o = a === id ? b : b === id ? a : undefined;
        if (o) relax('o' + String(o), { cost: cur.cost + Number(t), prev: key, walk: Number(t) });
      }
    } else {
      for (const run of d.runs) {
        const i = run.s.indexOf(id);
        if (i < 0) continue;
        const end = run.ring ? i + run.s.length - 1 : run.s.length - 1;
        for (let j = i + 1; j <= end; j++) {
          const ride = { run, i, j };
          relax('x' + at(run, j).s, { cost: cur.cost + perBoard + rideMin(ride), prev: key, ride, walk: 0 });
        }
      }
    }
  }
}

function build(d: MetroData, found: NonNullable<ReturnType<typeof search>>): MetroPlan {
  const legs = found.legs.map(({ a, b, ride, walk }): MetroLeg => {
    const same = rides(d, a, b).filter((r) => r.run.kind === ride.run.kind && Math.abs(rideMin(r) - rideMin(ride)) < 2 && (!ride.run.ring || r.run === ride.run));
    const n = ride.run.s.length;
    const stops: string[] = [];
    for (let k = ride.i; k <= ride.j; k++) stops.push(ride.run.s[k % n]!);
    return {
      line: ride.run.l, from: a, to: b, heads: [...new Set(same.map((r) => r.run.to))],
      ...(ride.run.kind ? { kind: ride.run.kind } : {}), ...(ride.run.ring ? { ring: 1 as const } : {}), stops, min: rideMin(ride), walk,
    };
  });
  const days = [0, 1].map((day) => {
    let by = Infinity;
    let deadline = Infinity;
    let blocker = legs.length - 1;
    for (let k = legs.length - 1; k >= 0; k--) {
      const leg = legs[k]!;
      const all = sameWay(d, leg);
      const own = Math.max(...all.map((r) => latest(r, day, Infinity)));
      deadline = Math.max(...all.map((r) => latest(r, day, by)));
      if (deadline >= own) blocker = k;
      if (k > 0) by = deadline - legs[k - 1]!.walk - BUFFER;
    }
    const f = sameWay(d, legs[0]!);
    const last = Math.max(...f.map((r) => latest(r, day, Infinity)));
    const first = Math.min(...f.map((r) => dayRows(r.run, day)[r.i]![0]!));
    const tight = deadline < last;
    const b = legs[blocker]!;
    return {
      first, last, tight, deadline: tight ? Math.floor(deadline / 5) * 5 : Math.floor(last),
      ...(tight ? { by: b, byLast: Math.floor(Math.max(...sameWay(d, b).map((r) => latest(r, day, Infinity)))) } : {}),
    };
  });
  return { legs, min: Math.round(legs.reduce((t, l) => t + l.min + l.walk, 0)), days };
}

/** 查路線：最快的，加上換車更少的走法（只慢 10 分鐘以內就排前面，長輩少換一次車比較好）。不同區或同一站回空陣列。 */
export function planMetro(d: MetroData, from: string, to: string): MetroPlan[] {
  const a = sameStation(d, from);
  const b = sameStation(d, to);
  if (!a.length || !b.length || a.includes(to) || from[0] !== to[0]) return [];
  const fast = search(d, a, b, WAIT);
  if (!fast) return [];
  const one = build(d, fast);
  const few = search(d, a, b, 30);
  if (!few || few.legs.length >= fast.legs.length) return [one];
  const two = build(d, few);
  return two.min - one.min <= 10 ? [two, one] : [one, two];
}

/** 1469 → 00:29 */
export function metroTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
