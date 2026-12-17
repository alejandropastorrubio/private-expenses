import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Same security headers locally (`npm run preview`) as on Vercel, from one source of truth.
type VercelHeaders = { headers: { source: string; headers: { key: string; value: string }[] }[] }
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as VercelHeaders
const securityHeaders = Object.fromEntries(
  vercel.headers.find((h) => h.source === '/(.*)')!.headers.map((h) => [h.key, h.value]),
)
delete securityHeaders['Strict-Transport-Security'] // http on localhost
securityHeaders['Content-Security-Policy'] = securityHeaders['Content-Security-Policy'].replace(
  ' upgrade-insecure-requests',
  '',
)

// https://vite.dev/config/
export default defineConfig({
  preview: { headers: securityHeaders },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Expenses',
        short_name: 'Expenses',
        description: 'Private expense tracker',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f4f6f4',
        theme_color: '#0f766e',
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
        // Android share sheet → POST /share, answered by public/share-target.js (no data in URLs).
        share_target: {
          action: '/share',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text' },
        },
        shortcuts: [
          { name: 'Add expense', short_name: 'Add', url: '/' },
          { name: 'Expenses', short_name: 'List', url: '/expenses' },
        ],
      },
      workbox: {
        importScripts: ['share-target.js'],
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
      },
    }),
  ],
})
