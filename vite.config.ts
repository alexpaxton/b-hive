import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app from /b-hive/.
const base = '/b-hive/';

export default defineConfig({
  base,
  resolve: { alias: { src: fileURLToPath(new URL('./src', import.meta.url)) } },
  css: { modules: { localsConvention: 'camelCaseOnly' } },
  plugins: [
    react(),
    VitePWA({
      // 'prompt' lets src/app/autoUpdate.ts pick a safe moment to reload.
      registerType: 'prompt',
      includeAssets: ['icons/*.png'],
      manifest: {
        id: base,
        name: 'B-Hive',
        short_name: 'B-Hive',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
