import { defineConfig } from 'vite';

// GitHub Pages 專案頁的路徑是 /<repo>/，由 CI 用 BASE_PATH 傳入；本機開發用 '/'。
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
});
