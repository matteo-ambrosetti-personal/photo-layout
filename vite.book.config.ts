import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Builds one book maker from books/<name>/ into dist-books/<name>/ as its own small site:
 *   BOOK=photobook npx vite build --config vite.book.config.ts
 */
const book = process.env.BOOK ?? 'photobook';
const info = JSON.parse(readFileSync(new URL(`./books/${book}/book.json`, import.meta.url), 'utf8')) as { name: string; description: string };
const here = (path: string) => new URL(path, import.meta.url).pathname;

export default defineConfig({
  root: here(`./books/${book}/`),
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: { name: info.name, short_name: info.name, description: info.description, theme_color: '#081012', background_color: '#081012', display: 'standalone', start_url: './', scope: './', icons: [{ src: 'icons/icon.svg', sizes: 'any', type: 'image/svg+xml' }] },
      // Decoders for rare formats and the CMYK engine load only when they are needed.
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,svg}'], globIgnores: ['**/heic-to*', '**/lcms*'] },
    }),
  ],
  worker: { format: 'es' },
  optimizeDeps: { include: ['exifr', 'heic-to', 'utif2', 'lcms-wasm', 'fflate'] },
  build: { target: 'es2022', outDir: here(`./dist-books/${book}/`), emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
