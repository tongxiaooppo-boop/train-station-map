import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { download } from '../scripts/lib/data-io';

// D23：有更新才下載；失敗沿用舊檔
let dir: string;
let path: string;
const fetchMock = vi.fn();
beforeEach(async () => {
  dir = await mkdtemp(join('node_modules', '.tmp-data-io-'));
  path = join(dir, 'a.json');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});
async function old(text: string, hours: number): Promise<void> {
  await writeFile(path, text);
  const time = new Date(Date.now() - hours * 3_600_000);
  await utimes(path, time, time);
}
const head = (size: number) => new Response(null, { headers: { 'content-length': String(size) } });

test('大小沒變_不下載', async () => {
  await old('1234', 48);
  fetchMock.mockResolvedValueOnce(head(4));
  await download('http://x/a', path, 20, 168);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][1].method).toBe('HEAD');
});
test('大小變了_下載新檔', async () => {
  await old('1234', 48);
  fetchMock.mockResolvedValueOnce(head(5)).mockResolvedValueOnce(new Response('12345'));
  await download('http://x/a', path, 20, 168);
  expect(await readFile(path, 'utf8')).toBe('12345');
});
test('超過期限_不問大小直接重抓', async () => {
  await old('1234', 200);
  fetchMock.mockResolvedValueOnce(new Response('abcd'));
  await download('http://x/a', path, 20, 168);
  expect(await readFile(path, 'utf8')).toBe('abcd');
});
test('下載失敗_有舊檔就沿用', async () => {
  await old('1234', 48);
  fetchMock.mockRejectedValue(new Error('timeout'));
  await download('http://x/a', path, 20, 168);
  expect(await readFile(path, 'utf8')).toBe('1234');
});
test('收到網頁_當失敗沿用舊檔', async () => {
  await old('1234', 48);
  fetchMock.mockResolvedValue(new Response('<!DOCTYPE html>', { headers: { 'content-type': 'text/html;charset=UTF-8' } }));
  await download('http://x/a', path, 20);
  expect(await readFile(path, 'utf8')).toBe('1234');
});
test('沒有舊檔_重試3次才丟錯', async () => {
  fetchMock.mockRejectedValue(new Error('timeout'));
  await expect(download('http://x/a', path, 20)).rejects.toThrow('下載失敗');
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
