import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base './' keeps every asset path relative, so the build works from any
// subfolder of the website (for example https://example.com/album/).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Album Studio',
        short_name: 'Album Studio',
        description: 'Design photo albums with lightweight proxies linked to your high-res originals.',
        theme_color: '#18181a',
        background_color: '#18181a',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,icc,wasm}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
  worker: { format: 'es' },
  // Packages used only inside workers or lazy imports are not found by the start-up scan. A fresh dev
  // server would discover them during the first photo import and reload the page, which stops the import.
  optimizeDeps: { include: ['exifr', 'heic-to', 'utif2', 'lcms-wasm', 'fflate'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
