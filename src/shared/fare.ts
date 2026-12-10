import type { FareByClass, FarePair, FareTable, TrainClass } from './types';

/** 起站票價表中查目的站。同站或查無回 null。 */
export function lookupFare(table: FareTable, fromId: string, toId: string): FareByClass | null {
  return fromId === toId || !Object.hasOwn(table, toId) ? null : table[toId];
}

/** 查某車種等級的全票與孩童票；沒有該級回 null。 */
export function fareForClass(table: FareTable, fromId: string, toId: string, cls: TrainClass): FarePair | null {
  return lookupFare(table, fromId, toId)?.[cls] ?? null;
}
