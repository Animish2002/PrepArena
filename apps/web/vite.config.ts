import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // One React for the whole app: workspace packages (BlockNote, Excalidraw…)
  // must not pick up a second copy from the monorepo root.
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Precache only the app shell. Heavy on-demand tools (PDF viewer, notes
        // editor + canvas with their language packs) load when first opened and
        // are then cached by the browser like any hashed asset.
        globPatterns: ['index.html', 'manifest.webmanifest', 'registerSW.js', 'assets/index-*.{js,css}', 'favicon.svg'],
      },
      manifest: {
        name: 'PrepArena',
        short_name: 'PrepArena',
        description: 'Competitive coding practice and battles',
        theme_color: '#0f0f0f',
        background_color: '#0f0f0f',
        display: 'standalone',
        start_url: '/dashboard',
        scope: '/',
        icons: [
          {
            src: '/assets/PrepArena_favicon.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/assets/PrepArena_favicon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
})
