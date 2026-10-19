import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Soko Book',
        short_name: 'Soko Book',
        description: 'Jua faida yako',
        lang: 'en-KE',
        theme_color: '#087f4b',
        background_color: '#f3f6f2',
        display: 'standalone',
        icons: [
          {
            src: '/soko-book-logo-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/soko-book-logo.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/soko-book-logo.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg,webp,avif,webmanifest}',
          'fonts/*.woff2',
        ],
        clientsClaim: true,
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
  },
})
