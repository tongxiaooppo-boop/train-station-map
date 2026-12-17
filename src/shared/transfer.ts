// 台鐵換 1 次車查詢（v2026-12-17，R9 驗收結論＋使用者 12-17 定的規則）。
// 只在沒有直達車時用；換 2 次的不列走法，只給「分段查」的中間站。
import type { Timetable, Train, TrainClass } from './types';

/** 換車至少留幾分、最多等幾分（使用者 12-17 定）。 */
export const MIN_WAIT = 5;
export const MAX_WAIT = 60;

export interface TransferLeg {
  trainNo: string;
  trainClass: TrainClass;
  typeName: string;
  fromId: string;
  toId: string;
  depMin: number;
  arrMin: number;
}

export interface TransferTrip {
  legs: [TransferLeg, TransferLeg];
  viaId: string; // 換車站
  waitMin: number; // 第二段開車 - 第一段到站
  depMin: number; // = legs[0].depMin
  arrMin: number; // = legs[1].arrMin
  durationMin: number;
}

type Hit = { train: Train; idx: number };

function stopIndex(train: Train, stationId: string, from = 0): number {
  for (let i = from; i < train.stops.length; i++) if (train.stops[i].stationId === stationId) return i;
  return -1;
}

function byStation(tt: Timetable): Map<string, Hit[]> {
  const m = new Map<string, Hit[]>();
  for (const train of tt.trains) {
    train.stops.forEach((s, idx) => {
      const a = m.get(s.stationId);
      if (a) a.push({ train, idx }); else m.set(s.stationId, [{ train, idx }]);
    });
  }
  return m;
}

function leg(train: Train, i: number, j: number): TransferLeg {
  return {
    trainNo: train.no, trainClass: train.trainClass, typeName: train.typeName,
    fromId: train.stops[i].stationId, toId: train.stops[j].stationId,
    depMin: train.stops[i].dep, arrMin: train.stops[j].arr,
  };
}

/**
 * fromId → toId 換 1 次車的走法。
 * - 第一段 dep(from) >= afterMin；換車等候 MIN_WAIT..MAX_WAIT 分（含兩端）。
 * - 第一段車本身會到 toId 的不算（那是直達車）。
 * - 第二段車在換車站之前就停過 fromId 的不算（R9 ①：它本來就是從起站開的直達車）。
 * - 排序：arrMin 升冪 → depMin 降冪（同時到，出發晚、等短的優先，R9 ②）→ waitMin 升冪 → 換車站在第一段車的停靠順序 → 車次字串。
 * - 同一班第二段車只留排最前面的一組。回前 limit 組。
 */
export function transferTrips(tt: Timetable, fromId: string, toId: string, afterMin = 0, limit = 3): TransferTrip[] {
  if (fromId === toId) return [];
  const at = byStation(tt);
  const all: (TransferTrip & { order: number })[] = [];
  for (const { train: t1, idx: i } of at.get(fromId) ?? []) {
    if (t1.stops[i].dep < afterMin || stopIndex(t1, toId, i + 1) !== -1) continue;
    for (let k = i + 1; k < t1.stops.length; k++) {
      const x = t1.stops[k];
      for (const { train: t2, idx: j } of at.get(x.stationId) ?? []) {
        if (t2 === t1) continue;
        const wait = t2.stops[j].dep - x.arr;
        if (wait < MIN_WAIT || wait > MAX_WAIT) continue;
        const m = stopIndex(t2, toId, j + 1);
        if (m === -1) continue;
        const back = stopIndex(t2, fromId);
        if (back !== -1 && back < j) continue;
        const legs: [TransferLeg, TransferLeg] = [leg(t1, i, k), leg(t2, j, m)];
        all.push({
          legs, viaId: x.stationId, waitMin: wait,
          depMin: legs[0].depMin, arrMin: legs[1].arrMin, durationMin: legs[1].arrMin - legs[0].depMin, order: k,
        });
      }
    }
  }
  all.sort((a, b) => a.arrMin - b.arrMin || b.depMin - a.depMin || a.waitMin - b.waitMin || a.order - b.order
    || (a.legs[0].trainNo < b.legs[0].trainNo ? -1 : Number(a.legs[0].trainNo > b.legs[0].trainNo)));
  const seen = new Set<string>();
  const out: TransferTrip[] = [];
  for (const { order: _o, ...t } of all) {
    if (seen.has(t.legs[1].trainNo)) continue;
    seen.add(t.legs[1].trainNo);
    out.push(t);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * 換 1 次也到不了時，給「分段查」的中間站：fromId → 中間站有直達車、中間站 → toId 換 1 次以內到得了，
 * 而且整天裡串得起來（每次換車照 MIN_WAIT..MAX_WAIT）。
 * 從 afterMin 起算，取最早到 toId 的串法，回它的第一個換車站；同時到取第一個換車站較早到的。到不了回 null。
 * 換 1 次以內就到得了的也回 null（不需要分段）。
 */
export function splitStation(tt: Timetable, fromId: string, toId: string, afterMin = 0): string | null {
  if (fromId === toId) return null;
  const at = byStation(tt);
  // 標籤 = 在某站、某時間到（每個到站時間都留著：最早到的不一定接得上 MAX_WAIT 內的下一班）。
  // first = 第一個換車站，firstArr = 到它的時間（同時到 toId 時比這個）。
  type Label = { st: string; arr: number; first: string; firstArr: number };
  const ride = (st: string, earliest: number, latest: number, fn: (stopId: string, arr: number) => void) => {
    for (const { train, idx } of at.get(st) ?? []) {
      const dep = train.stops[idx].dep;
      if (dep < earliest || dep > latest) continue;
      for (let k = idx + 1; k < train.stops.length; k++) fn(train.stops[k].stationId, train.stops[k].arr);
    }
  };
  const keep = (m: Map<string, Label>, l: Label) => {
    const key = `${l.st}@${l.arr}`;
    const old = m.get(key);
    if (!old || l.firstArr < old.firstArr) m.set(key, l);
  };
  const r1 = new Map<string, Label>();
  let reached = false;
  ride(fromId, afterMin, Infinity, (st, arr) => {
    if (st === toId) reached = true;
    else if (st !== fromId) keep(r1, { st, arr, first: st, firstArr: arr });
  });
  if (reached) return null;
  const r2 = new Map<string, Label>();
  for (const l of r1.values()) {
    ride(l.st, l.arr + MIN_WAIT, l.arr + MAX_WAIT, (st, arr) => {
      if (st === toId) reached = true;
      else if (st !== fromId) keep(r2, { st, arr, first: l.first, firstArr: l.firstArr });
    });
  }
  if (reached) return null;
  let best: { arr: number; first: string; firstArr: number } | null = null;
  for (const l of r2.values()) {
    ride(l.st, l.arr + MIN_WAIT, l.arr + MAX_WAIT, (st, arr) => {
      if (st !== toId) return;
      if (!best || arr < best.arr || (arr === best.arr && l.firstArr < best.firstArr)) best = { arr, first: l.first, firstArr: l.firstArr };
    });
  }
  return (best as { first: string } | null)?.first ?? null;
}
