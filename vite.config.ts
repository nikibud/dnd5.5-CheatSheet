/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// GitHub "project pages" are served from https://<user>.github.io/<repo>/,
// so every asset URL, the manifest scope and the service worker scope need this prefix.
// Override with BASE_PATH=/ for a custom domain or a user page.
const base = process.env.BASE_PATH ?? '/dnd5.5-CheatSheet/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // The Firebase SDK chunk (~575 kB, party play #31) is loaded only with import() on first use.
  build: { chunkSizeWarningLimit: 700 },
  plugins: [
    preact(),
    VitePWA({
      // Generate the service worker with Workbox and precache the whole build,
      // so the app opens with no network after the first visit.
      strategies: 'generateSW',
      // New versions install in the background and take over on next launch;
      // there is no user data at risk on reload yet (see README).
      registerType: 'autoUpdate',
      injectRegister: false, // registered from src/main.tsx via virtual:pwa-register
      manifest: {
        id: base,
        name: 'D&D 5.5 Cheat Sheet',
        short_name: 'DnD Cards',
        description:
          'Every ability your D&D 2024 character has, as an easy-to-read card. Works offline.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3e4c3',
        theme_color: '#5b2a1a',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,woff2,json}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
  },
});
