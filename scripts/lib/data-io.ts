import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { inflateRawSync } from 'node:zlib';

const cacheDir = 'data/cache';

export async function isFresh(path: string, maxAgeH: number): Promise<boolean> {
  try {
    const info = await stat(path);
    return info.isFile() && info.size > 0 && Date.now() - info.mtimeMs < maxAgeH * 3_600_000;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export async function readJson(path: string): Promise<unknown> {
  return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
}

async function installFile(path: string, populate: (tempPath: string) => Promise<unknown>): Promise<void> {
  await mkdir(cacheDir, { recursive: true });
  await mkdir(dirname(path), { recursive: true });
  const tempPath = join(cacheDir, randomUUID());
  try {
    await populate(tempPath);
    await rename(tempPath, path);
  } finally {
    await rm(tempPath, { force: true });
  }
}

export async function download(url: string, path: string, maxAgeH: number): Promise<string> {
  if (await isFresh(path, maxAgeH)) return path;
  await installFile(path, async (tempPath) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(240_000) });
    if (!response.ok || !response.body) throw new Error('下載失敗 (' + response.status + ') ' + url);
    await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), createWriteStream(tempPath));
  });
  return path;
}

// 觀光署 ZIP 使用 DEFLATE。由中央目錄定位指定的 JSON，不依 ZIP 內的路徑寫檔。
export async function extractLists(zipPath: string, dir: string, names: string[]): Promise<void> {
  const zip = await readFile(zipPath);
  let end = zip.length - 22;
  const minEnd = Math.max(0, end - 0xffff);
  while (end >= minEnd && (zip.readUInt32LE(end) !== 0x06054b50
    || end + 22 + zip.readUInt16LE(end + 20) !== zip.length)) end--;
  if (end < minEnd) throw new Error('找不到 ZIP 中央目錄 ' + zipPath);

  const lists = new Map<string, Buffer>();
  let offset = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error('無效的 ZIP 中央目錄 ' + zipPath);
    const nameLength = zip.readUInt16LE(offset + 28);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (names.includes(name)) {
      const local = zip.readUInt32LE(offset + 42);
      if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error('無效的 ZIP 檔頭 ' + name);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const compressed = zip.subarray(start, start + zip.readUInt32LE(offset + 20));
      const method = zip.readUInt16LE(offset + 10);
      if (method !== 0 && method !== 8) throw new Error('不支援的 ZIP 壓縮方法 ' + method);
      const size = zip.readUInt32LE(offset + 24);
      const json = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: Math.max(1, size) });
      if (json.length !== size) throw new Error('ZIP 解壓長度不符 ' + name);
      JSON.parse(json.toString('utf8').replace(/^\uFEFF/, ''));
      lists.set(name, json);
    }
    offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
  }

  if (names.some((name) => !lists.has(name))) throw new Error('ZIP 缺少必要的 JSON ' + zipPath);
  for (const [name, json] of lists) {
    await installFile(join(dir, name), (tempPath) => writeFile(tempPath, json));
  }
}
