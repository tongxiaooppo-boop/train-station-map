import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
// @ts-expect-error 純 JS，沒有型別
import { signWebp } from './scripts/sign.mjs';

/**
 * 產生 offline.json：「下載到手機」要存的檔案清單（public 全部＋打包好的程式；火車時刻表天天過期，不放）。
 * hash 是每個檔的雜湊，手機更新時只抓有變的；ver 變了就提醒有新內容。data/ 每天重建，不算進 ver，不然天天提醒。
 */
function offlineList(): Plugin {
  let out = 'dist';
  return {
    name: 'offline-list',
    apply: 'build',
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {   // 等 public/ 和 html 都寫進 dist 再算
      for (const f of readdirSync(out, { recursive: true, encoding: 'utf8' }).filter((x) => x.endsWith('.webp'))) {   // 隱藏簽名，要在算雜湊前（手機會核對檔案內容）
        writeFileSync(join(out, f), signWebp(readFileSync(join(out, f)), 'Haishui https://twtrain.pages.dev (c) 2026 Max Chang'));
      }
      const sha = (x: Buffer | string) => createHash('sha256').update(x).digest('hex').slice(0, 12);
      const files = ['./', ...readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => relative(out, join(f.parentPath, f.name)).replace(/\\/g, '/'))
        .filter((f) => !f.startsWith('data/timetable/') && !['sw.js', 'index.html', 'offline.json'].includes(f))
        .sort()];
      const hash = files.map((f) => sha(readFileSync(join(out, f === './' ? 'index.html' : f))));
      const ver = sha(files.map((f, i) => (f.startsWith('data/') ? '' : f + hash[i])).join());
      writeFileSync(join(out, 'offline.json'), JSON.stringify({ ver, files, hash }));
    },
  };
}

// GitHub Pages 專案頁的路徑是 /<repo>/，由 CI 用 BASE_PATH 傳入；本機開發用 '/'。
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [offlineList()],
  build: { rollupOptions: { input: ['index.html', 'install.html'] } },
});
