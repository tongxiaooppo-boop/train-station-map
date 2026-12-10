export function records<T>(raw: unknown, key: string): T[] {
  const data = Array.isArray(raw) ? raw : (raw as Record<string, unknown> | null | undefined)?.[key];
  if (!Array.isArray(data)) throw new Error('找不到資料陣列 ' + key);
  return data as T[];
}

export function roundCoord(value: number, digits = 6): number {
  return Number(value.toFixed(digits));
}

export function compareText(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}
