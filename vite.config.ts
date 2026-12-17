import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const YEAR = 60 * 60 * 24 * 365

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt': a new version waits until the user chooses to reload, so an update never
      // replaces the page (and its in-progress edit) behind their back. See src/pwa.ts.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: 'gradient-tool',
        name: 'Gradient Tool',
        short_name: 'Gradients',
        description: 'Create glowing gradients with blend modes, warps and effects. Works offline.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0a0a0a',
        theme_color: '#0a0a0a',
        categories: ['graphics', 'design', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Everything the app needs to render and export is precached, including the lazy chunks
        // (renderer, AVIF worker) and the ~3.5 MB AVIF WebAssembly files; the default 2 MiB per-file cap would skip them.
        globPatterns: ['**/*.{js,css,html,wasm,woff2,svg,png,webmanifest}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        // General Sans is hot-linked from Fontshare (see index.html), so it can only be cached after it
        // has been fetched once online. The stylesheet is a no-cors request, hence the opaque (status 0) responses.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/api\.fontshare\.com\//,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'fontshare-css', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 4, maxAgeSeconds: YEAR } },
          },
          {
            urlPattern: /^https:\/\/cdn\.fontshare\.com\//,
            handler: 'CacheFirst',
            options: { cacheName: 'fontshare-fonts', cacheableResponse: { statuses: [0, 200] }, expiration: { maxEntries: 16, maxAgeSeconds: YEAR } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // The AVIF encoder locates its .wasm with `new URL(..., import.meta.url)`, which breaks if the
  // dev server pre-bundles the package. The worker must be ES format to allow its dynamic import.
  // Mediabunny and gifenc are only imported lazily (video/GIF export); listing them stops the dev server
  // discovering them mid-session, re-optimising and reloading the page in the middle of an export.
  optimizeDeps: { exclude: ['@jsquash/avif'], include: ['mediabunny', 'gifenc'] },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
