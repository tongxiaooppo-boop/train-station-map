import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** 產生 offline.json：「下載到手機」要存的檔案清單（public 全部＋打包好的程式；火車時刻表天天過期，不放）。 */
function offlineList(): Plugin {
  return {
    name: 'offline-list',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = (readdirSync('public', { recursive: true, withFileTypes: true }))
        .filter((f) => f.isFile())
        .map((f) => `${f.parentPath}/${f.name}`.replace(/\\/g, '/').replace(/^public\//, ''))
        .filter((f) => !f.startsWith('data/timetable/') && f !== 'sw.js');
      const code = Object.keys(bundle).filter((f) => f.startsWith('assets/'));
      this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify(['./', 'install.html', ...code, ...files]) });
    },
  };
}

// GitHub Pages 專案頁的路徑是 /<repo>/，由 CI 用 BASE_PATH 傳入；本機開發用 '/'。
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [offlineList()],
  build: { rollupOptions: { input: ['index.html', 'install.html'] } },
});
